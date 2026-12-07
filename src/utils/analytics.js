/**
 * PostHog custom event tracking helper.
 *
 * PostHog is initialized once in index.html via the global snippet.
 * Do not call posthog.init anywhere else. This module is the only
 * capture wrapper so custom events stay grep-able and consistent.
 *
 * Usage:
 *   import { track } from '../utils/analytics';
 *   track('facility_viewed', { ccn, name: facility.name });
 */

/** Capture options that survive a navigation (Stripe redirect, outbound link). */
export const REDIRECT_CAPTURE = Object.freeze({
  transport: 'sendBeacon',
  send_instantly: true,
});

const DEFAULT_REDIRECT_TIMEOUT_MS = 400;
const PURCHASE_DEDUPE_PREFIX = 'ph_purchase_completed:';

function pageWindow() {
  try {
    return globalThis.window;
  } catch {
    return undefined;
  }
}

function pageStorage() {
  try {
    const store = globalThis.localStorage;
    if (!store || typeof store.getItem !== 'function') return null;
    return store;
  } catch {
    return null;
  }
}

export function track(event, properties = {}, options) {
  const win = pageWindow();
  if (!win || typeof win.posthog?.capture !== 'function') return undefined;
  try {
    return win.posthog.capture(event, properties, options);
  } catch {
    return undefined;
  }
}

/* ------------------------------------------------------------------ */
/* Build 1: full funnel instrumentation                                */
/*                                                                     */
/* One helper for every funnel step in the level-up plan. PostHog      */
/* receives the plan's step name verbatim (Search, FacilityView, ...), */
/* so the PostHog funnel can be defined with the identical 8 steps.    */
/* Meta Pixel receives the standard event where one exists             */
/* (Search, ViewContent, Lead, InitiateCheckout, Purchase) and a       */
/* custom event otherwise (WatchlistAdd, CompareView, Agent*).         */
/* Step 1 (Visit) is not fired here: the Pixel snippet in index.html   */
/* already fires PageView and PostHog autocapture records $pageview.   */
/*                                                                     */
/* Privacy rules: EmailCapture carries context only, never the email   */
/* address. Agent events carry counts and destination types, never     */
/* chat text. Purchase is fired only from trackPurchaseCompleted       */
/* when the caller passes verified: true (server-confirmed Stripe      */
/* payment) — never from a click.                                      */
/* ------------------------------------------------------------------ */

export const FUNNEL_STEPS = Object.freeze([
  'Search',
  'FacilityView',
  'WatchlistAdd',
  'CompareView',
  'EmailCapture',
  'InitiateCheckout',
  'Purchase',
  'AgentOpened',
  'AgentSearch',
  'AgentNavigate',
]);

const FUNNEL_STEP_SET = new Set(FUNNEL_STEPS);

const PIXEL_STANDARD_EVENTS = Object.freeze({
  Search: 'Search',
  FacilityView: 'ViewContent',
  EmailCapture: 'Lead',
  InitiateCheckout: 'InitiateCheckout',
  Purchase: 'Purchase',
});

function cleanString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function ccnList(value) {
  if (Array.isArray(value)) return value.map((id) => String(id).trim()).filter(Boolean);
  if (typeof value === 'string' && value.trim()) return value.split(',').map((id) => id.trim()).filter(Boolean);
  return [];
}

/**
 * PostHog properties for a funnel step. Pure and exported for tests.
 * String fields are always present (possibly ''); numeric fields are
 * included only when finite, matching checkoutStartedProperties style.
 */
export function funnelPostHogProperties(step, properties = {}) {
  const props = properties && typeof properties === 'object' ? properties : {};
  const base = { page_path: props.pagePath ?? currentPagePath() };
  switch (step) {
    case 'Search': {
      const out = {
        ...base,
        query: cleanString(props.query).slice(0, 100),
        setting: cleanString(props.setting),
        surface: cleanString(props.surface),
      };
      const count = finiteNumber(props.resultsCount ?? props.results_count);
      if (count !== undefined) out.results_count = count;
      return out;
    }
    case 'FacilityView':
      return {
        ...base,
        facility_name: cleanString(props.facility_name ?? props.facilityName),
        ccn: cleanString(props.ccn),
        state: cleanString(props.state),
        setting: cleanString(props.setting) || 'snf',
      };
    case 'WatchlistAdd':
      return {
        ...base,
        ccn: cleanString(props.ccn),
        facility_name: cleanString(props.facility_name ?? props.facilityName),
      };
    case 'CompareView': {
      const ccns = ccnList(props.ccns);
      const out = { ...base, source: cleanString(props.source) };
      const count = finiteNumber(props.homeCount ?? props.home_count) ?? (ccns.length || undefined);
      if (count !== undefined) out.home_count = count;
      if (ccns.length) out.ccns = ccns.join(',');
      return out;
    }
    case 'EmailCapture':
      return {
        ...base,
        source: cleanString(props.source),
        product: cleanString(props.product),
        placement: cleanString(props.placement),
        ccn: cleanString(props.ccn),
      };
    case 'InitiateCheckout':
      return checkoutStartedProperties(props);
    case 'Purchase': {
      const out = { ...base, product: cleanString(props.product) };
      const price = finiteNumber(props.price);
      if (price !== undefined) out.price = price;
      const ccns = ccnList(props.ccns);
      const count = finiteNumber(props.homeCount ?? props.home_count) ?? (ccns.length || undefined);
      if (count !== undefined) out.home_count = count;
      if (ccns.length) out.ccns = ccns.join(',');
      return out;
    }
    case 'AgentOpened':
      return { ...base };
    case 'AgentSearch': {
      const out = { ...base };
      const count = finiteNumber(props.resultsCount ?? props.results_count);
      if (count !== undefined) out.results_count = count;
      return out;
    }
    case 'AgentNavigate':
      return { ...base, destination_type: cleanString(props.destination_type ?? props.destinationType) };
    default:
      return { ...base };
  }
}

/**
 * Meta Pixel call for a funnel step: { method, event, params } or null
 * when the step is unknown. Pure and exported for tests.
 */
export function funnelPixelCall(step, properties = {}) {
  if (!FUNNEL_STEP_SET.has(step)) return null;
  const props = properties && typeof properties === 'object' ? properties : {};
  const standard = PIXEL_STANDARD_EVENTS[step];
  const method = standard ? 'track' : 'trackCustom';
  const event = standard || step;
  const params = {};
  switch (step) {
    case 'Search': {
      const query = cleanString(props.query).slice(0, 100);
      if (query) params.search_string = query;
      break;
    }
    case 'FacilityView': {
      const name = cleanString(props.facility_name ?? props.facilityName);
      if (name) params.content_name = name;
      const ccn = cleanString(props.ccn);
      if (ccn) params.content_ids = [ccn];
      params.content_type = 'product';
      break;
    }
    case 'WatchlistAdd': {
      const ccn = cleanString(props.ccn);
      if (ccn) params.ccn = ccn;
      const name = cleanString(props.facility_name ?? props.facilityName);
      if (name) params.facility_name = name;
      break;
    }
    case 'CompareView': {
      const count = finiteNumber(props.homeCount ?? props.home_count) ?? (ccnList(props.ccns).length || undefined);
      if (count !== undefined) params.home_count = count;
      const ccns = ccnList(props.ccns);
      if (ccns.length) params.ccns = ccns.join(',');
      break;
    }
    case 'EmailCapture': {
      const name = cleanString(props.product) || cleanString(props.source);
      if (name) params.content_name = name;
      break;
    }
    case 'InitiateCheckout':
    case 'Purchase': {
      const product = cleanString(props.product);
      if (product) params.content_name = product;
      const ccns = ccnList(props.ccns);
      if (ccns.length) {
        params.content_ids = ccns;
        params.content_type = 'product';
      } else if (props.ccn) {
        params.content_ids = [cleanString(props.ccn)];
        params.content_type = 'product';
      }
      const count = finiteNumber(props.homeCount ?? props.home_count) ?? (ccns.length || undefined);
      if (count !== undefined) params.num_items = count;
      const price = finiteNumber(props.price);
      if (price !== undefined) {
        params.value = price;
        params.currency = 'USD';
      }
      break;
    }
    case 'AgentOpened':
      params.page_path = props.pagePath ?? currentPagePath();
      break;
    case 'AgentSearch': {
      const count = finiteNumber(props.resultsCount ?? props.results_count);
      if (count !== undefined) params.results_count = count;
      break;
    }
    case 'AgentNavigate': {
      const type = cleanString(props.destination_type ?? props.destinationType);
      if (type) params.destination_type = type;
      break;
    }
    default:
      break;
  }
  return { method, event, params };
}

function sendPixelForStep(step, properties) {
  const call = funnelPixelCall(step, properties);
  if (!call) return;
  const win = pageWindow();
  if (!win || typeof win.fbq !== 'function') return;
  try {
    win.fbq(call.method, call.event, call.params);
  } catch {
    // Analytics must never break the page.
  }
}

/**
 * Fire one funnel step to PostHog (plan step name) and Meta Pixel
 * (standard or custom event). No-ops safely when either network is
 * blocked or absent. Returns a promise resolving true when the step
 * is a known funnel step; with { beforeRedirect: true } the PostHog
 * capture uses the sendBeacon flush path from trackBeforeRedirect.
 */
export function trackFunnel(step, properties = {}, options = {}) {
  if (!FUNNEL_STEP_SET.has(step)) return Promise.resolve(false);
  sendPixelForStep(step, properties);
  const props = funnelPostHogProperties(step, properties);
  if (options.beforeRedirect) {
    return trackBeforeRedirect(step, props, options).then(() => true);
  }
  track(step, props, options.posthogOptions);
  return Promise.resolve(true);
}

/**
 * Dual-write a file download.
 * PostHog event is always `pdf_downloaded`, with `report` set from the first argument.
 * Plausible keeps the existing goal name and the caller's custom props (unchanged).
 * REDIRECT_CAPTURE so a new-tab or file navigation still delivers the PostHog hit.
 * Never throws. Never blocks the download.
 */
export function trackDownload(report, properties = {}, plausibleGoal) {
  const extra = properties && typeof properties === 'object' ? properties : {};
  const reportName = String(report ?? extra.report ?? '').trim();
  track('pdf_downloaded', { ...extra, report: reportName }, REDIRECT_CAPTURE);

  if (!plausibleGoal) return;
  const win = pageWindow();
  if (!win || typeof win.plausible !== 'function') return;
  try {
    const keys = Object.keys(extra);
    if (keys.length) win.plausible(plausibleGoal, { props: { ...extra } });
    else win.plausible(plausibleGoal);
  } catch {
    // Analytics must not block the download.
  }
}

/**
 * Fire once per browser session. Uses sessionStorage so it re-fires
 * if the user opens a new tab or comes back after the session expires.
 */
export function trackOnce(event, properties = {}) {
  if (typeof window === 'undefined') return;
  const key = `__ph_once_${event}`;
  if (sessionStorage.getItem(key)) return;
  track(event, properties);
  sessionStorage.setItem(key, '1');
}

/**
 * Extract UTM parameters + referrer from the current URL / document.
 * Useful for the session_started event.
 */
export function getEntryContext() {
  if (typeof window === 'undefined') return {};
  const params = new URLSearchParams(window.location.search);
  return {
    entry_page: window.location.pathname,
    referrer: document.referrer || '(direct)',
    utm_source: params.get('utm_source') || '',
    utm_medium: params.get('utm_medium') || '',
    utm_campaign: params.get('utm_campaign') || '',
    utm_term: params.get('utm_term') || '',
    utm_content: params.get('utm_content') || '',
  };
}

export function currentPagePath() {
  const win = pageWindow();
  if (!win?.location) return '';
  return win.location.pathname || '';
}

function posthogReady() {
  const posthog = pageWindow()?.posthog;
  return posthog?.__loaded === true && typeof posthog.capture === 'function';
}

/**
 * Deliver a capture before navigation.
 * Uses sendBeacon + send_instantly when the snippet has finished loading.
 * If the library is still the stub, wait briefly for __loaded, then continue.
 * Always resolves. Never waits longer than timeoutMs. Never throws.
 */
export function trackBeforeRedirect(event, properties = {}, options = {}) {
  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_REDIRECT_TIMEOUT_MS;
  const now = options.now || (() => Date.now());
  const schedule = options.schedule || ((fn, ms) => setTimeout(fn, ms));
  const cancel = options.cancel || ((id) => clearTimeout(id));
  const started = now();

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };

    const send = () => {
      let result;
      try {
        result = track(event, properties, REDIRECT_CAPTURE);
      } catch {
        result = undefined;
      }
      if (result && typeof result.then === 'function') {
        const remaining = Math.max(0, timeoutMs - (now() - started));
        const timer = schedule(() => finish(), remaining);
        result.then(
          () => {
            cancel(timer);
            finish();
          },
          () => {
            cancel(timer);
            finish();
          },
        );
        return;
      }
      finish();
    };

    const attempt = () => {
      if (settled) return;
      if (posthogReady() || now() - started >= timeoutMs) {
        send();
        return;
      }
      schedule(attempt, 25);
    };

    attempt();
  });
}

export function checkoutStartedProperties({
  product,
  price,
  ccn,
  ccns,
  homeCount,
  placement,
  pagePath,
} = {}) {
  const properties = {
    product: product || '',
    page_path: pagePath ?? currentPagePath(),
    placement: placement || '',
  };
  if (typeof price === 'number' && Number.isFinite(price)) properties.price = price;
  const facilityId = ccn == null ? '' : String(ccn).trim();
  if (facilityId) {
    properties.facility_id = facilityId;
    properties.ccn = facilityId;
  }
  if (Array.isArray(ccns) && ccns.length) {
    properties.ccns = ccns.map((id) => String(id).trim()).filter(Boolean).join(',');
    properties.home_count = ccns.length;
  } else if (typeof homeCount === 'number' && Number.isFinite(homeCount)) {
    properties.home_count = homeCount;
  }
  return properties;
}

/**
 * checkout_started, flushed before the Stripe redirect.
 * Also fires funnel step 7 (InitiateCheckout) to PostHog + Meta Pixel
 * through the same before-redirect flush, so the funnel count and the
 * legacy event can be cross-checked.
 */
export function trackCheckoutStarted(details) {
  const legacy = trackBeforeRedirect('checkout_started', checkoutStartedProperties(details));
  const funnel = trackFunnel('InitiateCheckout', details, { beforeRedirect: true });
  return Promise.all([legacy, funnel]).then(() => undefined);
}

export function purchaseDedupeKey(product, sessionId) {
  const id = String(sessionId || '').trim();
  if (!id) return '';
  return `${PURCHASE_DEDUPE_PREFIX}${product || ''}:${id}`;
}

/**
 * purchase_completed once per session_id (localStorage).
 * Visits with no session_id still emit has_session_id: false and are not deduped,
 * so scanners that omit the query param stay visible.
 *
 * Funnel step 8 (Purchase) fires only when the caller passes
 * verified: true — i.e. the server has confirmed the Stripe payment
 * (today: the /api/send-evidence success branch on /evidence-success).
 * Unverified calls (no-session landings, the pre-verification
 * subscription call on /success) keep the legacy PostHog event only,
 * so the funnel never counts a click or a landing as a sale.
 * @returns {boolean} true when the event was sent
 */
export function trackPurchaseCompleted({ product, sessionId, price, homeCount, ccns, verified = false } = {}) {
  const id = String(sessionId || '').trim();
  const properties = {
    product: product || '',
    session_id: id,
    has_session_id: Boolean(id),
  };
  if (typeof price === 'number' && Number.isFinite(price)) properties.price = price;
  if (typeof homeCount === 'number' && Number.isFinite(homeCount)) properties.home_count = homeCount;
  if (Array.isArray(ccns) && ccns.length) properties.ccns = ccns.map((item) => String(item).trim()).filter(Boolean).join(',');
  else if (typeof ccns === 'string' && ccns.trim()) properties.ccns = ccns.trim();
  const key = purchaseDedupeKey(product, id);
  const store = pageStorage();
  if (key && store) {
    try {
      if (store.getItem(key)) return false;
      store.setItem(key, '1');
    } catch {
      // Storage blocked — still send. A later hit may duplicate.
    }
  }
  track('purchase_completed', properties, REDIRECT_CAPTURE);
  if (verified) {
    trackFunnel('Purchase', { product, price, homeCount, ccns }, { posthogOptions: REDIRECT_CAPTURE });
  }
  return true;
}

/**
 * Classify an outbound affiliate URL.
 * Vive counts only with aff=745. Medicare.gov is never an affiliate.
 * Target and CareX hostnames are recognized for links that are not on main yet.
 * @returns {null | { partner: string, product_name: string, destination_url: string, page_path: string }}
 */
export function affiliateClickProperties(href, { productName = '', pagePath = '' } = {}) {
  let url;
  try {
    url = new URL(href, 'https://www.oversightreports.com');
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  let partner = '';
  if (host === 'vivehealth.com' && url.searchParams.get('aff') === '745') partner = 'vive';
  else if (host === 'target.com' || host === 'goto.target.com') partner = 'target';
  else if (host === 'carex.com') partner = 'carex';
  else return null;

  const explicitName = String(productName || '').replace(/\s+/g, ' ').trim();
  let product_name = explicitName;
  if (!product_name && partner === 'vive') {
    const parts = url.pathname.split('/').filter(Boolean);
    product_name = parts[parts.length - 1] || '';
  }
  return {
    partner,
    product_name,
    destination_url: url.toString(),
    page_path: pagePath,
  };
}

/**
 * Document click handler. Tracks affiliate anchors only.
 * @param {Event} event
 * @param {{ pagePath?: string, trackFn?: typeof track }} [options]
 */
export function onAffiliateLinkClick(event, options = {}) {
  if (!event || event.defaultPrevented) return;
  if (typeof event.button === 'number' && event.button !== 0) return;
  const anchor = event.target?.closest?.('a[href]');
  if (!anchor) return;
  const productName = anchor.getAttribute?.('data-product-name') || '';
  const pagePath = options.pagePath ?? currentPagePath();
  const properties = affiliateClickProperties(anchor.href, { productName, pagePath });
  if (!properties) return;
  const trackFn = options.trackFn || track;
  trackFn('affiliate_click', properties, REDIRECT_CAPTURE);
}

export function installAffiliateClickTracking() {
  const win = pageWindow();
  if (!win || typeof document === 'undefined') return;
  if (win.__orAffiliateClickTracking) return;
  win.__orAffiliateClickTracking = true;
  document.addEventListener('click', (event) => {
    onAffiliateLinkClick(event);
  });
}
