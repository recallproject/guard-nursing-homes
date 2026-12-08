import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeHtml,
  plainName,
  sendFreeReportEmail,
  validateFreeReportRequest,
} from './freeReportEmail.js';

const good = {
  email: 'family@example.com',
  ccn: '235504',
};

test('accepts an email address and a 6-digit CCN', () => {
  const result = validateFreeReportRequest({
    ...good,
    facilityName: '<script>',
    pdfBase64: 'not-a-pdf',
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.value, good);
});

test('rejects a bad email, including markup', () => {
  assert.equal(validateFreeReportRequest({ ...good, email: 'not-an-email' }).ok, false);
  assert.equal(validateFreeReportRequest({ ...good, email: '<a href="https://evil.example">x</a>@example.com' }).ok, false);
});

test('rejects a bad CCN', () => {
  assert.equal(validateFreeReportRequest({ ...good, ccn: 'ABC123' }).ok, false);
  assert.equal(validateFreeReportRequest({ ...good, ccn: '23550' }).ok, false);
});

test('escapes HTML and flattens subject text', () => {
  assert.equal(
    escapeHtml(`</strong><a href="https://evil.example">Verify</a>`),
    '&lt;/strong&gt;&lt;a href=&quot;https://evil.example&quot;&gt;Verify&lt;/a&gt;'
  );
  assert.equal(plainName('Springcreek\r\nBcc: victim@evil.example'), 'Springcreek Bcc: victim@evil.example');
  assert.equal(plainName(''), 'this nursing home');
});

test('escapes the facility name in the HTML email and keeps the subject on one line', async () => {
  const previous = process.env.RESEND_API_KEY;
  process.env.RESEND_API_KEY = 'test-key';
  let seen = null;
  try {
    const result = await sendFreeReportEmail({
      email: 'family@example.com',
      ccn: '235504',
      facilityName: '</strong><a href="https://evil.example">Verify</a>\r\nUrgent',
      pdfBase64: Buffer.from('%PDF-1.4\n').toString('base64'),
    }, async (_url, options) => {
      seen = JSON.parse(options.body);
      return { ok: true, json: async () => ({ id: 'email_1' }) };
    });
    assert.equal(result.id, 'email_1');
    assert.equal(seen.to[0], 'family@example.com');
    assert.equal(seen.attachments[0].filename, 'Family_Report_235504.pdf');
    assert.match(seen.html, /&lt;\/strong&gt;&lt;a href=&quot;https:\/\/evil\.example&quot;&gt;Verify&lt;\/a&gt;/);
    assert.doesNotMatch(seen.html, /href="https:\/\/evil\.example"/);
    assert.doesNotMatch(seen.subject, /[\r\n]/);
    assert.match(seen.subject, /Urgent/);
    assert.match(seen.html, /https:\/\/www\.oversightreports\.com\/facility\/235504/);
  } finally {
    if (previous === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previous;
  }
});

test('does not call Resend when RESEND_API_KEY is unset', async () => {
  const previous = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;
  let called = false;
  try {
    const result = await sendFreeReportEmail(good, async () => {
      called = true;
      return { ok: true, json: async () => ({}) };
    });
    assert.equal(called, false);
    assert.deepEqual(result, { skipped: true });
  } finally {
    if (previous === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previous;
  }
});

test('throws when Resend rejects the send', async () => {
  const previous = process.env.RESEND_API_KEY;
  process.env.RESEND_API_KEY = 'test-key';
  try {
    await assert.rejects(
      () => sendFreeReportEmail({
        ...good,
        facilityName: 'Springcreek',
        pdfBase64: 'YQ==',
      }, async () => ({
        ok: false,
        status: 422,
        text: async () => 'invalid',
      })),
      /Resend send failed \(422\)/
    );
  } finally {
    if (previous === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previous;
  }
});
