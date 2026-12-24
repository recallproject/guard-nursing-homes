import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseEmbeddedProviderFallback } from './postAcuteFallback.js';

const SAMPLE = JSON.stringify({
  setting: 'ltach',
  ccn: '452091',
  name: 'LONGVIEW CONTINUECARE HOSPITAL',
  city: 'LONGVIEW',
  state: 'TX',
  zip: '75601',
});

describe('embedded post-acute provider fallback', () => {
  it('parses a matching fallback block', () => {
    const data = parseEmbeddedProviderFallback(SAMPLE, { settingId: 'ltach', ccn: '452091' });
    assert.equal(data.name, 'LONGVIEW CONTINUECARE HOSPITAL');
    assert.equal(data.city, 'LONGVIEW');
  });

  it('rejects a fallback for a different provider (stale after SPA navigation)', () => {
    assert.equal(parseEmbeddedProviderFallback(SAMPLE, { settingId: 'ltach', ccn: '450001' }), null);
  });

  it('rejects a fallback for a different setting', () => {
    assert.equal(parseEmbeddedProviderFallback(SAMPLE, { settingId: 'irf', ccn: '452091' }), null);
  });

  it('rejects missing or malformed content', () => {
    assert.equal(parseEmbeddedProviderFallback('', { settingId: 'ltach', ccn: '452091' }), null);
    assert.equal(parseEmbeddedProviderFallback('not json', { settingId: 'ltach', ccn: '452091' }), null);
    assert.equal(parseEmbeddedProviderFallback('{"ccn":"452091"}', { settingId: 'ltach', ccn: '452091' }), null);
  });
});
