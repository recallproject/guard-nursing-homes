import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateFreeReportRequest } from './freeReportEmail.js';

function fakePdfBase64(extra = '') {
  const bytes = Buffer.from(`%PDF-1.4\n% DLC-PROVENANCE: dlc-prov-2026q2-9c4f5b3a ${extra}`, 'latin1');
  return bytes.toString('base64');
}

const good = {
  email: 'family@example.com',
  ccn: '235504',
  facilityName: 'Springcreek Rehabilitation and Nursing Center',
  pdfBase64: fakePdfBase64(),
};

test('accepts a genuine Family Report payload', () => {
  const result = validateFreeReportRequest(good);
  assert.equal(result.ok, true);
  assert.equal(result.value.email, 'family@example.com');
  assert.equal(result.value.ccn, '235504');
});

test('rejects a bad email', () => {
  assert.equal(validateFreeReportRequest({ ...good, email: 'not-an-email' }).ok, false);
});

test('rejects a bad CCN', () => {
  assert.equal(validateFreeReportRequest({ ...good, ccn: 'ABC123' }).ok, false);
  assert.equal(validateFreeReportRequest({ ...good, ccn: '23550' }).ok, false);
});

test('rejects a payload that is not a PDF', () => {
  const notPdf = Buffer.from('hello world dlc-prov-2026q2-9c4f5b3a').toString('base64');
  assert.equal(validateFreeReportRequest({ ...good, pdfBase64: notPdf }).ok, false);
});

test('rejects a PDF without the Oversight provenance marker', () => {
  const foreign = Buffer.from('%PDF-1.4\nsome other document').toString('base64');
  assert.equal(validateFreeReportRequest({ ...good, pdfBase64: foreign }).ok, false);
});

test('rejects an oversized PDF', () => {
  const big = Buffer.alloc(401 * 1024, 0x41);
  big.write('%PDF-', 0, 'latin1');
  big.write('dlc-prov-2026q2-9c4f5b3a', 100, 'latin1');
  assert.equal(validateFreeReportRequest({ ...good, pdfBase64: big.toString('base64') }).ok, false);
});
