import { validateFreeReportRequest, sendFreeReportEmail } from './lib/freeReportEmail.js';

/**
 * POST /api/send-free-report
 *
 * Emails the visitor the free Family Report they just downloaded, as
 * the download form promises ("Email me my report"). The browser posts
 * the PDF it generated; validation in lib/freeReportEmail.js makes
 * sure only genuine Oversight Family Reports are relayed.
 */
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const validated = validateFreeReportRequest(req.body || {});
  if (!validated.ok) {
    return res.status(400).json({ error: validated.error });
  }

  try {
    const result = await sendFreeReportEmail(validated.value);
    return res.status(200).json({ ok: true, skipped: Boolean(result?.skipped) });
  } catch (err) {
    console.error('Free report email failed:', err?.message || err);
    return res.status(502).json({ error: 'Email delivery failed' });
  }
}
