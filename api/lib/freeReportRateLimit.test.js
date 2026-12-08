import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  compactFreeReportRateLimitMemory,
  consumeFreeReportRateLimit,
  FREE_REPORT_LIMITS,
  freeReportRateLimitMemoryKeys,
  freeReportRateLimitMemorySize,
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

test('rejected requests do not spend the global cap or the target address quota', async () => {
  resetFreeReportRateLimitMemory();
  for (let i = 0; i < FREE_REPORT_LIMITS.perIpPerHour; i += 1) {
    assert.equal((await memoryLimit({ email: `person${i}@example.com` })).ok, true);
  }
  const sizeAfterAllowed = freeReportRateLimitMemorySize();
  for (let i = 0; i < FREE_REPORT_LIMITS.globalPerHour; i += 1) {
    const blocked = await memoryLimit({ email: `flood${i}@example.com` });
    assert.equal(blocked.status, 429);
  }
  assert.equal(freeReportRateLimitMemorySize(), sizeAfterAllowed);

  const someoneElse = await memoryLimit({
    ip: '203.0.113.77',
    email: 'other@example.com',
    ccn: '345179',
  });
  assert.equal(someoneElse.ok, true);

  const stillBlocked = await memoryLimit({ email: 'newperson@example.com' });
  assert.equal(stillBlocked.status, 429);

  const unusedAddress = await memoryLimit({
    ip: '203.0.113.78',
    email: 'flood0@example.com',
    ccn: '345179',
  });
  assert.equal(unusedAddress.ok, true);
});

test('evicts the oldest in-memory keys and keeps the global counter', async () => {
  resetFreeReportRateLimitMemory();
  await memoryLimit({ ip: '198.51.100.1', email: 'oldest@example.com' });
  await memoryLimit({ ip: '198.51.100.2', email: 'newer@example.com' });
  assert.ok(freeReportRateLimitMemorySize() > 1);
  compactFreeReportRateLimitMemory(now, 1);
  const keys = freeReportRateLimitMemoryKeys();
  assert.equal(keys.length, 1);
  assert.match(keys[0], /^fr:all:/);
});

test('counts through Upstash only after a read shows every bucket is under its cap', async () => {
  const calls = [];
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
      const body = JSON.parse(options.body);
      calls.push({ url, authorization: options.headers.Authorization, body });
      if (body[0][0] === 'GET') {
        return { ok: true, json: async () => body.map(() => ({ result: null })) };
      }
      const results = body.map((command) => ({ result: command[0] === 'INCR' ? 1 : 1 }));
      return { ok: true, json: async () => results };
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.store, 'upstash');
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://example.upstash.io/pipeline');
  assert.equal(calls[0].authorization, 'Bearer secret-token');
  assert.equal(calls[0].body[0][0], 'GET');
  assert.match(calls[0].body[0][1], /^fr:ip:203\.0\.113\.8:/);
  assert.equal(calls[0].body[3][0], 'GET');
  assert.match(calls[0].body[3][1], /^fr:all:/);
  assert.equal(calls[1].body[0][0], 'INCR');
  assert.equal(calls[1].body[1][0], 'EXPIRE');
  assert.equal(calls[1].body[6][0], 'INCR');
  assert.match(calls[1].body[6][1], /^fr:all:/);
});

test('does not write to Upstash when a narrow bucket is already full', async () => {
  const calls = [];
  const result = await consumeFreeReportRateLimit({
    ip: '203.0.113.8',
    email: 'family@example.com',
    ccn: '235504',
    now,
    env: {
      UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'secret-token',
    },
    fetchImpl: async (_url, options) => {
      const body = JSON.parse(options.body);
      calls.push(body);
      assert.equal(body[0][0], 'GET');
      return {
        ok: true,
        json: async () => body.map((_command, index) => ({ result: index === 0 ? '5' : null })),
      };
    },
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 429);
  assert.equal(calls.length, 1);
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
