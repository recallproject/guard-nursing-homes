import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFacilityForFreeReport, renderFamilyReportBase64 } from './freeReportFacility.js';

test('builds Springcreek Family Report from the bundled CMS files', async () => {
  const loaded = await loadFacilityForFreeReport('235504');
  assert.equal(loaded.ok, true);
  assert.match(loaded.name, /Springcreek/);
  assert.equal(loaded.facility.ccn, '235504');

  const pdfBase64 = renderFamilyReportBase64(loaded.facility, {
    dataAsOf: loaded.dataAsOf,
    reportDate: new Date('2026-09-15T12:00:00Z'),
  });
  const bytes = Buffer.from(pdfBase64, 'base64');
  const text = bytes.toString('latin1');
  assert.equal(bytes.subarray(0, 5).toString('latin1'), '%PDF-');
  assert.match(text, /Springcreek/);
  assert.match(text, /Family Report/);
  assert.ok(bytes.length < 400 * 1024, `expected the report under 400KB, got ${bytes.length}`);
});

test('rejects a CCN that is not in the search index', async () => {
  const loaded = await loadFacilityForFreeReport('000000');
  assert.equal(loaded.ok, false);
  assert.equal(loaded.status, 404);
});
