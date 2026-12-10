import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const DATA_CACHE = 'public, max-age=86400, stale-while-revalidate=604800';

function header(block, key) {
  return block.headers.find((item) => item.key === key)?.value;
}

describe('vercel /data cache headers', () => {
  const vercel = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'));
  const dataBlocks = vercel.headers.filter((block) => String(block.source).startsWith('/data/'));

  it('caches every /data/ path for a day with stale-while-revalidate and noindex', () => {
    assert.ok(dataBlocks.length >= 1);
    assert.ok(dataBlocks.some((block) => block.source === '/data/(.*)'));
    for (const block of dataBlocks) {
      assert.equal(header(block, 'Cache-Control'), DATA_CACHE, block.source);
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
