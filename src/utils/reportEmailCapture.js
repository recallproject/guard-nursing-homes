/**
 * Email capture for the free Family Report download.
 *
 * Posts to a dedicated Formspree form when VITE_FORMSPREE_LIST_ID is set,
 * using the same endpoint pattern as formspreeEndpoint (care-at-home).
 *
 * Capture is fire-and-forget by design: when the env var is unset or the post
 * fails, callers must still hand the family their free report. This helper
 * never throws.
 *
 * Funnel step 6 (EmailCapture) fires here — the one choke point every
 * capture form (free download + pre-checkout, facility page + compare)
 * goes through — and only when Formspree accepted the post. The event
 * carries context (source, product, placement, ccn), never the address.
 */
import { trackFunnel } from './analytics.js';

export function reportListEndpoint(env = import.meta.env) {
  const id = String(env?.VITE_FORMSPREE_LIST_ID || '').trim();
  if (!/^[a-z0-9]+$/i.test(id)) return '';
  return `https://formspree.io/f/${id}`;
}

/**
 * Ask the server to email the free Family Report for this CCN.
 * The server looks up the facility and builds the PDF. This helper
 * never throws, so a failed email cannot block the browser download.
 */
export async function sendFreeReportCopy(email, { ccn = '' } = {}, { fetchImpl = fetch } = {}) {
  const to = String(email || '').trim();
  const id = String(ccn || '').trim();
  if (!to || !/^\d{6}$/.test(id)) return { ok: false, mode: 'skipped', status: 0 };
  try {
    const response = await fetchImpl('/api/send-free-report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email: to, ccn: id }),
    });
    let payload = {};
    try {
      payload = typeof response?.json === 'function' ? await response.json() : {};
    } catch {
      payload = {};
    }
    const ok = Boolean(response?.ok) && payload?.ok !== false && !payload?.skipped;
    return {
      ok,
      mode: 'resend',
      status: response?.status || 0,
      error: typeof payload?.error === 'string' ? payload.error : '',
    };
  } catch {
    return { ok: false, mode: 'error', status: 0 };
  }
}

/** Short status line for the download form. The address is the visitor's own. */
export function freeReportDeliveryNotice(result, email) {
  const address = String(email || '').trim();
  if (result?.ok) {
    return address
      ? `We've emailed a copy to ${address}. It is also downloading now.`
      : "We've emailed a copy. It is also downloading now.";
  }
  if (result?.status === 429) {
    return "We couldn't email another copy right now. Your report is downloading to this device.";
  }
  if (result?.status === 503) {
    return 'Email delivery is temporarily unavailable. Your report is downloading now.';
  }
  return "We couldn't email your copy, but your download has started.";
}

export async function captureReportEmail(email, context = {}, { endpoint, fetchImpl = fetch } = {}) {
  const target = endpoint !== undefined ? endpoint : reportListEndpoint();
  if (!target) return { ok: false, mode: 'unconfigured' };
  try {
    const response = await fetchImpl(target, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        _subject: context.subject || 'Family Report download — email signup',
        _replyto: String(email || '').trim(),
        email: String(email || '').trim(),
        source: context.source || 'family-report-download',
        product: context.product || '',
        ccn: context.ccn || '',
        facility: context.facility || '',
        state: context.state || '',
        placement: context.placement || '',
      }),
    });
    const ok = Boolean(response?.ok);
    if (ok) {
      trackFunnel('EmailCapture', {
        source: context.source || 'family-report-download',
        product: context.product || '',
        placement: context.placement || '',
        ccn: context.ccn || '',
      });
    }
    return { ok, mode: 'formspree' };
  } catch {
    return { ok: false, mode: 'error' };
  }
}
