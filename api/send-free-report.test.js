import { test } from 'node:test';
import assert from 'node:assert/strict';
import handler from './send-free-report.js';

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

test('POST refuses to send a free report and does not report success', async () => {
  const res = mockRes();
  await handler({
    method: 'POST',
    body: {
      email: 'family@example.com',
      ccn: '235504',
      facilityName: '</strong><a href="https://evil.example">Verify</a>',
      pdfBase64: 'JVBERi0=',
    },
  }, res);
  assert.equal(res.statusCode, 410);
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.match(res.body.error, /removed/i);
  assert.equal(res.body.ok, undefined);
  assert.equal(res.body.skipped, undefined);
});

test('methods other than POST are rejected', async () => {
  const res = mockRes();
  await handler({ method: 'GET' }, res);
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers['Cache-Control'], 'no-store');
});
