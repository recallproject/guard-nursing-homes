/**
 * List signup for the free Family Report and for paid checkout.
 *
 * Posts to a Formspree form when VITE_FORMSPREE_LIST_ID is set. That post
 * does not send mail from contact@oversightreports.com. When the id is
 * missing or the post fails, this helper returns a result and never throws.
 * Callers still hand the family the free report.
 *
 * The free-report label must not promise an emailed copy of the PDF.
 *
 * Funnel step 6 (EmailCapture) fires here — the one choke point every
 * capture form (free download + pre-checkout, facility page + compare)
 * goes through — and only when Formspree accepted the post. The event
 * carries context (source, product, placement, ccn), never the address.
 */
import { trackFunnel } from './analytics.js';

export const FREE_REPORT_SIGNUP_LABEL = 'Your email signs you up for Oversight updates and unlocks this free report. The PDF downloads to this device.';
export const FREE_REPORT_SIGNUP_BUTTON = 'Download';
export const FREE_REPORT_SIGNUP_MISSED = "We couldn't save your email for updates. Your report is downloading to this device.";

export function reportListEndpoint(env = import.meta.env) {
  const id = String(env?.VITE_FORMSPREE_LIST_ID || '').trim();
  if (!/^[a-z0-9]+$/i.test(id)) return '';
  return `https://formspree.io/f/${id}`;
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
