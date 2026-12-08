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
 * Free-report email delivery is temporarily disabled. This helper does
 * not call /api/send-free-report and never throws, so a download can
 * still finish. Callers should tell the family that email delivery is
 * unavailable and that the file is downloading on this device.
 */
export async function sendFreeReportCopy() {
  return {
    ok: false,
    mode: 'disabled',
    status: 503,
    error: 'Email delivery is temporarily unavailable',
  };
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
