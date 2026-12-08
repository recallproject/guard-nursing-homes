/**
 * Per-IP, per-recipient, and global caps for free-report email.
 *
 * When UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are both
 * set, counts live in Upstash Redis (REST, no extra npm package) so
 * they hold across Vercel instances. If either variable is missing,
 * counts stay in this instance's memory, which stops double-clicks and
 * casual bursts but resets on a cold start and is not shared. If the
 * variables are set and Upstash cannot be reached, the send is refused.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const FREE_REPORT_LIMITS = {
  perIpPerHour: 5,
  perRecipientPerDay: 3,
  perRecipientCcnPerHour: 2,
  globalPerHour: 60,
};

const memory = new Map();

export function resetFreeReportRateLimitMemory() {
  memory.clear();
}

export function rateLimitBuckets({ ip, email, ccn, now }) {
  const recipient = String(email || '').trim().toLowerCase();
  const hour = Math.floor(now / HOUR_MS);
  const day = Math.floor(now / DAY_MS);
  const safeIp = String(ip || 'unknown').slice(0, 80) || 'unknown';
  return [
    { key: `fr:ip:${safeIp}:${hour}`, max: FREE_REPORT_LIMITS.perIpPerHour, ttlSec: 2 * 60 * 60 },
    { key: `fr:to:${recipient}:${day}`, max: FREE_REPORT_LIMITS.perRecipientPerDay, ttlSec: 2 * 24 * 60 * 60 },
    { key: `fr:pair:${recipient}:${ccn}:${hour}`, max: FREE_REPORT_LIMITS.perRecipientCcnPerHour, ttlSec: 2 * 60 * 60 },
    { key: `fr:all:${hour}`, max: FREE_REPORT_LIMITS.globalPerHour, ttlSec: 2 * 60 * 60 },
  ];
}

function pruneMemory(now) {
  if (memory.size < 4000) return;
  for (const [key, row] of memory) {
    if (row.expiresAt <= now) memory.delete(key);
  }
  if (memory.size > 5000) memory.clear();
}

function memoryIncr(key, ttlSec, now) {
  const row = memory.get(key);
  if (!row || row.expiresAt <= now) {
    memory.set(key, { count: 1, expiresAt: now + ttlSec * 1000 });
    return 1;
  }
  row.count += 1;
  return row.count;
}

async function upstashCounts(url, token, buckets, fetchImpl) {
  const commands = [];
  for (const bucket of buckets) {
    commands.push(['INCR', bucket.key]);
    commands.push(['EXPIRE', bucket.key, bucket.ttlSec]);
  }
  const resp = await fetchImpl(`${url.replace(/\/$/, '')}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commands),
  });
  if (!resp.ok) throw new Error(`Upstash rate limit failed (${resp.status})`);
  const data = await resp.json();
  if (!Array.isArray(data)) throw new Error('Upstash rate limit returned an unexpected body');
  return buckets.map((_, index) => {
    const count = data[index * 2]?.result;
    if (typeof count !== 'number') throw new Error('Upstash rate limit returned an unexpected count');
    return count;
  });
}

function overLimit(buckets, counts) {
  return buckets.some((bucket, index) => counts[index] > bucket.max);
}

export async function consumeFreeReportRateLimit({
  ip,
  email,
  ccn,
  now = Date.now(),
  fetchImpl = fetch,
  env = process.env,
} = {}) {
  const buckets = rateLimitBuckets({ ip, email, ccn, now });
  const url = String(env.UPSTASH_REDIS_REST_URL || '').trim();
  const token = String(env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  const configured = Boolean(url || token);

  if (configured) {
    if (!url || !token || !/^https:\/\//i.test(url)) {
      console.error('Free report rate limit misconfigured: set both Upstash REST URL and token');
      return { ok: false, status: 503, error: 'Email delivery is temporarily unavailable' };
    }
    try {
      const counts = await upstashCounts(url, token, buckets, fetchImpl);
      if (overLimit(buckets, counts)) {
        return { ok: false, status: 429, error: 'Too many report emails. Please try again later.' };
      }
      return { ok: true, store: 'upstash' };
    } catch (err) {
      console.error('Free report rate limit store failed:', String(err?.message || err).slice(0, 160));
      return { ok: false, status: 503, error: 'Email delivery is temporarily unavailable' };
    }
  }

  pruneMemory(now);
  const counts = buckets.map((bucket) => memoryIncr(bucket.key, bucket.ttlSec, now));
  if (overLimit(buckets, counts)) {
    return { ok: false, status: 429, error: 'Too many report emails. Please try again later.' };
  }
  return { ok: true, store: 'memory' };
}
