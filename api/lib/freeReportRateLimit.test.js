import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  consumeFreeReportRateLimit,
  FREE_REPORT_LIMITS,
  resetFreeReportRateLimitMemory,
} from './freeReportRateLimit.js';

const now = Date.parse('2026-12-08T17:00:00Z');

function memoryLimit(overrides) {
  return consumeFreeReportRateLimit({
    ip: '198.51.100.10',
    email: 'family@example.com',
    ccn: '235504',
    now,
    env: {},
    ...overrides,
  });
}

test('blocks the next send after the per-IP hourly cap', async () => {
  resetFreeReportRateLimitMemory();
  for (let i = 0; i < FREE_REPORT_LIMITS.perIpPerHour; i += 1) {
    const result = await memoryLimit({ email: `person${i}@example.com` });
    assert.equal(result.ok, true);
    assert.equal(result.store, 'memory');
  }
  const blocked = await memoryLimit({ email: 'someone-else@example.com' });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.status, 429);
});

test('blocks the next send after the per-recipient daily cap, ignoring case', async () => {
  resetFreeReportRateLimitMemory();
  for (let i = 0; i < FREE_REPORT_LIMITS.perRecipientPerDay; i += 1) {
    const result = await memoryLimit({
      ip: `198.51.100.${i + 1}`,
      email: i % 2 === 0 ? 'Family@Example.com' : 'family@example.com',
      ccn: String(100000 + i),
    });
    assert.equal(result.ok, true);
  }
  const blocked = await memoryLimit({
    ip: '203.0.113.50',
    email: 'FAMILY@example.com',
    ccn: '345179',
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.status, 429);
});

test('allows a single retry for the same recipient and facility, then blocks', async () => {
  resetFreeReportRateLimitMemory();
  assert.equal((await memoryLimit()).ok, true);
  assert.equal((await memoryLimit()).ok, true);
  const blocked = await memoryLimit();
  assert.equal(blocked.status, 429);
});

test('counts through Upstash when both REST env vars are set', async () => {
  let seen = null;
  const result = await consumeFreeReportRateLimit({
    ip: '203.0.113.8',
    email: 'family@example.com',
    ccn: '235504',
    now,
    env: {
      UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'secret-token',
    },
    fetchImpl: async (url, options) => {
      seen = { url, options, body: JSON.parse(options.body) };
      const results = seen.body.map((command) => ({ result: command[0] === 'INCR' ? 1 : 1 }));
      return { ok: true, json: async () => results };
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.store, 'upstash');
  assert.equal(seen.url, 'https://example.upstash.io/pipeline');
  assert.equal(seen.options.headers.Authorization, 'Bearer secret-token');
  assert.equal(seen.body[0][0], 'INCR');
  assert.match(seen.body[0][1], /^fr:ip:203\.0\.113\.8:/);
  assert.equal(seen.body[1][0], 'EXPIRE');
});

test('refuses the send when Upstash is configured and the store errors', async () => {
  const result = await consumeFreeReportRateLimit({
    ip: '203.0.113.8',
    email: 'family@example.com',
    ccn: '235504',
    now,
    env: {
      UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'secret-token',
    },
    fetchImpl: async () => {
      throw new Error('network down');
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 503);
});

test('refuses the send when only one Upstash variable is set', async () => {
  const result = await consumeFreeReportRateLimit({
    ip: '203.0.113.8',
    email: 'family@example.com',
    ccn: '235504',
    now,
    env: { UPSTASH_REDIS_REST_URL: 'https://example.upstash.io' },
    fetchImpl: async () => {
      throw new Error('should not be called');
    },
  });
  assert.equal(result.status, 503);
});
