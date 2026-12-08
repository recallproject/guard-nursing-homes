/**
 * Per-IP, per-recipient, and global caps for free-report email.
 *
 * A request is counted only when every bucket is still under its cap.
 * A rejected request does not create keys and does not touch the global
 * counter, so one client cannot spend the hourly cap for everyone else.
 *
 * When UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are both
 * set, counts live in Upstash Redis (REST, no extra npm package) and
 * hold across Vercel instances. Set both in production. If either is
 * missing, counts stay in this instance's memory: that stops a
 * double-click on one warm instance, but it resets on a cold start and
 * is not shared. If the variables are set and Upstash cannot be
 * reached, the send is refused.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MEMORY_MAX_KEYS = 4000;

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

export function freeReportRateLimitMemorySize() {
  return memory.size;
}

export function freeReportRateLimitMemoryKeys() {
  return [...memory.keys()];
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

function memoryCount(key, now) {
  const row = memory.get(key);
  if (!row || row.expiresAt <= now) return 0;
  return row.count;
}

function memoryCommit(key, ttlSec, now) {
  const row = memory.get(key);
  const fresh = !row || row.expiresAt <= now;
  const count = fresh ? 1 : row.count + 1;
  const expiresAt = fresh ? now + ttlSec * 1000 : row.expiresAt;
  if (memory.has(key)) memory.delete(key);
  memory.set(key, { count, expiresAt });
}

/**
 * Drop expired keys, then the oldest remaining keys, until the map is
 * within maxKeys. Recently counted keys are moved to the end on write,
 * so the global counter is the last to go.
 */
export function compactFreeReportRateLimitMemory(now = Date.now(), maxKeys = MEMORY_MAX_KEYS) {
  for (const [key, row] of memory) {
    if (row.expiresAt <= now) memory.delete(key);
  }
  while (memory.size > maxKeys) {
    const oldest = memory.keys().next().value;
    if (oldest === undefined) break;
    memory.delete(oldest);
  }
}

function blocked(buckets, counts) {
  return buckets.some((bucket, index) => counts[index] >= bucket.max);
}

async function upstashPipeline(url, token, commands, fetchImpl) {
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
  if (!Array.isArray(data) || data.length !== commands.length) {
    throw new Error('Upstash rate limit returned an unexpected body');
  }
  return data;
}

function countFromRedis(result) {
  if (result == null) return 0;
  const count = Number(result);
  if (!Number.isFinite(count)) throw new Error('Upstash rate limit returned an unexpected count');
  return count;
}

async function upstashConsume(url, token, buckets, fetchImpl) {
  const read = await upstashPipeline(
    url,
    token,
    buckets.map((bucket) => ['GET', bucket.key]),
    fetchImpl,
  );
  const counts = read.map((row) => countFromRedis(row?.result));
  if (blocked(buckets, counts)) {
    return { ok: false, status: 429, error: 'Too many report emails. Please try again later.' };
  }

  const writes = [];
  for (const bucket of buckets) {
    writes.push(['INCR', bucket.key]);
    writes.push(['EXPIRE', bucket.key, bucket.ttlSec]);
  }
  const written = await upstashPipeline(url, token, writes, fetchImpl);
  written.forEach((row, index) => {
    if (writes[index][0] === 'INCR' && typeof row?.result !== 'number') {
      throw new Error('Upstash rate limit returned an unexpected count');
    }
  });
  return { ok: true, store: 'upstash' };
}

const LIMITED = { ok: false, status: 429, error: 'Too many report emails. Please try again later.' };
const UNAVAILABLE = { ok: false, status: 503, error: 'Email delivery is temporarily unavailable' };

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
      return UNAVAILABLE;
    }
    try {
      return await upstashConsume(url, token, buckets, fetchImpl);
    } catch (err) {
      console.error('Free report rate limit store failed:', String(err?.message || err).slice(0, 160));
      return UNAVAILABLE;
    }
  }

  compactFreeReportRateLimitMemory(now);
  const counts = buckets.map((bucket) => memoryCount(bucket.key, now));
  if (blocked(buckets, counts)) return LIMITED;
  for (const bucket of buckets) memoryCommit(bucket.key, bucket.ttlSec, now);
  compactFreeReportRateLimitMemory(now);
  return { ok: true, store: 'memory' };
}
