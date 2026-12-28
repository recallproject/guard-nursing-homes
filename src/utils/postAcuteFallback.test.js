import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseEmbeddedProviderFallback, parseEmbeddedRemovedNotice, parseEmbeddedStateFallback } from './postAcuteFallback.js';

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

const STATE_SAMPLE = JSON.stringify({
  setting: 'ltach',
  state: 'TX',
  providers: [
    { ccn: '452091', name: 'LONGVIEW CONTINUECARE HOSPITAL', city: 'LONGVIEW', state: 'TX', zip: '75601' },
    { ccn: '452114', name: 'ATRIUM MEDICAL CENTER', city: 'STAFFORD', state: 'TX', zip: '77477' },
  ],
});

describe('embedded post-acute state fallback', () => {
  it('parses a matching state snapshot with its providers', () => {
    const data = parseEmbeddedStateFallback(STATE_SAMPLE, { settingId: 'ltach', stateCode: 'TX' });
    assert.equal(data.providers.length, 2);
    assert.equal(data.providers[0].ccn, '452091');
  });

  it('rejects a snapshot for a different state (stale after SPA navigation)', () => {
    assert.equal(parseEmbeddedStateFallback(STATE_SAMPLE, { settingId: 'ltach', stateCode: 'LA' }), null);
  });

  it('rejects a snapshot for a different setting', () => {
    assert.equal(parseEmbeddedStateFallback(STATE_SAMPLE, { settingId: 'irf', stateCode: 'TX' }), null);
  });

  it('rejects empty or malformed snapshots', () => {
    assert.equal(parseEmbeddedStateFallback('', { settingId: 'ltach', stateCode: 'TX' }), null);
    assert.equal(parseEmbeddedStateFallback('not json', { settingId: 'ltach', stateCode: 'TX' }), null);
    assert.equal(
      parseEmbeddedStateFallback('{"setting":"ltach","state":"TX","providers":[]}', { settingId: 'ltach', stateCode: 'TX' }),
      null
    );
    assert.equal(
      parseEmbeddedStateFallback('{"setting":"ltach","state":"TX","providers":[{"name":"X"}]}', { settingId: 'ltach', stateCode: 'TX' }),
      null
    );
  });
});

const REMOVED_SAMPLE = JSON.stringify({
  setting: 'irf',
  removed: { ccn: '10T126', name: 'PALMS OF PASADENA HOSPITAL', notice_date: '2026-12-28' },
  meta: { cmsReleaseDate: '2026-12-16' },
});

describe('embedded removed-provider notice (all settings)', () => {
  it('parses an IRF removed notice matching the route', () => {
    const data = parseEmbeddedRemovedNotice(REMOVED_SAMPLE, { ccn: '10T126', settingId: 'irf' });
    assert.equal(data.record.name, 'PALMS OF PASADENA HOSPITAL');
    assert.equal(data.meta.cmsReleaseDate, '2026-12-16');
  });

  it('rejects a notice for a different setting or provider', () => {
    assert.equal(parseEmbeddedRemovedNotice(REMOVED_SAMPLE, { ccn: '10T126', settingId: 'ltach' }), null);
    assert.equal(parseEmbeddedRemovedNotice(REMOVED_SAMPLE, { ccn: '999999', settingId: 'irf' }), null);
  });

  it('rejects malformed content', () => {
    assert.equal(parseEmbeddedRemovedNotice('', { ccn: '10T126', settingId: 'irf' }), null);
    assert.equal(parseEmbeddedRemovedNotice('not json', { ccn: '10T126', settingId: 'irf' }), null);
    assert.equal(
      parseEmbeddedRemovedNotice('{"setting":"irf","removed":{"ccn":"10T126"}}', { ccn: '10T126', settingId: 'irf' }),
      null
    );
  });
});
