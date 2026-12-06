/**
 * Email capture for the free Family Report download.
 *
 * Posts to a dedicated Formspree form when VITE_FORMSPREE_LIST_ID is set,
 * using the same endpoint pattern as formspreeEndpoint (care-at-home).
 *
 * Capture is fire-and-forget by design: when the env var is unset or the post
 * fails, callers must still hand the family their free report. This helper
 * never throws.
 */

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
    return { ok: Boolean(response?.ok), mode: 'formspree' };
  } catch {
    return { ok: false, mode: 'error' };
  }
}
