/**
 * Free Family Report delivery email (Resend).
 *
 * The browser sends only an email address and a facility CCN. The
 * handler looks the facility up, builds the PDF, and passes that name
 * and file here. Nothing in the request body is interpolated into the
 * message until it has been reduced to plain text and HTML-escaped.
 *
 * Returns { skipped: true } when RESEND_API_KEY is unset. The route
 * turns that into 503 so the client does not treat it as a sent email.
 */

const FROM = 'The Oversight Report <contact@oversightreports.com>';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));
}

/** One line of plain text, safe to place in a subject or text body. */
export function plainName(value) {
  const flattened = Array.from(String(value || ''), (char) => {
    const code = char.charCodeAt(0);
    return code <= 31 || code === 127 ? ' ' : char;
  }).join('');
  const cleaned = flattened.replace(/\s+/g, ' ').trim().slice(0, 120);
  return cleaned || 'this nursing home';
}

export function validateFreeReportRequest(body) {
  const email = String(body?.email || '').trim();
  if (!EMAIL_RE.test(email) || email.length > 254 || /[<>]/.test(email)) {
    return { ok: false, error: 'Invalid email address' };
  }

  const ccn = String(body?.ccn || '').trim();
  if (!/^\d{6}$/.test(ccn)) return { ok: false, error: 'Invalid CCN' };

  return { ok: true, value: { email, ccn } };
}

export async function sendFreeReportEmail({ email, ccn, facilityName, pdfBase64 }, fetchImpl = fetch) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { skipped: true };

  const name = plainName(facilityName);
  const safeName = escapeHtml(name);
  const pageUrl = `https://www.oversightreports.com/facility/${ccn}`;
  const safeUrl = escapeHtml(pageUrl);
  const subject = `Your Family Report — ${name}`;
  const text = [
    'Thanks for using The Oversight Report.',
    '',
    `Your free Family Report for ${name} is attached to this email.`,
    '',
    'The full record for this home, including staffing, ownership, and every citation, lives here:',
    pageUrl,
    '',
    'If anything looks wrong, just reply to this email and we will sort it out.',
    '',
    'Rob Benard, NP',
    'The Oversight Report',
  ].join('\n');
  const html = [
    '<p>Thanks for using The Oversight Report.</p>',
    `<p>Your free Family Report for <strong>${safeName}</strong> is attached to this email.</p>`,
    `<p>The full record for this home, including staffing, ownership, and every citation, lives here:<br><a href="${safeUrl}">${safeUrl}</a></p>`,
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
