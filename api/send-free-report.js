/**
 * POST /api/send-free-report
 *
 * The free Family Report is a browser download. This route does not
 * send mail. It stays so an old client that still posts here gets a
 * clear refusal instead of a missing function.
 */
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  return res.status(410).json({
    error: 'Free report email has been removed. Download the report in your browser.',
  });
}
