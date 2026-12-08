import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  FREE_REPORT_SIGNUP_BUTTON,
  FREE_REPORT_SIGNUP_LABEL,
  FREE_REPORT_SIGNUP_MISSED,
  captureReportEmail,
  reportListEndpoint,
} from './reportEmailCapture.js';

describe('free report signup copy', () => {
  it('signs the visitor up for updates and does not promise an emailed PDF', () => {
    assert.match(FREE_REPORT_SIGNUP_LABEL, /Oversight updates/);
    assert.match(FREE_REPORT_SIGNUP_LABEL, /downloads to this device/);
    assert.equal(FREE_REPORT_SIGNUP_BUTTON, 'Download');
    assert.match(FREE_REPORT_SIGNUP_MISSED, /downloading to this device/);
    assert.doesNotMatch(`${FREE_REPORT_SIGNUP_LABEL} ${FREE_REPORT_SIGNUP_BUTTON} ${FREE_REPORT_SIGNUP_MISSED}`, /on its way|Send & download|emailed a copy/i);
  });
});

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

describe('captureReportEmail funnel EmailCapture (Build 1)', () => {
  const previousWindow = globalThis.window;
  let posthogCalls;
  let fbqCalls;

  beforeEach(() => {
    posthogCalls = [];
    fbqCalls = [];
    globalThis.window = {
      posthog: {
        __loaded: true,
        capture: (event, properties) => { posthogCalls.push({ event, properties }); },
      },
      fbq: (method, event, params) => { fbqCalls.push({ method, event, params }); },
    };
  });

  afterEach(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  });

  it('fires EmailCapture + Lead on an accepted post, with context and never the address', async () => {
    const result = await captureReportEmail('family@example.com', {
      source: 'facility-brief-checkout', product: 'Facility Brief', placement: 'downloads', ccn: '675408',
    }, {
      endpoint: 'https://formspree.io/f/testlist',
      fetchImpl: async () => ({ ok: true }),
    });
    assert.equal(result.ok, true);
    const captures = posthogCalls.filter((c) => c.event === 'EmailCapture');
    assert.equal(captures.length, 1);
    assert.equal(captures[0].properties.source, 'facility-brief-checkout');
    assert.equal(captures[0].properties.product, 'Facility Brief');
    assert.equal(captures[0].properties.ccn, '675408');
    assert.equal(JSON.stringify(captures[0].properties).includes('family@example.com'), false);
    const leads = fbqCalls.filter((c) => c.event === 'Lead');
    assert.equal(leads.length, 1);
    assert.equal(leads[0].method, 'track');
    assert.equal(JSON.stringify(leads[0].params).includes('family@example.com'), false);
  });

  it('does not fire EmailCapture when the post fails or is unconfigured', async () => {
    const failed = await captureReportEmail('family@example.com', {}, {
      endpoint: 'https://formspree.io/f/testlist',
      fetchImpl: async () => ({ ok: false }),
    });
    assert.equal(failed.ok, false);
    const unconfigured = await captureReportEmail('family@example.com', {}, {
      endpoint: '',
      fetchImpl: async () => ({ ok: true }),
    });
    assert.equal(unconfigured.ok, false);
    assert.equal(posthogCalls.filter((c) => c.event === 'EmailCapture').length, 0);
    assert.equal(fbqCalls.length, 0);
  });
});
