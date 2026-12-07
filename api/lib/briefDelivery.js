/**
 * Brief delivery email (Resend).
 *
 * Sends the buyer the same signed download URL the success page shows,
 * so closing the tab no longer loses a paid brief. Called from the
 * Stripe webhook on checkout.session.completed for one-time payments.
 *
 * Token generation mirrors api/send-evidence.js generateToken EXACTLY
 * (base64url(`${ccn}:${expiry}`) + '.' + hex HMAC-SHA256), because the
 * /evidence-download page verifies it. Keep the two in sync.
 *
 * No-ops when RESEND_API_KEY is not configured, so this is safe to
 * deploy before the Resend account/DNS are ready.
 */

import crypto from 'crypto';
import { assertPaidFacilityBriefSession, resolveFacilityCcn } from './resolveFacilityCcn.js';
import { assertCompareBriefPayment, resolveCompareCcns } from '../../src/utils/compareBriefOffer.js';

const FROM = 'The Oversight Report <contact@oversightreports.com>';

function generateToken(ccn) {
  const expiry = Date.now() + 72 * 60 * 60 * 1000; // 72 hours
  const payload = `${ccn}:${expiry}`;
  const signature = crypto
    .createHmac('sha256', process.env.EVIDENCE_SECRET)
    .update(payload)
    .digest('hex');
  const token = Buffer.from(payload).toString('base64url') + '.' + signature;
  return { token, expiry };
}

/**
 * Resolve a paid checkout session to its download URL, mirroring
 * api/send-evidence.js. `enrichLineItems` is an optional async function
 * (sessionId) => lineItems, used for the compare price check when the
 * STRIPE_COMPARE_BRIEF_*_PRICE_ID env vars are set, as send-evidence
 * does. Returns { product, downloadUrl } or null.
 */
export async function buildBriefDownload(session, enrichLineItems) {
  const siteUrl = process.env.SITE_URL || 'https://www.oversightreports.com';

  const payment = assertPaidFacilityBriefSession(session);
  if (!payment.ok) return null;

  const compareCcns = resolveCompareCcns(session);
  if (compareCcns.length >= 2) {
    let pricedSession = session;
    const priceCheckEnabled = Boolean(
      process.env.STRIPE_COMPARE_BRIEF_2_PRICE_ID || process.env.STRIPE_COMPARE_BRIEF_3_PRICE_ID
    );
    if (priceCheckEnabled && enrichLineItems) {
      const listed = await enrichLineItems(session.id);
      pricedSession = { ...session, line_items: listed };
    }
    const comparePayment = assertCompareBriefPayment(pricedSession, compareCcns, process.env);
    if (!comparePayment.ok) return null;

    const compareCcn = comparePayment.ccns.join(',');
    const { token } = generateToken(compareCcn);
    return {
      product: comparePayment.offer.product,
      downloadUrl: `${siteUrl}/evidence-download?token=${encodeURIComponent(token)}&ccn=${encodeURIComponent(compareCcn)}`,
    };
  }

  const resolved = resolveFacilityCcn(session);
  if (resolved.error) return null;
  const ccn = resolved.ccn;
  const { token } = generateToken(ccn);
  return {
    product: 'facility_brief',
    downloadUrl: `${siteUrl}/evidence-download?token=${token}&ccn=${ccn}`,
  };
}

export async function sendBriefEmail({ to, product, downloadUrl }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !to) return { skipped: true };

  const isCompare = product !== 'facility_brief';
  const briefName = isCompare ? 'Compare Brief' : 'Facility Brief';
  const subject = `Your ${briefName} from The Oversight Report`;
  const text = [
    'Thanks for using The Oversight Report.',
    '',
    `Your ${briefName} is ready to download:`,
    downloadUrl,
    '',
    'The link works for 72 hours. If it expires or anything looks wrong,',
    'just reply to this email and we will sort it out.',
    '',
    'Rob Benard, NP',
    'The Oversight Report',
  ].join('\n');
  const html = [
    '<p>Thanks for using The Oversight Report.</p>',
    `<p>Your ${briefName} is ready to download:</p>`,
    `<p><a href="${downloadUrl}">Download your brief</a></p>`,
    '<p>The link works for 72 hours. If it expires or anything looks wrong, just reply to this email and we will sort it out.</p>',
    '<p>Rob Benard, NP<br>The Oversight Report</p>',
  ].join('\n');

  const resp = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: FROM,
      to: [to],
      reply_to: 'contact@oversightreports.com',
      subject,
      text,
      html,
    }),
  });
  if (!resp.ok) {
    const body = await resp.text().catch(() => '');
    throw new Error(`Resend send failed (${resp.status}): ${body.slice(0, 200)}`);
  }
  return resp.json();
}

/**
 * Webhook entry point: email the buyer their download link for a paid
 * one-time brief purchase. Never throws; delivery failures are logged
 * so the webhook still acknowledges the event.
 */
export async function deliverBriefEmail(session, enrichLineItems) {
  try {
    if (!process.env.RESEND_API_KEY) return;
    if (!process.env.EVIDENCE_SECRET) return;
    const built = await buildBriefDownload(session, enrichLineItems);
    if (!built) return;
    const to = session.customer_details?.email || session.customer_email;
    if (!to) return;
    const result = await sendBriefEmail({ to, ...built });
    console.log('Brief delivery email sent:', session.id, result?.id || '');
  } catch (err) {
    console.error('Brief delivery email failed:', session?.id, err.message);
  }
}
