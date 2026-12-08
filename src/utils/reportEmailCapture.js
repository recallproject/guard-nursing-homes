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
 * Email the visitor the free Family Report they just downloaded, as the
 * download form promises ("Email me my report"). The browser posts the
 * PDF it generated to /api/send-free-report, which validates it and
 * relays it via Resend. Fire-and-forget: never throws, never blocks
 * the download.
 */
export async function sendFreeReportCopy(email, { ccn = '', facilityName = '', pdfBase64 = '' } = {}, { fetchImpl = fetch } = {}) {
  const to = String(email || '').trim();
  if (!to || !pdfBase64) return { ok: false, mode: 'skipped' };
  try {
    const response = await fetchImpl('/api/send-free-report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email: to, ccn, facilityName, pdfBase64 }),
    });
    return { ok: Boolean(response?.ok), mode: 'resend' };
  } catch {
    return { ok: false, mode: 'error' };
  }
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
