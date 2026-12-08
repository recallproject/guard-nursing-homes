import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSendFreeReportHandler } from './send-free-report.js';

function mockRes() {
  return {
    statusCode: null,
    body: null,
    headers: {},
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function handlerWith(overrides = {}) {
  return createSendFreeReportHandler({
    env: { RESEND_API_KEY: 'test-key' },
    limit: async () => ({ ok: true, store: 'memory' }),
    loadFacility: async () => ({
      ok: true,
      name: 'Springcreek Rehabilitation and Nursing Center',
      facility: { name: 'Springcreek Rehabilitation and Nursing Center', ccn: '235504' },
      dataAsOf: '2026-12-02',
    }),
    render: () => 'U0VSVkVSUEVG',
    send: async () => ({ id: 'email_1' }),
    ...overrides,
  });
}

const request = {
  method: 'POST',
  headers: { 'content-length': '80', 'x-forwarded-for': '203.0.113.9, 10.0.0.1' },
  body: {
    email: 'family@example.com',
    ccn: '235504',
    facilityName: '</strong><a href="https://evil.example">Verify</a>',
    pdfBase64: 'QVRUQUNLRVItUERG',
  },
};

test('sends the server-built PDF and ignores the client name and attachment', async () => {
  let sent = null;
  let limited = null;
  const handler = handlerWith({
    limit: async (input) => {
      limited = input;
      return { ok: true };
    },
    send: async (payload) => {
      sent = payload;
      return { id: 'email_1' };
    },
  });
  const res = mockRes();
  await handler(request, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.deepEqual(res.body, { ok: true });
  assert.equal(limited.ip, '203.0.113.9');
  assert.equal(sent.facilityName, 'Springcreek Rehabilitation and Nursing Center');
  assert.equal(sent.pdfBase64, 'U0VSVkVSUEVG');
  assert.equal(sent.email, 'family@example.com');
});

test('returns 503 when Resend is not configured and does not send', async () => {
  let sent = false;
  const handler = handlerWith({
    env: {},
    send: async () => {
      sent = true;
      return {};
    },
  });
  const res = mockRes();
  await handler(request, res);
  assert.equal(res.statusCode, 503);
  assert.equal(sent, false);
});

test('returns 429 when the rate limit blocks the send', async () => {
  let rendered = false;
  const handler = handlerWith({
    limit: async () => ({ ok: false, status: 429, error: 'Too many report emails. Please try again later.' }),
    render: () => {
      rendered = true;
      return 'abc';
    },
  });
  const res = mockRes();
  await handler(request, res);
  assert.equal(res.statusCode, 429);
  assert.equal(rendered, false);
});

test('returns 404 for an unknown facility without spending rate limit', async () => {
  let limited = false;
  let rendered = false;
  const handler = handlerWith({
    loadFacility: async () => ({ ok: false, status: 404, error: 'Unknown facility' }),
    limit: async () => {
      limited = true;
      return { ok: true };
    },
    render: () => {
      rendered = true;
      return 'abc';
    },
  });
  const res = mockRes();
  await handler(request, res);
  assert.equal(res.statusCode, 404);
  assert.equal(limited, false);
  assert.equal(rendered, false);
});

test('returns 400 for a bad CCN and 405 for GET and 413 for a huge body', async () => {
  const handler = handlerWith();
  const bad = mockRes();
  await handler({ ...request, body: { email: 'family@example.com', ccn: '12' } }, bad);
  assert.equal(bad.statusCode, 400);

  const get = mockRes();
  await handler({ method: 'GET', headers: {} }, get);
  assert.equal(get.statusCode, 405);

  const huge = mockRes();
  await handler({ ...request, headers: { 'content-length': '9000' } }, huge);
  assert.equal(huge.statusCode, 413);
});
