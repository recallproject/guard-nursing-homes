/**
 * Cookie consent state.
 *
 * The choice lives in localStorage under CONSENT_KEY. index.html defines
 * window.oversightLoadTrackers(), which loads PostHog and the Meta Pixel;
 * it runs on page load only when the stored choice is 'accepted', and the
 * consent banner calls it the moment a visitor accepts. Declining (or
 * never choosing) means the trackers never load. Plausible is cookieless
 * and is not gated by this choice.
 */
export const CONSENT_KEY = 'oversight_cookie_consent';
export const COOKIE_SETTINGS_EVENT = 'oversight:open-cookie-settings';

export function getCookieConsent() {
  try {
    return window.localStorage.getItem(CONSENT_KEY);
  } catch {
    return null;
  }
}

export function setCookieConsent(value) {
  try {
    window.localStorage.setItem(CONSENT_KEY, value);
  } catch {
    // Storage unavailable (private mode, blocked): the choice applies to
    // this page view only.
  }
  try {
    if (value === 'accepted') {
      if (typeof window.oversightLoadTrackers === 'function') {
        window.oversightLoadTrackers();
      }
      // Re-accepting after a decline in the same tab: the loader has
      // already run, so turn capture back on in place.
      window.posthog?.opt_in_capturing?.();
      window.fbq?.('consent', 'grant');
    } else if (value === 'declined') {
      // Declining after an earlier accept stops capture in this tab too,
      // not just on the next page load.
      window.posthog?.opt_out_capturing?.();
      window.fbq?.('consent', 'revoke');
    }
  } catch {
    // Tracker loading must never break the page.
  }
}

/** Footer "Cookie settings" link: ask the banner to reopen. */
export function openCookieSettings() {
  window.dispatchEvent(new Event(COOKIE_SETTINGS_EVENT));
}
