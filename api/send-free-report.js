/**
 * POST /api/send-free-report
 *
 * Temporarily disabled. This route used to accept a client-supplied PDF
 * and facility name and email them from contact@oversightreports.com
 * with no authentication or rate limit. It does not call Resend.
 */
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  return res.status(503).json({
    error: 'Email delivery is temporarily unavailable. Download the report in your browser instead.',
  });
}
