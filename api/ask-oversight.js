/**
 * Ask Oversight — Vercel serverless endpoint.
 *
 * POST /api/ask-oversight { message, history?, ccns?, sessionId? }
 * -> { reply, facilities, actions, category, mode }
 *
 * Pipeline (in order):
 *  1. Size/turn caps + per-IP and per-session in-memory rate limits.
 *  2. Deterministic guardrails (api/lib/askOversight.js) — before any
 *     model call. Blocked categories never reach the model.
 *  3. Deterministic search/navigation/pricing response built only from
 *     the real search index + headline map.
 *  4. Optional model rephrase when OPENAI_API_KEY is set (mini-class
 *     model, short context, capped tokens). The model receives only the
 *     facts we already computed; its reply is validated and discarded if
 *     it mentions a facility CCN or price we did not supply.
 *  5. No key / model failure -> the deterministic response is returned
 *     (demo/fallback mode), so the widget can always be previewed.
 *
 * The API key is read from the server env only and is never sent to the
 * client. Nothing about the conversation is logged; rate-limit counters
 * hold only an IP/session key and timestamps in memory.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  ASK_OVERSIGHT_LIMITS,
  SYSTEM_INSTRUCTIONS,
  buildResponse,
  facilityLine,
  sanitizeHistory,
  validateModelReply,
} from './lib/askOversight.js';
import headlines from './lib/facility-headlines.json' with { type: 'json' };

const MODEL = process.env.OPENAI_MODEL || 'gpt-4.1-mini';
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_PER_IP = 30;
const RATE_MAX_PER_SESSION = 40;

const rateBuckets = new Map();

function rateLimited(key, max) {
  const now = Date.now();
  const bucket = (rateBuckets.get(key) || []).filter((t) => now - t < RATE_WINDOW_MS);
  bucket.push(now);
  rateBuckets.set(key, bucket);
  if (rateBuckets.size > 5000) rateBuckets.clear(); // crude memory bound
  return bucket.length > max;
}

let indexCache = null;
async function loadIndex() {
  if (indexCache) return indexCache;
  const file = path.join(process.cwd(), 'public', 'data', 'search-index.json');
  indexCache = JSON.parse(await readFile(file, 'utf8'));
  return indexCache;
}

const RECORD_FIELDS = [
  'ccn', 'inspection_stars', 'staffing_stars', 'quality_stars',
  'total_deficiencies', 'complaint_investigations', 'total_fines',
  'total_hprd', 'rn_hprd', 'top_categories',
];

const stateCache = new Map();
async function loadStateRecords(state) {
  if (stateCache.has(state)) return stateCache.get(state);
  // Keep only the fields the insight answer uses, keyed by CCN, so a
  // 5 MB state file does not stay resident whole in the function.
  const records = new Map();
  try {
    const file = path.join(process.cwd(), 'public', 'data', 'states', `${state}.json`);
    const data = JSON.parse(await readFile(file, 'utf8'));
    const facilities = Array.isArray(data) ? data : data.facilities || [];
    for (const f of facilities) {
      if (!f || !f.ccn) continue;
      const slim = {};
      for (const key of RECORD_FIELDS) slim[key] = f[key];
      records.set(String(f.ccn), slim);
    }
  } catch {
    // No state file bundled/readable: headline-level answers still work.
  }
  stateCache.set(state, records);
  return records;
}

/**
 * Rich public records for the facilities already in context (the same
 * state-file data the facility pages render), so an "about this home"
 * question can be answered with the facility's real record. Best effort:
 * any failure just means the headline-level answer is used.
 */
async function loadRecords(index, ccns) {
  const records = {};
  for (const ccn of ccns) {
    const row = index.facilities.find((r) => String(r.ccn) === ccn);
    if (!row) continue;
    const byCcn = await loadStateRecords(row.state);
    const record = byCcn.get(ccn);
    if (record) records[ccn] = record;
  }
  return records;
}

async function modelRephrase({ message, history, deterministic }) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const facilityFacts = (deterministic.facilities || []).map(facilityLine).join('\n') || '(none)';
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 220,
        temperature: 0.2,
        messages: [
          { role: 'system', content: SYSTEM_INSTRUCTIONS },
          {
            role: 'system',
            content: `FACILITIES (the only facilities you may mention):\n${facilityFacts}\n\nDraft reply to lightly rephrase in your own short words, keeping every fact and price exactly:\n${deterministic.reply}`,
          },
          ...history.map((h) => ({ role: h.role, content: h.text })),
          { role: 'user', content: message },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content;
    return validateModelReply(text, deterministic.facilities || []);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const contentLength = Number(req.headers['content-length'] || 0);
  if (contentLength > 20000) {
    return res.status(413).json({ error: 'Request too large' });
  }

  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown')
    .split(',')[0]
    .trim();
  const { message, history, ccns, sessionId } = req.body || {};

  if (rateLimited(`ip:${ip}`, RATE_MAX_PER_IP)
    || (sessionId && rateLimited(`session:${String(sessionId).slice(0, 64)}`, RATE_MAX_PER_SESSION))) {
    return res.status(429).json({
      reply: "You're sending messages quickly — give it a minute and try again, or email contact@oversightreports.com.",
      facilities: [],
      actions: [{ label: 'Email us', kind: 'external', href: 'mailto:contact@oversightreports.com' }],
      category: 'rate_limited',
      mode: 'guardrail',
    });
  }

  if (!message || typeof message !== 'string') {
    return res.status(400).json({ error: 'Missing message' });
  }
  const trimmed = message.trim().slice(0, ASK_OVERSIGHT_LIMITS.maxMessageChars);
  const cleanHistory = sanitizeHistory(history);
  const cleanCcns = Array.isArray(ccns)
    ? [...new Set(ccns.map(String))].slice(0, 3)
    : [];

  let index;
  try {
    index = await loadIndex();
  } catch {
    return res.status(500).json({ error: 'Search data unavailable' });
  }

  const recordsByCcn = await loadRecords(index, cleanCcns);

  const deterministic = buildResponse({
    message: trimmed,
    ccns: cleanCcns,
    index,
    headlines,
    recordsByCcn,
  });

  // Guardrail and structured categories are answered deterministically —
  // the model never gets a chance to soften a refusal or invent facts.
  const deterministicOnly = new Set([
    'prompt_reveal', 'role_change', 'free_compare', 'ranking_change',
    'medical', 'legal', 'personal_data', 'empty', 'search', 'search_empty', 'compare',
    'setting_route',
    'greeting', 'thanks', 'farewell', 'identity', 'facility_insight', 'free_info',
  ]);
  if (deterministicOnly.has(deterministic.category)) {
    return res.status(200).json({ ...deterministic, mode: 'deterministic' });
  }

  const rephrased = await modelRephrase({
    message: trimmed,
    history: cleanHistory,
    deterministic,
  });
  if (rephrased) {
    return res.status(200).json({ ...deterministic, reply: rephrased, mode: 'model' });
  }
  return res.status(200).json({
    ...deterministic,
    mode: process.env.OPENAI_API_KEY ? 'deterministic' : 'fallback',
  });
}
