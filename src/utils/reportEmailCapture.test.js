import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { captureReportEmail, reportListEndpoint } from './reportEmailCapture.js';

describe('reportListEndpoint', () => {
  it('builds the Formspree URL from VITE_FORMSPREE_LIST_ID', () => {
    assert.equal(
      reportListEndpoint({ VITE_FORMSPREE_LIST_ID: 'xdezogbd' }),
      'https://formspree.io/f/xdezogbd'
    );
  });

  it('returns empty when the env var is unset or malformed', () => {
    assert.equal(reportListEndpoint({}), '');
    assert.equal(reportListEndpoint({ VITE_FORMSPREE_LIST_ID: '' }), '');
    assert.equal(reportListEndpoint({ VITE_FORMSPREE_LIST_ID: 'not a valid id!' }), '');
  });
});

describe('captureReportEmail', () => {
  it('does not call fetch when no endpoint is configured', async () => {
    let called = false;
    const result = await captureReportEmail('family@example.com', {}, {
      endpoint: '',
      fetchImpl: async () => { called = true; return { ok: true }; },
    });
    assert.equal(called, false);
    assert.deepEqual(result, { ok: false, mode: 'unconfigured' });
  });

  it('posts the email and context as JSON', async () => {
    let seen = null;
    const result = await captureReportEmail('family@example.com', {
      ccn: '675408', facility: 'Avir at Overton', state: 'TX', placement: 'downloads-section',
    }, {
      endpoint: 'https://formspree.io/f/testlist',
      fetchImpl: async (url, options) => { seen = { url, options }; return { ok: true }; },
    });
    assert.equal(result.ok, true);
    assert.equal(seen.url, 'https://formspree.io/f/testlist');
    const body = JSON.parse(seen.options.body);
    assert.equal(body.email, 'family@example.com');
    assert.equal(body._replyto, 'family@example.com');
    assert.equal(body.ccn, '675408');
    assert.equal(body.source, 'family-report-download');
  });

  it('carries the product field for paid checkout captures', async () => {
    let seen = null;
    const result = await captureReportEmail('buyer@example.com', {
      subject: 'Compare Brief checkout started — email capture',
      source: 'compare-brief-checkout',
      product: 'Compare Brief 2',
      placement: 'watchlist-compare',
    }, {
      endpoint: 'https://formspree.io/f/testlist',
      fetchImpl: async (url, options) => { seen = { url, options }; return { ok: true }; },
    });
    assert.equal(result.ok, true);
    const body = JSON.parse(seen.options.body);
    assert.equal(body.product, 'Compare Brief 2');
    assert.equal(body.source, 'compare-brief-checkout');
    assert.equal(body._subject, 'Compare Brief checkout started — email capture');
  });

  it('never throws when the post fails', async () => {
    const result = await captureReportEmail('family@example.com', {}, {
      endpoint: 'https://formspree.io/f/testlist',
      fetchImpl: async () => { throw new Error('network down'); },
    });
    assert.deepEqual(result, { ok: false, mode: 'error' });
  });
});
