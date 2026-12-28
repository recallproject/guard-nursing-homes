// Enrich hospice data with the CMS detail layer the main hospice build
// (scripts/build-hospice-data.js) drops: per-measure footnotes and
// reporting periods, denominators, percentile ranks, and the CAHPS
// middle/bottom-box values. The main build's raw CSV inputs are not kept
// in this repo, so this script pulls the same two CMS datasets from the
// Provider Data Catalog API and writes a sidecar per state:
//
//   public/data/hospice/details/{STATE}.json
//     { state, generated_at, cms_release_date, pulled_at,
//       providers: { [ccn]: { measures: { CODE: { score, footnote, range, name } },
//                             cahps:    { CODE: { score, star, footnote, range, name } } } } }
//   public/data/hospice/details-summary.json
//
// The sidecar is additive only: no existing hospice file is read for
// values or rewritten. Only CCNs the site already publishes (from
// public/data/hospice/states/*.json) are enriched, keyed to the state
// file they are published in. Re-runnable per CMS release, like the
// per-setting modes of scripts/build-postacute-data.js.
//
// Sources: Hospice - Provider Data (252m-zfp9) and Hospice care -
// Provider CAHPS Hospice Survey Data (gxki-hrr8), data.cms.gov Provider
// Data Catalog. Footnote definitions: CMS Hospice Data Dictionary
// (provider data) and the CAHPS Hospice Survey dictionary codes already
// documented in scripts/build-hospice-data.js.

import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const PUBLIC = join(ROOT, 'public');
const HOSPICE_DIR = join(PUBLIC, 'data', 'hospice');
const DETAILS_DIR = join(HOSPICE_DIR, 'details');

const UA = 'OversightReports/1.0 (https://www.oversightreports.com; CMS public data rebuild)';
const QUERY = 'https://data.cms.gov/provider-data/api/1/datastore/query';
const PAGE = 1500;

async function fetchAll(id, title) {
  const rows = [];
  let offset = 0;
  process.stdout.write(`Fetching ${title} (${id})…\n`);
  for (;;) {
    const url = `${QUERY}/${id}/0?limit=${PAGE}&offset=${offset}`;
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (!res.ok) throw new Error(`${title}: HTTP ${res.status} at offset ${offset}`);
    const json = await res.json();
    const batch = json.results || [];
    rows.push(...batch);
    if (batch.length < PAGE) break;
    offset += PAGE;
  }
  process.stdout.write(`  ${rows.length.toLocaleString()} rows\n`);
  return rows;
}

async function fetchReleaseDate(id) {
  try {
    const res = await fetch(
      `https://data.cms.gov/provider-data/api/1/metastore/schemas/dataset/items/${id}?show-reference-ids=false`,
      { headers: { 'User-Agent': UA, Accept: 'application/json' } }
    );
    if (!res.ok) return null;
    const json = await res.json();
    return json.released || null;
  } catch {
    return null;
  }
}

function clean(value) {
  if (value == null) return null;
  const text = String(value).trim();
  return text === '' || text === '-' ? null : text;
}

// CMS publishes a few hospice figures with thousands commas (the CHC/GIP
// and nurse-minutes denominators, per-beneficiary spending, weekend
// nursing minutes). Left as-is, Number("86,108") is NaN and the page
// printed "NaN" for those denominators (GrokBot verification, Dec 27,
// 2026). Strip the commas from numeric scores at parse time so every
// stored score is directly numeric-parseable.
function cleanScore(value) {
  const text = clean(value);
  if (text == null) return null;
  return /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(text) ? text.replace(/,/g, '') : text;
}

function padCcn(raw) {
  if (raw == null) return null;
  const text = String(raw).trim().toUpperCase();
  if (!text) return null;
  return /^\d+$/.test(text) ? text.padStart(6, '0') : text;
}

async function main() {
  // CCN → state from the site's published hospice data.
  const ccnState = new Map();
  const statesDir = join(HOSPICE_DIR, 'states');
  for (const file of readdirSync(statesDir).filter((f) => f.endsWith('.json'))) {
    const data = JSON.parse(readFileSync(join(statesDir, file), 'utf8'));
    for (const p of data.providers || []) {
      if (p.ccn) ccnState.set(p.ccn, file.replace('.json', ''));
    }
  }
  console.log(`${ccnState.size.toLocaleString()} published hospice CCNs`);

  const providerRows = await fetchAll('252m-zfp9', 'Hospice - Provider Data');
  const cahpsRows = await fetchAll('gxki-hrr8', 'Hospice care - Provider CAHPS Hospice Survey Data');
  const releaseDate = await fetchReleaseDate('252m-zfp9');
  const pulledAt = new Date().toISOString();

  const byState = new Map(); // state -> Map(ccn -> { measures, cahps })
  const ensure = (ccn) => {
    const state = ccnState.get(ccn);
    if (!state) return null;
    if (!byState.has(state)) byState.set(state, new Map());
    const stateMap = byState.get(state);
    if (!stateMap.has(ccn)) stateMap.set(ccn, { measures: {}, cahps: {} });
    return stateMap.get(ccn);
  };

  const providerFootnotes = new Set();
  for (const row of providerRows) {
    const ccn = padCcn(row.cms_certification_number_ccn);
    if (!ccn) continue;
    const entry = ensure(ccn);
    if (!entry) continue;
    const footnote = clean(row.footnote);
    if (footnote) providerFootnotes.add(footnote);
    entry.measures[row.measure_code] = {
      score: cleanScore(row.score),
      footnote,
      range: clean(row.measure_date_range),
      name: clean(row.measure_name),
    };
  }

  const cahpsFootnotes = new Set();
  for (const row of cahpsRows) {
    const ccn = padCcn(row.cms_certification_number_ccn);
    if (!ccn) continue;
    const entry = ensure(ccn);
    if (!entry) continue;
    const footnote = clean(row.footnote);
    if (footnote) cahpsFootnotes.add(footnote);
    entry.cahps[row.measure_code] = {
      score: cleanScore(row.score),
      star: clean(row.star_rating),
      footnote,
      range: clean(row.date),
      name: clean(row.measure_name),
    };
  }

  if (!existsSync(DETAILS_DIR)) mkdirSync(DETAILS_DIR, { recursive: true });
  let enriched = 0;
  const stateCounts = [];
  for (const [state, stateMap] of [...byState.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const providers = {};
    for (const [ccn, entry] of stateMap) {
      providers[ccn] = entry;
      enriched++;
    }
    writeFileSync(join(DETAILS_DIR, `${state}.json`), JSON.stringify({
      state,
      generated_at: pulledAt,
      cms_release_date: releaseDate,
      pulled_at: pulledAt,
      providers,
    }));
    stateCounts.push({ state, count: stateMap.size });
  }
  // Published CCNs with no rows in either current CMS file: they get no
  // sidecar entry, and the page renders no detail layer for them.
  const noCurrentRows = ccnState.size - enriched;

  writeFileSync(join(HOSPICE_DIR, 'details-summary.json'), JSON.stringify({
    generated_at: pulledAt,
    cms_release_date: releaseDate,
    pulled_at: pulledAt,
    providers_enriched: enriched,
    published_ccns_without_current_rows: noCurrentRows,
    states: stateCounts,
    provider_footnotes_present: [...providerFootnotes].sort(),
    cahps_footnotes_present: [...cahpsFootnotes].sort(),
  }, null, 2));

  console.log(`\n✓ Hospice enrichment complete`);
  console.log(`  ${enriched.toLocaleString()} providers across ${stateCounts.length} states`);
  console.log(`  ${noCurrentRows.toLocaleString()} published CCNs have no rows in the current CMS files`);
  console.log(`  CMS release date: ${releaseDate || 'unknown'}`);
  console.log(`  Provider-data footnotes present: ${[...providerFootnotes].sort().join(', ') || 'none'}`);
  console.log(`  CAHPS footnotes present: ${[...cahpsFootnotes].sort().join(', ') || 'none'}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
