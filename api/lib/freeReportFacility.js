/**
 * Resolve a CCN to the facility record shipped with the site, then
 * build the free Family Report on the server. The client never uploads
 * the PDF or the name that goes into the email.
 *
 * vercel.json includeFiles must bundle public/data/search-index.json
 * and public/data/states/*.json into this function, the same way
 * api/ask-oversight.js already does. Those files are read at runtime.
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { generatePDF } from '../../src/utils/generatePDF.js';

const MAX_PDF_BYTES = 700 * 1024;

let indexByCcn = null;

export function clearFreeReportFacilityCache() {
  indexByCcn = null;
}

async function loadIndex(readFileImpl, cwd) {
  if (indexByCcn) return indexByCcn;
  const file = path.join(cwd, 'public', 'data', 'search-index.json');
  const raw = JSON.parse(await readFileImpl(file, 'utf8'));
  const map = new Map();
  for (const row of raw.facilities || []) {
    const ccn = String(row?.ccn || '');
    const state = String(row?.state || '').toUpperCase();
    if (/^\d{6}$/.test(ccn) && /^[A-Z]{2}$/.test(state)) {
      map.set(ccn, { state });
    }
  }
  indexByCcn = map;
  return map;
}

export async function loadFacilityForFreeReport(ccn, {
  readFileImpl = readFile,
  cwd = process.cwd(),
} = {}) {
  const index = await loadIndex(readFileImpl, cwd);
  const row = index.get(String(ccn || ''));
  if (!row) return { ok: false, status: 404, error: 'Unknown facility' };

  const file = path.join(cwd, 'public', 'data', 'states', `${row.state}.json`);
  let data;
  try {
    data = JSON.parse(await readFileImpl(file, 'utf8'));
  } catch {
    return { ok: false, status: 500, error: 'Facility data unavailable' };
  }
  const facilities = Array.isArray(data) ? data : data.facilities || [];
  const facility = facilities.find((item) => String(item?.ccn) === String(ccn));
  const name = String(facility?.name || '').trim();
  if (!facility || !name) return { ok: false, status: 404, error: 'Unknown facility' };

  return {
    ok: true,
    facility,
    name,
    dataAsOf: data?._metadata?.data_as_of || null,
  };
}

export function renderFamilyReportBase64(facility, { dataAsOf, reportDate } = {}) {
  const doc = generatePDF(facility, { returnDoc: true, dataAsOf, reportDate });
  const pdfBase64 = String(doc.output('datauristring')).split(',')[1] || '';
  const bytes = Buffer.from(pdfBase64, 'base64');
  if (bytes.length === 0 || bytes.subarray(0, 5).toString('latin1') !== '%PDF-') {
    throw new Error('Generated Family Report was empty');
  }
  if (bytes.length > MAX_PDF_BYTES) {
    throw new Error('Generated Family Report was oversized');
  }
  return pdfBase64;
}
