import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const LONG_CACHE = 'public, max-age=86400, stale-while-revalidate=604800';
const HOUR_CACHE = 'public, max-age=3600';
const LONG_SOURCES = [
  '/data/states/(.*)',
  '/data/home-health/(.*)',
  '/data/irf/(.*)',
  '/data/ltach/(.*)',
  '/data/search-index.json',
  '/data/antipsychotic_alerts.json',
  '/data/chain_performance.json',
  '/data/facility-page-aggregates.json',
];

function header(block, key) {
  return block.headers.find((item) => item.key === key)?.value;
}

describe('vercel /data cache headers', () => {
  const vercel = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'));
  const dataBlocks = vercel.headers.filter((block) => String(block.source).startsWith('/data/'));

  it('keeps a day-long cache on bulk data files and a one-hour cache on blog and the /data catch-all', () => {
    const catchAllAt = dataBlocks.findIndex((block) => block.source === '/data/(.*)');
    const blogAt = dataBlocks.findIndex((block) => block.source === '/data/blog/(.*)');
    assert.ok(catchAllAt !== -1);
    assert.ok(blogAt > catchAllAt, 'blog rule must come after the catch-all so it keeps the short TTL');
    assert.equal(header(dataBlocks[catchAllAt], 'Cache-Control'), HOUR_CACHE);
    assert.equal(header(dataBlocks[blogAt], 'Cache-Control'), HOUR_CACHE);

    for (const source of LONG_SOURCES) {
      const at = dataBlocks.findIndex((block) => block.source === source);
      assert.ok(at > catchAllAt, `${source} must override the short catch-all`);
      assert.equal(header(dataBlocks[at], 'Cache-Control'), LONG_CACHE, source);
    }

    for (const block of dataBlocks) {
      assert.equal(header(block, 'X-Robots-Tag'), 'noindex, nofollow', block.source);
    }
  });

  it('leaves API responses uncached', () => {
    const webhook = vercel.headers.find((block) => block.source === '/api/stripe-webhook');
    const freeReport = vercel.headers.find((block) => block.source === '/api/send-free-report');
    assert.equal(header(webhook, 'Cache-Control'), 'no-store');
    assert.equal(header(freeReport, 'Cache-Control'), 'no-store');
  });
});
