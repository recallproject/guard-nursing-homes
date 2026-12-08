import { validateFreeReportRequest, sendFreeReportEmail } from './lib/freeReportEmail.js';
import { consumeFreeReportRateLimit } from './lib/freeReportRateLimit.js';
import { loadFacilityForFreeReport, renderFamilyReportBase64 } from './lib/freeReportFacility.js';

/**
 * POST /api/send-free-report
 *
 * Body: { email, ccn }. The facility name and the PDF are produced
 * here from the CMS files bundled with the deployment. A client-supplied
 * name or PDF is ignored.
 */

export function clientIp(req) {
  const forwarded = req?.headers?.['x-forwarded-for'] ?? req?.headers?.['X-Forwarded-For'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const ip = String(raw || req?.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  return ip.slice(0, 80) || 'unknown';
}

export function createSendFreeReportHandler({
  validate = validateFreeReportRequest,
  limit = consumeFreeReportRateLimit,
  loadFacility = loadFacilityForFreeReport,
  render = renderFamilyReportBase64,
  send = sendFreeReportEmail,
  env = process.env,
} = {}) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method not allowed' });
    }

    const contentLength = Number(req.headers?.['content-length'] || 0);
    if (contentLength > 8000) {
      return res.status(413).json({ error: 'Request too large' });
    }

    const validated = validate(req.body || {});
    if (!validated.ok) return res.status(400).json({ error: validated.error });

    if (!env.RESEND_API_KEY) {
      console.error('Free report email skipped: RESEND_API_KEY is not set');
      return res.status(503).json({ error: 'Email delivery is temporarily unavailable' });
    }

    // Resolve the facility before spending quota. Unknown CCNs and
    // unreadable state files must not count against the global cap.
    let loaded;
    try {
      loaded = await loadFacility(validated.value.ccn);
    } catch {
      console.error('Free report lookup failed');
      return res.status(500).json({ error: 'Facility data unavailable' });
    }
    if (!loaded?.ok) {
      return res.status(loaded?.status || 404).json({ error: loaded?.error || 'Unknown facility' });
    }

    const limited = await limit({
      ip: clientIp(req),
      email: validated.value.email,
      ccn: validated.value.ccn,
    });
    if (!limited.ok) {
      return res.status(limited.status || 429).json({
        error: limited.error || 'Too many report emails. Please try again later.',
      });
    }

    let pdfBase64;
    try {
      pdfBase64 = render(loaded.facility, { dataAsOf: loaded.dataAsOf });
    } catch {
      console.error('Free report PDF build failed');
      return res.status(500).json({ error: 'Could not build the report' });
    }

    try {
      const result = await send({
        email: validated.value.email,
        ccn: validated.value.ccn,
        facilityName: loaded.name,
        pdfBase64,
      });
      if (result?.skipped) {
        return res.status(503).json({ error: 'Email delivery is temporarily unavailable' });
      }
      return res.status(200).json({ ok: true });
    } catch (err) {
      console.error('Free report email failed:', String(err?.message || err).slice(0, 180));
      return res.status(502).json({ error: 'Email delivery failed' });
    }
  };
}

export default createSendFreeReportHandler();
