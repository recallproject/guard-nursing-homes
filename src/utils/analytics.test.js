import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, beforeEach, afterEach } from 'node:test';
import { productsForNeed, AFTER_CARE_NEEDS } from '../data/afterCare.js';
import {
  REDIRECT_CAPTURE,
  affiliateClickProperties,
  checkoutStartedProperties,
  funnelPixelCall,
  funnelPostHogProperties,
  onAffiliateLinkClick,
  purchaseDedupeKey,
  track,
  trackBeforeRedirect,
  trackCheckoutStarted,
  trackDownload,
  trackFunnel,
  trackPurchaseCompleted,
} from './analytics.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

function readSrc(relPath) {
  return readFileSync(join(root, relPath), 'utf8');
}

function memoryStorage() {
  const data = new Map();
  return {
    getItem(key) { return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { data.set(key, String(value)); },
    removeItem(key) { data.delete(key); },
  };
}

describe('checkout_started properties', () => {
  it('includes product, price, page, placement, and ccn when present', () => {
    assert.deepEqual(checkoutStartedProperties({
      product: 'facility_brief',
      price: 29,
      ccn: '055559',
      placement: 'cta-rail',
      pagePath: '/facility/055559',
    }), {
      product: 'facility_brief',
      price: 29,
      page_path: '/facility/055559',
      placement: 'cta-rail',
      facility_id: '055559',
      ccn: '055559',
    });
  });

  it('records compare SKU, price, home count, and CCN list', () => {
    assert.deepEqual(checkoutStartedProperties({
      product: 'compare_brief_3',
      price: 69,
      ccns: ['195381', '195180', '195312'],
      homeCount: 3,
      placement: 'watchlist-compare',
      pagePath: '/watchlist',
    }), {
      product: 'compare_brief_3',
      price: 69,
      page_path: '/watchlist',
      placement: 'watchlist-compare',
      ccns: '195381,195180,195312',
      home_count: 3,
    });
  });

  it('omits facility id and non-numeric prices', () => {
    assert.deepEqual(checkoutStartedProperties({
      product: 'clinician_report',
      price: undefined,
      placement: 'ask-a-clinician',
      pagePath: '/ask-a-clinician',
    }), {
      product: 'clinician_report',
      page_path: '/ask-a-clinician',
      placement: 'ask-a-clinician',
    });
  });
});

describe('trackBeforeRedirect', () => {
  const previousWindow = globalThis.window;

  afterEach(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  });

  it('sends with sendBeacon immediately when PostHog is loaded', async () => {
    const calls = [];
    globalThis.window = {
      posthog: {
        __loaded: true,
        capture(event, properties, options) {
          calls.push({ event, properties, options });
        },
      },
    };
    let scheduled = 0;
    await trackBeforeRedirect('checkout_started', { product: 'facility_brief' }, {
      timeoutMs: 400,
      schedule() { scheduled += 1; },
    });
    assert.equal(scheduled, 0);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].event, 'checkout_started');
    assert.deepEqual(calls[0].options, REDIRECT_CAPTURE);
  });

  it('waits for the capture promise but not past the timeout', async () => {
    let resolveCapture;
    const calls = [];
    globalThis.window = {
      posthog: {
        __loaded: true,
        capture(event) {
          calls.push(event);
          return new Promise((resolve) => { resolveCapture = resolve; });
        },
      },
    };
    const queue = [];
    let time = 0;
    const pending = trackBeforeRedirect('checkout_started', {}, {
      timeoutMs: 100,
      now: () => time,
      schedule(fn, ms) {
        const id = queue.length + 1;
        queue.push({ id, fn, at: time + ms });
        return id;
      },
      cancel(id) {
        const index = queue.findIndex((item) => item.id === id);
        if (index >= 0) queue.splice(index, 1);
      },
    });
    assert.equal(calls.length, 1);
    resolveCapture();
    await pending;
    assert.equal(queue.length, 0);
  });

  it('does not block past the timeout when PostHog is still a stub', async () => {
    const calls = [];
    globalThis.window = {
      posthog: {
        __loaded: false,
        capture(event) { calls.push(event); },
      },
    };
    const queue = [];
    let time = 0;
    const pending = trackBeforeRedirect('checkout_started', { product: 'facility_brief' }, {
      timeoutMs: 50,
      now: () => time,
      schedule(fn, ms) {
        queue.push({ fn, at: time + ms });
      },
      cancel() {},
    });
    let guard = 0;
    while (queue.length && guard < 20) {
      guard += 1;
      const next = queue.shift();
      time = next.at;
      next.fn();
    }
    await pending;
    assert.equal(calls.length, 1);
    assert.ok(time >= 50);
  });

  it('track() no-ops when posthog is missing', () => {
    globalThis.window = {};
    assert.equal(track('checkout_started', {}), undefined);
  });
});

describe('purchase_completed dedupe', () => {
  const previousWindow = globalThis.window;
  const previousStorage = globalThis.localStorage;

  beforeEach(() => {
    globalThis.localStorage = memoryStorage();
    globalThis.window = {
      posthog: {
        __loaded: true,
        capture() {},
      },
    };
  });

  afterEach(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    if (previousStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousStorage;
  });

  it('fires once per session_id and records has_session_id', () => {
    const calls = [];
    globalThis.window.posthog.capture = (event, properties) => {
      calls.push({ event, properties });
    };
    assert.equal(trackPurchaseCompleted({ product: 'facility_brief', sessionId: 'cs_123' }), true);
    assert.equal(trackPurchaseCompleted({ product: 'facility_brief', sessionId: 'cs_123' }), false);
    assert.equal(trackPurchaseCompleted({ product: 'facility_brief', sessionId: 'cs_456' }), true);
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0].properties, {
      product: 'facility_brief',
      session_id: 'cs_123',
      has_session_id: true,
    });
    assert.equal(globalThis.localStorage.getItem(purchaseDedupeKey('facility_brief', 'cs_123')), '1');
  });

  it('keeps session-less hits so scanners stay visible', () => {
    const calls = [];
    globalThis.window.posthog.capture = (event, properties) => {
      calls.push(properties);
    };
    assert.equal(trackPurchaseCompleted({ product: 'facility_brief', sessionId: '' }), true);
    assert.equal(trackPurchaseCompleted({ product: 'facility_brief', sessionId: '' }), true);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].has_session_id, false);
    assert.equal(calls[0].session_id, '');
  });

  it('includes compare price and home count when provided', () => {
    const calls = [];
    globalThis.window.posthog.capture = (event, properties) => {
      calls.push(properties);
    };
    assert.equal(trackPurchaseCompleted({
      product: 'compare_brief_2',
      sessionId: 'cs_compare',
      price: 49,
      homeCount: 2,
      ccns: ['195381', '195312'],
    }), true);
    assert.equal(calls[0].product, 'compare_brief_2');
    assert.equal(calls[0].price, 49);
    assert.equal(calls[0].home_count, 2);
    assert.equal(calls[0].ccns, '195381,195312');
  });
});

describe('affiliate_click', () => {
  it('recognizes Vive aff=745, Target, and CareX, and ignores Medicare', () => {
    assert.deepEqual(
      affiliateClickProperties('https://www.vivehealth.com/products/shower-chair?aff=745', {
        productName: 'Vive Shower Chair',
        pagePath: '/after-care',
      }),
      {
        partner: 'vive',
        product_name: 'Vive Shower Chair',
        destination_url: 'https://www.vivehealth.com/products/shower-chair?aff=745',
        page_path: '/after-care',
      },
    );
    assert.equal(affiliateClickProperties('https://www.vivehealth.com/products/shower-chair'), null);
    assert.equal(affiliateClickProperties('https://www.vivehealth.com/products/shower-chair?aff=1'), null);
    assert.equal(
      affiliateClickProperties('https://www.target.com/p/rollator/-/A-1', { pagePath: '/after-care' }).partner,
      'target',
    );
    assert.equal(
      affiliateClickProperties('https://goto.target.com/product', { pagePath: '/after-care' }).partner,
      'target',
    );
    assert.equal(
      affiliateClickProperties('https://www.carex.com/shower-chair', {
        productName: 'Carex Shower Chair',
        pagePath: '/after-care',
      }).partner,
      'carex',
    );
    assert.equal(
      affiliateClickProperties('https://www.medicare.gov/coverage/walkers', { pagePath: '/after-care' }),
      null,
    );
  });

  it('classifies every live Vive pick and no Medicare coverage link', () => {
    const picks = AFTER_CARE_NEEDS.flatMap((need) => productsForNeed(need.id));
    const vive = picks.filter((pick) => pick.kind === 'vive');
    assert.ok(vive.length > 0);
    for (const pick of vive) {
      const props = affiliateClickProperties(pick.affiliateUrl, {
        productName: pick.title,
        pagePath: '/after-care',
      });
      assert.equal(props.partner, 'vive');
      assert.equal(props.product_name, pick.title);
    }
    for (const pick of picks.filter((item) => item.kind === 'coverage')) {
      assert.equal(affiliateClickProperties(pick.coverageUrl, { productName: pick.title }), null);
    }
  });

  it('fires from an anchor click and ignores other links', () => {
    const calls = [];
    const trackFn = (event, properties, options) => calls.push({ event, properties, options });
    const anchor = (href, productName) => ({
      href,
      getAttribute(name) { return name === 'data-product-name' ? productName : null; },
    });
    onAffiliateLinkClick({
      button: 0,
      target: { closest: () => anchor('https://www.vivehealth.com/products/shower-chair?aff=745', 'Vive Shower Chair') },
    }, { pagePath: '/facility/675408', trackFn });
    onAffiliateLinkClick({
      button: 0,
      target: { closest: () => anchor('https://www.medicare.gov/coverage/walkers', 'Walkers') },
    }, { pagePath: '/after-care', trackFn });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].event, 'affiliate_click');
    assert.equal(calls[0].properties.partner, 'vive');
    assert.equal(calls[0].properties.page_path, '/facility/675408');
    assert.deepEqual(calls[0].options, REDIRECT_CAPTURE);
  });
});

describe('commerce wiring on main', () => {
  it('flushes checkout_started inside every Stripe redirect helper', () => {
    const stripe = readSrc('src/utils/stripe.js');
    assert.equal(stripe.includes("posthog.init"), false);
    for (const product of ["product: 'facility_brief'", "product: 'clinician_report'", 'product: priceKey', 'product: offer.product']) {
      const at = stripe.indexOf(product);
      assert.ok(at > 0, product);
      const href = stripe.indexOf('window.location.href', at);
      assert.ok(href > at, product);
    }
    const offers = readSrc('src/utils/compareBriefOffer.js');
    assert.match(offers, /compare_brief_2/);
    assert.match(offers, /compare_brief_3/);
    assert.match(stripe, /checkoutCompareBrief/);
  });

  it('passes placement from each live Facility Brief trigger', () => {
    const downloads = readSrc('src/components/FacilityDownloads.jsx');
    const compare = readSrc('src/components/WatchlistCompareView.jsx');
    const evidence = readSrc('src/pages/EvidencePage.jsx');
    assert.match(downloads, /checkoutSingleReport\(ccn, \{ placement \}\)/);
    assert.match(compare, /placement: 'watchlist-compare'/);
    assert.match(evidence, /placement: 'evidence-page'/);
    assert.match(readSrc('src/pages/PricingPage.jsx'), /placement: 'pricing'/);
  });

  it('records purchase_completed on the Stripe success routes that exist', () => {
    assert.match(readSrc('src/pages/EvidenceSuccessPage.jsx'), /product: 'facility_brief'/);
    assert.match(readSrc('src/pages/EvidenceSuccessPage.jsx'), /data\.product \|\| 'facility_brief'/);
    assert.match(readSrc('src/pages/SuccessPage.jsx'), /trackPurchaseCompleted/);
    assert.match(readSrc('src/pages/SuccessPage.jsx'), /pending_compare_ccns/);
    assert.equal(readSrc('src/App.jsx').includes('compare-brief-success'), false);
    assert.match(readSrc('src/App.jsx'), /compare-brief-sample/);
  });

  it('reuses the index.html snippet and listens for affiliate clicks', () => {
    const html = readSrc('index.html');
    assert.equal((html.match(/posthog\.init\(/g) || []).length, 1);
    const main = readSrc('src/main.jsx');
    assert.match(main, /installAffiliateClickTracking\(\)/);
    assert.equal(main.includes('posthog.init'), false);
    assert.match(readSrc('src/components/afterCare/AfterCareProductCard.jsx'), /data-product-name=\{pick\.title\}/);
    assert.match(readSrc('src/components/careAtHome/CareAtHomeDialog.jsx'), /form: 'claim'/);
    assert.match(readSrc('src/pages/CareAtHomePage.jsx'), /form: 'request'/);
  });
});

describe('trackDownload', () => {
  const previousWindow = globalThis.window;

  afterEach(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  });

  function installAnalytics() {
    const captures = [];
    const plausibles = [];
    globalThis.window = {
      posthog: {
        capture(event, properties, options) {
          captures.push({ event, properties, options });
        },
      },
      plausible(...args) {
        plausibles.push(args);
      },
    };
    return { captures, plausibles };
  }

  it('writes pdf_downloaded with report and keeps the Plausible goal props', () => {
    const { captures, plausibles } = installAnalytics();
    const props = { ccn: '055559', state: 'CA', placement: 'cta-rail' };
    trackDownload('family', props, 'Free-PDF-Download');
    assert.equal(captures.length, 1);
    assert.equal(captures[0].event, 'pdf_downloaded');
    assert.deepEqual(captures[0].properties, {
      ccn: '055559',
      state: 'CA',
      placement: 'cta-rail',
      report: 'family',
    });
    assert.deepEqual(captures[0].options, REDIRECT_CAPTURE);
    assert.deepEqual(plausibles, [['Free-PDF-Download', { props }]]);
    assert.equal(props.report, undefined);
  });

  it('forwards a report prop the caller already sent to Plausible', () => {
    const { captures, plausibles } = installAnalytics();
    trackDownload('family', { report: 'family', placement: 'downloads-section' }, 'Free-PDF-Download');
    assert.equal(captures[0].properties.report, 'family');
    assert.equal(plausibles[0][1].props.report, 'family');
    assert.equal(plausibles[0][0], 'Free-PDF-Download');
  });

  it('sends a bare Plausible goal when there are no custom props', () => {
    const { captures, plausibles } = installAnalytics();
    trackDownload('hospice-compare-csv', {}, 'Hospice-Compare-CSV-Download');
    assert.equal(captures[0].properties.report, 'hospice-compare-csv');
    assert.deepEqual(captures[0].options, REDIRECT_CAPTURE);
    assert.deepEqual(plausibles, [['Hospice-Compare-CSV-Download']]);
  });

  it('still calls Plausible when PostHog is missing and does not throw when both are missing', () => {
    const plausibles = [];
    globalThis.window = {
      plausible(...args) { plausibles.push(args); },
    };
    trackDownload('sample-evidence', { type: 'evidence' }, 'Sample-PDF-Download');
    assert.deepEqual(plausibles, [['Sample-PDF-Download', { props: { type: 'evidence' } }]]);

    globalThis.window = {};
    assert.doesNotThrow(() => trackDownload('family', { ccn: '1' }, 'Free-PDF-Download'));
    globalThis.window = {
      posthog: { capture() { throw new Error('posthog down'); } },
      plausible() { throw new Error('plausible down'); },
    };
    assert.doesNotThrow(() => trackDownload('family', { ccn: '1' }, 'Free-PDF-Download'));
  });
});

describe('pdf download call sites', () => {
  const spots = [
    ['src/components/FacilityDownloads.jsx', /trackDownload\(\s*'family'/, 'Free-PDF-Download'],
    ['src/components/DownloadButton.jsx', /trackDownload\(\s*'family'/, 'Free-PDF-Download'],
    ['src/components/WatchlistCompareView.jsx', /trackDownload\(\s*'family'/, 'Free-PDF-Download'],
    ['src/components/WatchlistCompareView.jsx', /trackDownload\(\s*'compare-snapshot'/, 'Free-PDF-Download'],
    ['src/pages/EvidencePage.jsx', /trackDownload\(\s*'facility-brief'/, 'PDF-Download'],
    ['src/components/landing/TwoReportsSection.jsx', /trackDownload\(\s*'sample-family'/, 'Sample-PDF-Download'],
    ['src/components/landing/TwoReportsSection.jsx', /trackDownload\(\s*'sample-evidence'/, 'Sample-PDF-Download'],
    ['src/components/landing/SampleReportCard.jsx', /trackDownload\(\s*'sample-family'/, 'Sample-PDF-Download'],
    ['src/pages/EvidenceSamplePage.jsx', /trackDownload\(\s*'sample-evidence'/, 'Sample-PDF-Download'],
    ['src/components/HeroReportPreview.jsx', /trackDownload\(\s*'sample-evidence'/, 'Sample-PDF-Download'],
    ['src/components/landing/LandingV4.jsx', /trackDownload\(\s*'sample-evidence'/, 'Sample-PDF-Download'],
    ['src/components/landing/LandingV5.jsx', /trackDownload\(\s*'sample-evidence'/, 'Sample-PDF-Download'],
    ['src/pages/CompareBriefDownload.jsx', /trackDownload\(\s*'compare-brief-sample'/, 'Sample-PDF-Download'],
    ['src/pages/CompareBriefDownload.jsx', /trackDownload\(\s*'compare-brief',/, 'PDF-Download'],
    ['src/pages/ScreeningPage.jsx', /trackDownload\(\s*'screening'/, 'Screening-PDF-Download'],
    ['src/pages/ReferralScorecardPage.jsx', /trackDownload\(\s*'referral-scorecard'/, 'Referral-Scorecard-PDF-Download'],
    ['src/pages/HospiceComparePage.jsx', /trackDownload\(\s*'hospice-compare-csv'/, 'Hospice-Compare-CSV-Download'],
  ];

  for (const [file, reportCall, goal] of spots) {
    it(`${file} dual-writes ${goal}`, () => {
      const src = readSrc(file);
      assert.match(src, reportCall);
      assert.match(src, new RegExp(`['"]${goal}['"]`));
      assert.doesNotMatch(src, new RegExp(`plausible\\(\\s*['"]${goal}['"]`));
    });
  }
});

describe('funnel instrumentation (Build 1)', () => {
  const previousWindow = globalThis.window;
  const previousStorage = globalThis.localStorage;
  let posthogCalls;
  let fbqCalls;

  beforeEach(() => {
    posthogCalls = [];
    fbqCalls = [];
    globalThis.localStorage = memoryStorage();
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
    if (previousStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousStorage;
  });

  it('builds PostHog properties with plan names and typed fields', () => {
    assert.deepEqual(funnelPostHogProperties('Search', {
      query: '  Oakland  ', resultsCount: 0, setting: 'snf', surface: 'state', pagePath: '/state/CA',
    }), {
      page_path: '/state/CA', query: 'Oakland', setting: 'snf', surface: 'state', results_count: 0,
    });
    assert.deepEqual(funnelPostHogProperties('FacilityView', {
      facility_name: 'Avir at Overton', ccn: '675408', state: 'TX', pagePath: '/facility/675408',
    }), {
      page_path: '/facility/675408', facility_name: 'Avir at Overton', ccn: '675408', state: 'TX', setting: 'snf',
    });
    assert.deepEqual(funnelPostHogProperties('CompareView', {
      homeCount: 2, ccns: ['195381', '195312'], source: 'compare-now', pagePath: '/watchlist',
    }), {
      page_path: '/watchlist', source: 'compare-now', home_count: 2, ccns: '195381,195312',
    });
    assert.deepEqual(funnelPostHogProperties('AgentNavigate', {
      destination_type: 'compare', pagePath: '/',
    }), {
      page_path: '/', destination_type: 'compare',
    });
  });

  it('Purchase properties never carry a session id', () => {
    const props = funnelPostHogProperties('Purchase', {
      product: 'compare_brief_2', price: 49, homeCount: 2, ccns: ['195381', '195312'], pagePath: '/evidence-success',
    });
    assert.deepEqual(props, {
      page_path: '/evidence-success', product: 'compare_brief_2', price: 49, home_count: 2, ccns: '195381,195312',
    });
    assert.equal('session_id' in props, false);
  });

  it('maps steps to Meta Pixel standard events where they exist, custom otherwise', () => {
    assert.deepEqual(funnelPixelCall('Search', { query: 'Oakland' }), {
      method: 'track', event: 'Search', params: { search_string: 'Oakland' },
    });
    assert.deepEqual(funnelPixelCall('FacilityView', { facility_name: 'Avir', ccn: '675408' }), {
      method: 'track', event: 'ViewContent',
      params: { content_name: 'Avir', content_ids: ['675408'], content_type: 'product' },
    });
    assert.deepEqual(funnelPixelCall('EmailCapture', { product: 'Facility Brief', source: 'x' }), {
      method: 'track', event: 'Lead', params: { content_name: 'Facility Brief' },
    });
    assert.deepEqual(funnelPixelCall('Purchase', { product: 'facility_brief', price: 29, ccn: '055559' }), {
      method: 'track', event: 'Purchase',
      params: { content_name: 'facility_brief', content_ids: ['055559'], content_type: 'product', value: 29, currency: 'USD' },
    });
    assert.equal(funnelPixelCall('WatchlistAdd', { ccn: '1' }).method, 'trackCustom');
    assert.equal(funnelPixelCall('CompareView', { homeCount: 2 }).event, 'CompareView');
    assert.equal(funnelPixelCall('AgentOpened', {}).method, 'trackCustom');
    assert.equal(funnelPixelCall('NotAStep', {}), null);
  });

  it('trackFunnel fires each step once per network with the right names', async () => {
    assert.equal(await trackFunnel('Search', { query: 'Oakland', resultsCount: 5, setting: 'snf', surface: 'state' }), true);
    assert.equal(posthogCalls.length, 1);
    assert.equal(posthogCalls[0].event, 'Search');
    assert.equal(posthogCalls[0].properties.results_count, 5);
    assert.equal(fbqCalls.length, 1);
    assert.deepEqual(fbqCalls[0], { method: 'track', event: 'Search', params: { search_string: 'Oakland' } });
  });

  it('trackFunnel rejects unknown steps and no-ops without analytics globals', async () => {
    assert.equal(await trackFunnel('NotAStep', {}), false);
    assert.equal(posthogCalls.length, 0);
    assert.equal(fbqCalls.length, 0);
    globalThis.window = {};
    assert.equal(await trackFunnel('Search', { query: 'x' }), true);
    delete globalThis.window;
    assert.equal(await trackFunnel('Search', { query: 'x' }), true);
  });

  it('trackCheckoutStarted fires legacy checkout_started and funnel InitiateCheckout exactly once', async () => {
    await trackCheckoutStarted({
      product: 'facility_brief', price: 29, ccn: '055559', placement: 'cta-rail', pagePath: '/facility/055559',
    });
    const names = posthogCalls.map((c) => c.event);
    assert.deepEqual(names.sort(), ['InitiateCheckout', 'checkout_started']);
    const funnel = posthogCalls.find((c) => c.event === 'InitiateCheckout');
    assert.equal(funnel.properties.product, 'facility_brief');
    assert.equal(funnel.properties.price, 29);
    assert.equal(fbqCalls.length, 1);
    assert.equal(fbqCalls[0].event, 'InitiateCheckout');
    assert.equal(fbqCalls[0].params.value, 29);
    assert.equal(fbqCalls[0].params.currency, 'USD');
  });

  it('Purchase fires only for verified payments, never for unverified landings', () => {
    // Unverified (no session / pre-verification subscription path):
    // legacy PostHog event only, no funnel Purchase on either network.
    assert.equal(trackPurchaseCompleted({ product: 'facility_brief', sessionId: 'cs_unverified' }), true);
    assert.equal(posthogCalls.filter((c) => c.event === 'Purchase').length, 0);
    assert.equal(posthogCalls.filter((c) => c.event === 'purchase_completed').length, 1);
    assert.equal(fbqCalls.length, 0);

    // Verified (server-confirmed Stripe payment on /evidence-success):
    assert.equal(trackPurchaseCompleted({
      product: 'compare_brief_2', sessionId: 'cs_verified', price: 49, homeCount: 2, ccns: ['195381', '195312'], verified: true,
    }), true);
    const purchases = posthogCalls.filter((c) => c.event === 'Purchase');
    assert.equal(purchases.length, 1);
    assert.equal(purchases[0].properties.price, 49);
    assert.equal(purchases[0].properties.home_count, 2);
    assert.equal(fbqCalls.length, 1);
    assert.equal(fbqCalls[0].event, 'Purchase');
    assert.equal(fbqCalls[0].params.value, 49);

    // A repeat verified call for the same session is deduped — no second Purchase.
    assert.equal(trackPurchaseCompleted({
      product: 'compare_brief_2', sessionId: 'cs_verified', price: 49, verified: true,
    }), false);
    assert.equal(posthogCalls.filter((c) => c.event === 'Purchase').length, 1);
    assert.equal(fbqCalls.length, 1);
  });

  it('call sites wire the funnel steps (source check)', () => {
    assert.match(readSrc('src/pages/FacilityPage.jsx'), /trackFunnel\('FacilityView'/);
    assert.match(readSrc('src/hooks/useWatchlist.jsx'), /trackFunnel\('WatchlistAdd'/);
    assert.match(readSrc('src/pages/WatchlistPage.jsx'), /trackFunnel\('CompareView'/);
    assert.match(readSrc('src/pages/StatePage.jsx'), /trackFunnel\('Search'/);
    assert.match(readSrc('src/pages/SettingHomePage.jsx'), /trackFunnel\('Search'/);
    assert.match(readSrc('src/components/SearchOverlay.jsx'), /trackFunnel\('Search'/);
    assert.match(readSrc('src/components/AskOversight.jsx'), /trackFunnel\('AgentOpened'/);
    assert.match(readSrc('src/components/AskOversight.jsx'), /trackFunnel\('AgentSearch'/);
    assert.match(readSrc('src/components/AskOversight.jsx'), /trackFunnel\('AgentNavigate'/);
    assert.match(readSrc('src/pages/EvidenceSuccessPage.jsx'), /verified: true/);
  });
});
