/**
 * Free Family Report delivery email (Resend).
 *
 * The free download form promises "Email me my report" — this is the
 * send that makes that true. The browser generates the same PDF it
 * downloads and posts it here; this module validates that the payload
 * really is one of our Family Reports (PDF magic + the provenance
 * marker generatePDF stamps on every page) before relaying it as an
 * attachment, so the endpoint cannot be used to mail arbitrary files.
 *
 * No-ops when RESEND_API_KEY is not configured.
 */

const FROM = 'The Oversight Report <contact@oversightreports.com>';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_PDF_BYTES = 400 * 1024;
const PROVENANCE_MARKER = 'dlc-prov-2026q2-9c4f5b3a';

export function validateFreeReportRequest(body) {
  const email = String(body?.email || '').trim();
  if (!EMAIL_RE.test(email)) return { ok: false, error: 'Invalid email address' };

  const ccn = String(body?.ccn || '').trim();
  if (!/^\d{6}$/.test(ccn)) return { ok: false, error: 'Invalid CCN' };

  const facilityName = String(body?.facilityName || '').trim().slice(0, 120);
  if (!facilityName) return { ok: false, error: 'Missing facility name' };

  const pdfBase64 = String(body?.pdfBase64 || '');
  if (!pdfBase64 || pdfBase64.length > Math.ceil(MAX_PDF_BYTES * 1.4)) {
    return { ok: false, error: 'Missing or oversized PDF' };
  }
  let pdf;
  try {
    pdf = Buffer.from(pdfBase64, 'base64');
  } catch {
    return { ok: false, error: 'Unreadable PDF payload' };
  }
  if (pdf.length === 0 || pdf.length > MAX_PDF_BYTES) {
    return { ok: false, error: 'Missing or oversized PDF' };
  }
  if (pdf.subarray(0, 5).toString('latin1') !== '%PDF-') {
    return { ok: false, error: 'Payload is not a PDF' };
  }
  if (!pdf.toString('latin1').includes(PROVENANCE_MARKER)) {
    return { ok: false, error: 'Payload is not an Oversight Family Report' };
  }
  return { ok: true, value: { email, ccn, facilityName, pdfBase64 } };
}

export async function sendFreeReportEmail({ email, ccn, facilityName, pdfBase64 }, fetchImpl = fetch) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { skipped: true };

  const pageUrl = `https://oversightreports.com/facility/${ccn}`;
  const subject = `Your Family Report — ${facilityName}`;
  const text = [
    'Thanks for using The Oversight Report.',
    '',
    `Your free Family Report for ${facilityName} is attached to this email.`,
    '',
    `The full record for this home, including staffing, ownership, and every citation, lives here:`,
    pageUrl,
    '',
    'If anything looks wrong, just reply to this email and we will sort it out.',
    '',
    'Rob Benard, NP',
    'The Oversight Report',
  ].join('\n');
  const html = [
    '<p>Thanks for using The Oversight Report.</p>',
    `<p>Your free Family Report for <strong>${facilityName}</strong> is attached to this email.</p>`,
    `<p>The full record for this home, including staffing, ownership, and every citation, lives here:<br><a href="${pageUrl}">${pageUrl}</a></p>`,
    '<p>If anything looks wrong, just reply to this email and we will sort it out.</p>',
    '<p>Rob Benard, NP<br>The Oversight Report</p>',
  ].join('\n');

  const resp = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: FROM,
      to: [email],
      reply_to: 'contact@oversightreports.com',
      subject,
      text,
      html,
      attachments: [
        {
          filename: `Family_Report_${ccn}.pdf`,
          content: pdfBase64,
        },
      ],
    }),
  });
  if (!resp.ok) {
    const body = await resp.text().catch(() => '');
    throw new Error(`Resend send failed (${resp.status}): ${body.slice(0, 200)}`);
  }
  return resp.json();
}
