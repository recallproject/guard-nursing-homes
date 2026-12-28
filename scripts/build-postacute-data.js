// Build Home Health, IRF, and LTACH data for SPA search hubs + provider detail pages.
//
// Fetches current CMS Provider Data Catalog (Care Compare) records and writes
// compact JSON under public/data/{home-health,irf,ltach}/ plus a generated
// counts module used by the homepage tiles.
//
// Usage:
//   node scripts/build-postacute-data.js                — rebuild all settings
//   node scripts/build-postacute-data.js --ltach-only   — rebuild LTACH only
//
// The --ltach-only mode is the per-release LTACH rebuild (cadence adopted
// Dec 27, 2026: update on each CMS release, after QA). It fetches only the
// three LTCH datasets, rewrites only public/data/ltach/, refreshes the LTACH
// count in the counts module / build meta (other settings' counts are
// preserved), and records any providers that disappeared from the CMS file
// in public/data/ltach/removed.json so their pages can show a dated,
// neutral "not in current CMS file" notice (never a closure claim).
//
// Set CMS_RELEASE_DATE=YYYY-MM-DD to stamp the CMS release date into the
// LTACH summary (shown on profile pages separately from the pull date and
// from each measure's reporting period). Leave unset when unknown.
//
// Does NOT generate per-provider HTML. Detail pages are client-rendered SPA routes.
//
// Datasets (https://data.cms.gov/provider-data/):
//   Home Health agencies     6jpm-sxkc
//   Home Health HHCAHPS      ccn4-8vby   (patient-survey stars)
//   IRF general info         7t8x-u3ir
//   IRF provider quality     v9e4-nwhh
//   IRF national benchmarks  nasn-k89k
//   LTCH general info        azum-44iv
//   LTCH provider quality    fp6g-2gsn
//   LTCH national benchmarks 5zdx-ny2x

import { writeFileSync, readFileSync, readdirSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const PUBLIC = join(ROOT, 'public', 'data');
const CMS_QUERY = 'https://data.cms.gov/provider-data/api/1/datastore/query';
const PAGE_SIZE = 1500;
const UA = 'OversightReports/1.0 (https://www.oversightreports.com; CMS public data rebuild)';

const DATASETS = {
  homeHealth: { id: '6jpm-sxkc', title: 'Home Health Care Agencies' },
  hhCahps: { id: 'ccn4-8vby', title: 'Home Health Care - Patient Survey (HHCAHPS)' },
  hhDates: { id: 'c886-nwpj', title: 'Home Health Care - Measure Date Range' },
  hhCahpsDates: { id: 'fa88-6ff2', title: 'Home Health Care - Patient Survey (HHCAHPS) Measure Dates' },
  hhNational: { id: '97z8-de96', title: 'Home Health Care - National Data' },
  irfGeneral: { id: '7t8x-u3ir', title: 'Inpatient Rehabilitation Facility - General Information' },
  irfQuality: { id: 'v9e4-nwhh', title: 'Inpatient Rehabilitation Facility - Provider Data' },
  irfNational: { id: 'nasn-k89k', title: 'Inpatient Rehabilitation Facility - National Data' },
  ltchGeneral: { id: 'azum-44iv', title: 'Long-Term Care Hospital - General Information' },
  ltchQuality: { id: 'fp6g-2gsn', title: 'Long-Term Care Hospital - Provider Data' },
  ltchNational: { id: '5zdx-ny2x', title: 'Long-Term Care Hospital - National Data' },
};

function blankToNull(v) {
  if (v == null) return null;
  const s = String(v).trim();
  if (!s || s === '-' || s === '.' || /^not (available|applicable)$/i.test(s)) return null;
  return s;
}

function parseNum(v) {
  const s = blankToNull(v);
  if (s == null) return null;
  const n = Number(String(s).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function parseYes(v) {
  const s = blankToNull(v);
  if (s == null) return null;
  const u = s.toLowerCase();
  if (u === 'yes' || u === 'y' || u === 'true') return true;
  if (u === 'no' || u === 'n' || u === 'false') return false;
  return null;
}

function cleanAddr(v) {
  const s = blankToNull(v);
  if (!s) return '';
  return s;
}

// CMS release date for a dataset, from the Provider Data Catalog metastore
// (the date CMS published the current file). Shown on profile pages
// separately from the measure reporting periods.
async function fetchReleaseDate(id) {
  try {
    const res = await fetch(
      `https://data.cms.gov/provider-data/api/1/metastore/schemas/dataset/items/${id}?show-reference-ids=false`,
      { headers: { 'User-Agent': UA, Accept: 'application/json' } }
    );
    if (!res.ok) return null;
    const json = await res.json();
    return blankToNull(json.released);
  } catch {
    return null;
  }
}

function padCcn(raw) {
  const s = blankToNull(raw);
  if (!s) return null;
  return s.toUpperCase();
}

async function fetchJson(url, attempt = 1) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (!res.ok) {
    if (attempt < 5 && (res.status === 429 || res.status >= 500)) {
      const wait = attempt * 1500;
      console.warn(`  retry ${attempt} after HTTP ${res.status} (${wait}ms) ${url}`);
      await new Promise((r) => setTimeout(r, wait));
      return fetchJson(url, attempt + 1);
    }
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return res.json();
}

async function fetchAll(datasetId, label) {
  const rows = [];
  let offset = 0;
  let total = null;
  console.log(`Fetching ${label} (${datasetId})…`);
  while (true) {
    const url = `${CMS_QUERY}/${datasetId}/0?limit=${PAGE_SIZE}&offset=${offset}`;
    const body = await fetchJson(url);
    const batch = Array.isArray(body.results) ? body.results : [];
    if (total == null && typeof body.count === 'number') total = body.count;
    rows.push(...batch);
    process.stdout.write(`  ${rows.length.toLocaleString()}${total != null ? ` / ${total.toLocaleString()}` : ''}\r`);
    if (batch.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
    if (total != null && rows.length >= total) break;
  }
  console.log(`  ${rows.length.toLocaleString()} rows`);
  return rows;
}

function ensureDir(dir) {
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  mkdirSync(join(dir, 'states'), { recursive: true });
}

function writeSetting(outDir, { providers, source, extraSummary = {} }) {
  ensureDir(outDir);
  const byState = new Map();
  for (const p of providers) {
    const st = p.state || 'XX';
    if (!byState.has(st)) byState.set(st, []);
    byState.get(st).push(p);
  }

  const stateSummary = [];
  for (const [state, list] of byState.entries()) {
    list.sort((a, b) => a.name.localeCompare(b.name));
    writeFileSync(join(outDir, 'states', `${state}.json`), JSON.stringify({
      state,
      count: list.length,
      providers: list,
    }));
    stateSummary.push({ state, count: list.length });
  }
  stateSummary.sort((a, b) => a.state.localeCompare(b.state));

  const searchIndex = providers.map((p) => ({
    ccn: p.ccn,
    name: p.name,
    city: p.city,
    state: p.state,
    zip: p.zip,
    star: p.quality?.patient_care_star ?? p.survey?.summary_star ?? null,
  }));
  writeFileSync(join(outDir, 'index.json'), JSON.stringify(searchIndex));

  const summary = {
    generated_at: new Date().toISOString(),
    source,
    total_providers: providers.length,
    total_states: byState.size,
    by_state: stateSummary,
    ...extraSummary,
  };
  writeFileSync(join(outDir, 'national-summary.json'), JSON.stringify(summary, null, 2));

  return summary;
}

function nationalByCode(rows) {
  const out = {};
  for (const row of rows) {
    const code = blankToNull(row.measure_code);
    if (!code) continue;
    out[code] = parseNum(row.score) ?? blankToNull(row.score);
  }
  return out;
}

function pivotMeasures(rows, keep) {
  const byCcn = new Map();
  for (const row of rows) {
    const code = row.measure_code;
    if (!keep.has(code)) continue;
    const ccn = padCcn(row.cms_certification_number_ccn);
    if (!ccn) continue;
    if (!byCcn.has(ccn)) byCcn.set(ccn, {});
    const scoreNum = parseNum(row.score);
    byCcn.get(ccn)[code] = scoreNum != null ? scoreNum : blankToNull(row.score);
  }
  return byCcn;
}

// Home Health measure detail. The CMS agencies file is one wide row per
// agency: every process measure carries its own rate, numerator,
// denominator, and footnote (the footnote is full CMS text, not a code);
// the three claims measures add observed rates, confidence limits, and
// CMS performance categorizations; Medicare spending adds the episode
// count. Column names are the datastore API's truncated field names.
const HH_PROCESS_MEASURES = [
  ['timely_care', 'how_often_the_home_health_team_began_their_patients_care_in_d440', 'numerator_for_how_often_the_home_health_team_began_their_pa_ada1', 'denominator_for_how_often_the_home_health_team_began_their__9354', 'footnote_for_how_often_the_home_health_team_began_their_pat_6aee'],
  // The "determined whether patients..." column set is the influenza
  // immunization determination measure: the official CMS CSV header is
  // "How often the home health team determined whether patients received
  // a flu shot for the current flu season" (verified against the CMS file
  // Dec 27, 2026). An earlier build mislabeled it as a pressure-sore risk
  // check; the current agencies file publishes no pressure-sore risk-check
  // measure at all, so that row is emitted empty in buildHomeHealth().
  ['flu_shot_determination', 'how_often_the_home_health_team_determined_whether_patients__4505', 'numerator_for_how_often_the_home_health_team_determined_whe_72da', 'denominator_for_how_often_the_home_health_team_determined_w_81bc', 'footnote_for_how_often_the_home_health_team_determined_whet_5002'],
  ['walking_improvement', 'how_often_patients_got_better_at_walking_or_moving_around', 'numerator_for_how_often_patients_got_better_at_walking_or_m_3b64', 'denominator_for_how_often_patients_got_better_at_walking_or_b3eb', 'footnote_for_how_often_patients_got_better_at_walking_or_mo_e2ff'],
  ['bed_transfer_improvement', 'how_often_patients_got_better_at_getting_in_and_out_of_bed', 'numerator_for_how_often_patients_got_better_at_getting_in_a_e863', 'denominator_for_how_often_patients_got_better_at_getting_in_4b7a', 'footnote_for_how_often_patients_got_better_at_getting_in_an_7940'],
  ['bathing_improvement', 'how_often_patients_got_better_at_bathing', 'numerator_for_how_often_patients_got_better_at_bathing', 'denominator_for_how_often_patients_got_better_at_bathing', 'footnote_for_how_often_patients_got_better_at_bathing'],
  ['breathing_improvement', 'how_often_patients_breathing_improved', 'numerator_for_how_often_patients_breathing_improved', 'denominator_for_how_often_patients_breathing_improved', 'footnote_for_how_often_patients_breathing_improved'],
  ['medication_improvement', 'how_often_patients_got_better_at_taking_their_drugs_correct_bd88', 'numerator_for_how_often_patients_got_better_at_taking_their_2828', 'denominator_for_how_often_patients_got_better_at_taking_the_0424', 'footnote_for_how_often_patients_got_better_at_taking_their__dd00'],
  ['skin_integrity', 'changes_in_skin_integrity_postacute_care_pressure_ulcerinjury', 'numerator_for_changes_in_skin_integrity_postacute_care_pres_bea9', 'denominator_for_changes_in_skin_integrity_postacute_care_pr_7aaf', 'footnote_changes_in_skin_integrity_postacute_care_pressure__d758'],
  ['physician_actions', 'how_often_physicianrecommended_actions_to_address_medicatio_cc88', 'numerator_for_how_often_physicianrecommended_actions_to_add_ab2a', 'denominator_for_how_often_physicianrecommended_actions_to_a_67ae', 'footnote_for_how_often_physicianrecommended_actions_to_addr_0c32'],
  ['falls_major_injury', 'percent_of_residents_experiencing_one_or_more_falls_with_ma_34b8', 'numerator_for_percent_of_residents_experiencing_one_or_more_cca9', 'denominator_for_percent_of_residents_experiencing_one_or_mo_e12a', 'footnote_for_percent_of_residents_experiencing_one_or_more__4fe2'],
  ['discharge_function', 'discharge_function_score', 'numerator_for_discharge_function_score', 'denominator_for_discharge_function_score', 'footnote_for_discharge_function_score'],
  ['toh_provider', 'transfer_of_health_information_to_the_provider', 'numerator_for_transfer_of_health_information_to_the_provider', 'denominator_for_transfer_of_health_information_to_the_provider', 'footnote_for_transfer_of_health_information_to_the_provider'],
  ['toh_patient', 'transfer_of_health_information_to_the_patient', 'numerator_for_transfer_of_health_information_to_the_patient', 'denominator_for_transfer_of_health_information_to_the_patient', 'footnote_for_transfer_of_health_information_to_the_patient'],
];

const HH_CLAIMS_MEASURES = ['dtc', 'ppr', 'pph'];

// Measure reporting periods from the CMS Measure Date Range file, matched
// to measure ids by a distinctive substring of the CMS measure name.
// First match wins: the physician-actions name also contains "in a timely
// manner," so it is matched before timely care. The flu-shot determination
// measure's date-range row names it "made sure that their patients have
// received a flu shot for the current flu season" (Jan 1 to Dec 31, 2025),
// which is why the agencies-file column name did not match it directly.
// CMS publishes no pressure-sore risk-check measure in the current
// agencies file and no date-range row for one, so that row carries no
// period rather than an invented one.
const HH_PERIOD_MATCHERS = [
  ['spending', 'average medicare spending associated'],
  ['flu_shot_determination', 'received a flu shot'],
  ['physician_actions', 'medication issues in a timely manner'],
  ['skin_integrity', 'changes in skin integrity'],
  ['discharge_function', 'discharge function score'],
  ['falls_major_injury', 'falls with a major injury'],
  ['ppr', 'preventable hospital readmission'],
  ['pph', 'potentially-preventable condition'],
  ['dtc', 'remained at home within 31 days'],
  ['timely_care', 'in a timely manner'],
  ['walking_improvement', 'walking or moving around'],
  ['bed_transfer_improvement', 'getting in and out of bed'],
  ['bathing_improvement', 'got better at bathing'],
  ['breathing_improvement', 'breathing improved'],
  ['medication_improvement', 'taking their drugs correctly'],
  ['toh_provider', 'transfer of health information to the provider'],
  ['toh_patient', 'transfer of health information to the patient'],
];

function hhFootnoteText(value) {
  const text = blankToNull(value);
  return text && text !== '-' ? text : null;
}

function hhMeasurePeriods(dateRows) {
  const periods = {};
  for (const row of dateRows || []) {
    const name = (blankToNull(row.measure_name) || '').toLowerCase();
    const range = blankToNull(row.measure_date_range);
    if (!name || !range) continue;
    for (const [id, needle] of HH_PERIOD_MATCHERS) {
      if (name.includes(needle)) {
        if (!periods[id]) periods[id] = range;
        break;
      }
    }
  }
  return periods;
}

function hhNationalBenchmarks(row) {
  if (!row) return {};
  const byPrefix = (prefix) => {
    const key = Object.keys(row).find((k) => k.startsWith(prefix));
    return key ? parseNum(row[key]) : null;
  };
  const out = {};
  for (const [id, rateCol] of HH_PROCESS_MEASURES) out[id] = parseNum(row[rateCol]);
  out.spending = parseNum(row.how_much_medicare_spends_on_an_episode_of_care_at_this_agen_56e6);
  for (const id of HH_CLAIMS_MEASURES) {
    out[`${id}_observed`] = parseNum(row[`${id}_national_observed_rate`]);
    out[`${id}_counts`] = {
      better: byPrefix(`${id}_number_of_hhas_that_performed_better`),
      no_different: byPrefix(`${id}_number_of_hhas_that_performed_no_different`),
      worse: byPrefix(`${id}_number_of_hhas_that_performed_worse`),
      too_small: byPrefix(`${id}_number_of_hhas_that_have_too_few_cases`),
    };
  }
  return out;
}

function buildHomeHealth(agencies, surveys) {
  const surveyByCcn = new Map();
  for (const row of surveys) {
    const ccn = padCcn(row.cms_certification_number_ccn);
    if (!ccn) continue;
    surveyByCcn.set(ccn, {
      summary_star: parseNum(row.hhcahps_survey_summary_star_rating),
      overall_care_star: parseNum(row.star_rating_for_how_patients_rated_overall_care_from_agency),
      professional_care_star: parseNum(row.star_rating_for_health_team_gave_care_in_a_professional_way),
      communication_star: parseNum(row.star_rating_for_health_team_communicated_well_with_them),
      discussed_medicines_star: parseNum(row.star_rating_team_discussed_medicines_pain_and_home_safety),
      professional_care_pct: parseNum(row.percent_of_patients_who_reported_that_their_home_health_tea_c7be),
      communication_pct: parseNum(row.percent_of_patients_who_reported_that_their_home_health_tea_7896),
      discussed_medicines_pct: parseNum(row.percent_of_patients_who_reported_that_their_home_health_tea_7ba5),
      overall_rating_9or10_pct: parseNum(row.percent_of_patients_who_gave_their_home_health_agency_a_rat_187c),
      would_recommend_pct: parseNum(row.percent_of_patients_who_reported_yes_they_would_definitely__2707),
      completed_surveys: parseNum(row.number_of_completed_surveys),
      response_rate_pct: parseNum(row.survey_response_rate),
      // HHCAHPS footnote codes (CMS Home Health Data Dictionary) per
      // field; the combined footnote_number column is kept as published.
      footnotes: {
        summary_star: hhFootnoteText(row.hhcahps_survey_summary_star_rating_footnote),
        professional_care_star: hhFootnoteText(row.footnote_for_star_rating_for_gave_care_in_a_professional_way),
        professional_care_pct: hhFootnoteText(row.footnote_for_percent_of_patients_who_reported_that_their_ho_9099),
        communication_star: hhFootnoteText(row.footnote_for_star_rating_for_communicated_well_with_them),
        communication_pct: hhFootnoteText(row.footnote_for_percent_of_patients_who_reported_that_their_ho_979f),
        discussed_medicines_star: hhFootnoteText(row.footnote_star_rating_discussed_medicines_pain_home_safety),
        discussed_medicines_pct: hhFootnoteText(row.footnote_for_percent_of_patients_who_reported_that_their_ho_e836),
        overall_care_star: hhFootnoteText(row.footnote_for_star_rating_for_overall_care_from_agency),
        overall_rating_pct: hhFootnoteText(row.footnote_for_percent_of_patients_who_gave_their_home_health_c417),
        would_recommend_pct: hhFootnoteText(row.footnote_for_percent_of_patients_who_reported_yes_they_woul_c5a2),
        completed_surveys: hhFootnoteText(row.footnote_for_number_of_completed_surveys),
        response_rate_pct: hhFootnoteText(row.footnote_for_survey_response_rate),
      },
      footnote_number: hhFootnoteText(row.footnote_number),
    });
  }

  const providers = [];
  for (const g of agencies) {
    const ccn = padCcn(g.cms_certification_number_ccn);
    if (!ccn) continue;
    const measures = {};
    for (const [id, rateCol, numCol, denCol, fnCol] of HH_PROCESS_MEASURES) {
      measures[id] = {
        rate: parseNum(g[rateCol]),
        numerator: parseNum(g[numCol]),
        denominator: parseNum(g[denCol]),
        footnote: hhFootnoteText(g[fnCol]),
      };
    }
    for (const id of HH_CLAIMS_MEASURES) {
      measures[id] = {
        observed: parseNum(g[`${id}_observed_rate`]),
        rate: parseNum(g[`${id}_riskstandardized_rate`]),
        ci_low: parseNum(g[`${id}_riskstandardized_rate_lower_limit`]),
        ci_high: parseNum(g[`${id}_riskstandardized_rate_upper_limit`]),
        categorization: blankToNull(g[`${id}_performance_categorization`]),
        numerator: parseNum(g[`${id}_numerator`]),
        denominator: parseNum(g[`${id}_denominator`]),
        footnote: hhFootnoteText(g[`footnote_for_${id}_riskstandardized_rate`]),
      };
    }
    measures.spending = {
      ratio: parseNum(g.how_much_medicare_spends_on_an_episode_of_care_at_this_agen_56e6),
      episodes: parseNum(g.no_of_episodes_to_calc_how_much_medicare_spends_per_episode_4f4e),
      footnote: hhFootnoteText(g.footnote_for_how_much_medicare_spends_on_an_episode_of_care_5dfd),
    };
    measures.patient_care_star = {
      value: parseNum(g.quality_of_patient_care_star_rating),
      footnote: hhFootnoteText(g.footnote_for_quality_of_patient_care_star_rating),
    };
    // The pressure-sore risk-check row is kept distinct from the flu-shot
    // determination measure above. CMS's current agencies file publishes
    // no such measure (verified Dec 27, 2026), so the row is explicitly
    // empty: the profile prints "Not Available" with no period rather
    // than borrowing the flu measure's data or dates.
    measures.risk_determination = { rate: null, numerator: null, denominator: null, footnote: null };
    providers.push({
      ccn,
      name: blankToNull(g.provider_name) || '',
      address: cleanAddr(g.address),
      city: blankToNull(g.citytown) || '',
      state: blankToNull(g.state) || '',
      zip: blankToNull(g.zip_code) || '',
      phone: blankToNull(g.telephone_number) || '',
      ownership_type: blankToNull(g.type_of_ownership) || '',
      certification_date: blankToNull(g.certification_date) || '',
      services: {
        nursing: parseYes(g.offers_nursing_care_services),
        physical_therapy: parseYes(g.offers_physical_therapy_services),
        occupational_therapy: parseYes(g.offers_occupational_therapy_services),
        speech: parseYes(g.offers_speech_pathology_services),
        medical_social: parseYes(g.offers_medical_social_services),
        home_health_aide: parseYes(g.offers_home_health_aide_services),
      },
      quality: {
        patient_care_star: parseNum(g.quality_of_patient_care_star_rating),
        timely_care_pct: parseNum(g.how_often_the_home_health_team_began_their_patients_care_in_d440),
        walking_improvement_pct: parseNum(g.how_often_patients_got_better_at_walking_or_moving_around),
        bed_transfer_improvement_pct: parseNum(g.how_often_patients_got_better_at_getting_in_and_out_of_bed),
        bathing_improvement_pct: parseNum(g.how_often_patients_got_better_at_bathing),
        breathing_improvement_pct: parseNum(g.how_often_patients_breathing_improved),
        medication_improvement_pct: parseNum(g.how_often_patients_got_better_at_taking_their_drugs_correct_bd88),
        discharge_function_score: parseNum(g.discharge_function_score),
        dtc_risk_standardized_pct: parseNum(g.dtc_riskstandardized_rate),
        ppr_risk_standardized_pct: parseNum(g.ppr_riskstandardized_rate),
        pph_risk_standardized_pct: parseNum(g.pph_riskstandardized_rate),
      },
      // Full per-measure detail: rates with numerators, denominators and
      // CMS footnote text; claims measures with observed rates, confidence
      // intervals and CMS categorizations; Medicare spending per episode.
      measures,
      survey: surveyByCcn.get(ccn) || {
        summary_star: null,
        overall_care_star: null,
        professional_care_star: null,
        communication_star: null,
        discussed_medicines_star: null,
        professional_care_pct: null,
        communication_pct: null,
        discussed_medicines_pct: null,
        overall_rating_9or10_pct: null,
        would_recommend_pct: null,
        completed_surveys: null,
        response_rate_pct: null,
        footnotes: {},
        footnote_number: null,
      },
    });
  }
  return providers;
}

function buildIrf(general, qualityRows, nationalRows) {
  const keep = new Set([
    'I_019_02_DTC_RS_RATE',
    'I_017_01_PPR_PD_RSRR',
    'I_011_05_OBS_RATE',
    'I_013_01_OBS_RATE',
    'I_022_01_OBS_RATE',
    'I_006_01_SIR',
    'I_026_01_OBS_RATE',
  ]);
  const measures = pivotMeasures(qualityRows, keep);
  const all = pivotAllMeasures(qualityRows);
  const providers = [];
  for (const g of general) {
    const ccn = padCcn(g.cms_certification_number_ccn);
    if (!ccn) continue;
    const m = measures.get(ccn) || {};
    providers.push({
      ccn,
      name: blankToNull(g.provider_name) || '',
      address: cleanAddr(g.address_line_1),
      city: blankToNull(g.citytown) || '',
      state: blankToNull(g.state) || '',
      zip: blankToNull(g.zip_code) || '',
      phone: blankToNull(g.telephone_number) || '',
      county: blankToNull(g.countyparish) || '',
      cms_region: blankToNull(g.cms_region) || '',
      ownership_type: blankToNull(g.ownership_type) || '',
      certification_date: blankToNull(g.certification_date) || '',
      quality: {
        dtc_risk_standardized_pct: parseNum(m.I_019_02_DTC_RS_RATE),
        ppr_30day_pct: parseNum(m.I_017_01_PPR_PD_RSRR),
        // The Discharge Function Score is I_026. (An earlier build mapped
        // the legacy I_011 self-care rate here; corrected Dec 27, 2026
        // after GrokBot's CMS verification flagged the wrong value, e.g.
        // 82.44 self-care shown where the true I_026 score was 87.81.)
        discharge_function_score: parseNum(m.I_026_01_OBS_RATE),
        falls_major_injury_pct: parseNum(m.I_013_01_OBS_RATE),
        pressure_ulcer_pct: parseNum(m.I_022_01_OBS_RATE),
        cauti_sir: parseNum(m.I_006_01_SIR),
      },
      // Full CMS measure pivot (all 15 families): score, footnote,
      // reporting period per measure code, same shape as the LTACH data.
      measures: all.byCcn.get(ccn) || {},
    });
  }
  return {
    providers,
    national: nationalByCode(nationalRows),
    footnotesPresent: all.footnotesPresent,
    footnoteUsage: footnoteUsageByFamily(qualityRows, IRF_FOOTNOTE_FAMILIES),
    footnoteCaveats: footnoteCaveatsByFamily(qualityRows, IRF_FOOTNOTE_FAMILIES),
  };
}

// Full LTCH measure pivot: every measure_code row for each provider, with
// the raw CMS score string, footnote code, and reporting period. The v4.1
// profile design renders all of these fields (observed rates, counts,
// confidence intervals, CMS verdicts), so nothing is dropped here; display
// formatting lives in the renderers.
function pivotAllMeasures(rows) {
  const byCcn = new Map();
  const footnotesPresent = new Set();
  for (const row of rows) {
    const code = blankToNull(row.measure_code);
    if (!code) continue;
    const ccn = padCcn(row.cms_certification_number_ccn);
    if (!ccn) continue;
    if (!byCcn.has(ccn)) byCcn.set(ccn, {});
    const footnoteRaw = blankToNull(row.footnote);
    const footnote = footnoteRaw && footnoteRaw !== '-' ? footnoteRaw : null;
    if (footnote) {
      for (const part of footnote.split(',')) {
        const p = part.trim();
        if (p) footnotesPresent.add(p);
      }
    }
    byCcn.get(ccn)[code] = {
      score: blankToNull(row.score) === '-' ? null : blankToNull(row.score),
      footnote,
      start: blankToNull(row.start_date),
      end: blankToNull(row.end_date),
    };
  }
  return { byCcn, footnotesPresent: [...footnotesPresent].sort() };
}

// Footnote codes attached to missing values, grouped by profile section
// family. The v4.1 design's missing-value notes name the reasons that
// actually appear in the current file for each family, so this is computed
// from the pull rather than hard-coded.
const LTACH_FOOTNOTE_FAMILIES = {
  outcomes: ['L_017', 'L_018'],
  infections: ['L_006', 'L_007', 'L_014'],
  recovery: ['L_011', 'L_012', 'L_021', 'L_022', 'L_023', 'L_027'],
  handoffs: ['L_015', 'L_020', 'L_025', 'L_026'],
};

// IRF profile sections, keyed the same way for the missing-value notes.
const IRF_FOOTNOTE_FAMILIES = {
  outcomes: ['I_017', 'I_018', 'I_019'],
  infections: ['I_006', 'I_015'],
  function: ['I_011', 'I_012', 'I_013', 'I_022', 'I_026'],
  handoffs: ['I_016', 'I_021', 'I_024', 'I_025'],
  spending: ['I_020'],
};

function footnoteUsageByFamily(rows, families = LTACH_FOOTNOTE_FAMILIES) {
  const usage = {};
  for (const key of Object.keys(families)) usage[key] = new Set();
  for (const row of rows) {
    const code = blankToNull(row.measure_code) || '';
    const score = blankToNull(row.score);
    const missing = score == null || score === '-' || /^not available$/i.test(score);
    if (!missing) continue;
    const footnoteRaw = blankToNull(row.footnote);
    if (!footnoteRaw || footnoteRaw === '-') continue;
    for (const [key, prefixes] of Object.entries(families)) {
      if (prefixes.some((p) => code.startsWith(p))) {
        for (const part of footnoteRaw.split(',')) {
          const p = part.trim();
          if (p) usage[key].add(p);
        }
      }
    }
  }
  const out = {};
  for (const [key, set] of Object.entries(usage)) out[key] = [...set].sort();
  return out;
}

// Companion to footnoteUsageByFamily: footnote codes attached to PUBLISHED
// values, grouped by the same families. A footnote can sit next to a real
// number as a caveat (in the current IRF file, footnote 3 — shorter
// reporting period — does this for the function measures) without ever
// being a reason for a missing value, so the missing-value computation
// above never sees it. The profile's section notes name these caveats
// separately so no footnote that occurs in a family goes unmentioned.
function footnoteCaveatsByFamily(rows, families = IRF_FOOTNOTE_FAMILIES) {
  const caveats = {};
  for (const key of Object.keys(families)) caveats[key] = new Set();
  for (const row of rows) {
    const code = blankToNull(row.measure_code) || '';
    const score = blankToNull(row.score);
    const missing = score == null || score === '-' || /^not available$/i.test(score);
    if (missing) continue;
    const footnoteRaw = blankToNull(row.footnote);
    if (!footnoteRaw || footnoteRaw === '-') continue;
    for (const [key, prefixes] of Object.entries(families)) {
      if (prefixes.some((p) => code.startsWith(p))) {
        for (const part of footnoteRaw.split(',')) {
          const p = part.trim();
          if (p) caveats[key].add(p);
        }
      }
    }
  }
  const out = {};
  for (const [key, set] of Object.entries(caveats)) out[key] = [...set].sort();
  return out;
}

function buildLtch(general, qualityRows, nationalRows) {
  const keep = new Set([
    'L_018_02_DTC_RS_RATE',
    'L_017_01_PPR_PD_RSRR',
    'L_006_01_SIR',
    'L_007_01_SIR',
    'L_014_01_SIR',
    'L_011_06_ADJ_CHG_MOBL_SCORE',
    'L_011_05_ADJ_CHG_MOBL_SCORE',
  ]);
  const measures = pivotMeasures(qualityRows, keep);
  const all = pivotAllMeasures(qualityRows);
  const providers = [];
  for (const g of general) {
    const ccn = padCcn(g.cms_certification_number_ccn);
    if (!ccn) continue;
    const m = measures.get(ccn) || {};
    providers.push({
      ccn,
      name: blankToNull(g.provider_name) || '',
      address: cleanAddr(g.address_line_1),
      city: blankToNull(g.citytown) || '',
      state: blankToNull(g.state) || '',
      zip: blankToNull(g.zip_code) || '',
      phone: blankToNull(g.telephone_number) || '',
      county: blankToNull(g.countyparish) || '',
      cms_region: blankToNull(g.cms_region) || '',
      ownership_type: blankToNull(g.ownership_type) || '',
      certification_date: blankToNull(g.certification_date) || '',
      beds: parseNum(g.total_number_of_beds),
      quality: {
        dtc_risk_standardized_pct: parseNum(m.L_018_02_DTC_RS_RATE),
        ppr_30day_pct: parseNum(m.L_017_01_PPR_PD_RSRR),
        cauti_sir: parseNum(m.L_006_01_SIR),
        clabsi_sir: parseNum(m.L_007_01_SIR),
        cdi_sir: parseNum(m.L_014_01_SIR),
        mobility_change_score: parseNum(m.L_011_06_ADJ_CHG_MOBL_SCORE) ?? parseNum(m.L_011_05_ADJ_CHG_MOBL_SCORE),
      },
      measures: all.byCcn.get(ccn) || {},
    });
  }
  return {
    providers,
    national: nationalByCode(nationalRows),
    footnotesPresent: all.footnotesPresent,
    footnoteUsage: footnoteUsageByFamily(qualityRows),
  };
}

// Providers present in the previously published LTACH data but absent from
// the new pull keep their URLs with a dated, neutral notice. Their last
// published basic facts are carried into removed.json; entries already
// recorded keep their original notice date.
function readJsonIfExists(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

// Basic facts carried into a removed-provider notice, per setting. LTACH
// records carry beds and county; IRF records carry county; home health
// records carry neither.
const REMOVED_FIELDS = {
  ltach: ['ccn', 'name', 'address', 'city', 'state', 'zip', 'phone', 'county', 'ownership_type', 'certification_date', 'beds'],
  irf: ['ccn', 'name', 'address', 'city', 'state', 'zip', 'phone', 'county', 'ownership_type', 'certification_date'],
  'home-health': ['ccn', 'name', 'address', 'city', 'state', 'zip', 'phone', 'ownership_type', 'certification_date'],
};

function computeRemovedProviders(outDir, newProviders, pulledAtIso, fields = REMOVED_FIELDS.ltach) {
  const newCcns = new Set(newProviders.map((p) => p.ccn));
  const previous = [];
  const statesDir = join(outDir, 'states');
  try {
    for (const file of readdirSync(statesDir).filter((f) => f.endsWith('.json'))) {
      const data = readJsonIfExists(join(statesDir, file));
      if (data && Array.isArray(data.providers)) previous.push(...data.providers);
    }
  } catch { /* first build: no previous data */ }
  const existing = readJsonIfExists(join(outDir, 'removed.json'));
  const removed = new Map();
  if (Array.isArray(existing)) {
    for (const r of existing) if (r && r.ccn) removed.set(r.ccn, r);
  }
  const noticeDate = pulledAtIso.slice(0, 10);
  for (const p of previous) {
    if (!p || !p.ccn || newCcns.has(p.ccn) || removed.has(p.ccn)) continue;
    const entry = {};
    for (const field of fields) entry[field] = p[field] ?? (field === 'beds' ? null : '');
    entry.notice_date = noticeDate;
    removed.set(p.ccn, entry);
  }
  // A provider that reappears in the CMS file leaves the removed list.
  for (const ccn of [...removed.keys()]) {
    if (newCcns.has(ccn)) removed.delete(ccn);
  }
  return [...removed.values()].sort((a, b) => a.ccn.localeCompare(b.ccn));
}

function writeCountsModule(counts) {
  const path = join(ROOT, 'src', 'data', 'postAcuteCounts.js');
  const body = `// Generated by scripts/build-postacute-data.js — do not edit by hand.
export const POST_ACUTE_CMS_COUNTS = ${JSON.stringify(counts, null, 2)};
`;
  writeFileSync(path, body);
  console.log(`Wrote ${path}`);
}

function sampleLinks(setting, providers) {
  const withName = providers.filter((p) => p.name && p.state);
  const pick = withName[0] || providers[0];
  if (!pick) return null;
  return { setting, ccn: pick.ccn, name: pick.name, city: pick.city, state: pick.state };
}

const LTACH_ONLY = process.argv.includes('--ltach-only');
const CMS_RELEASE_DATE = blankToNull(process.env.CMS_RELEASE_DATE);

async function buildLtachSetting() {
  const ltchGeneral = await fetchAll(DATASETS.ltchGeneral.id, DATASETS.ltchGeneral.title);
  const ltchQuality = await fetchAll(DATASETS.ltchQuality.id, DATASETS.ltchQuality.title);
  const ltchNational = await fetchAll(DATASETS.ltchNational.id, DATASETS.ltchNational.title);
  const ltch = buildLtch(ltchGeneral, ltchQuality, ltchNational);
  const outDir = join(PUBLIC, 'ltach');
  const pulledAtIso = new Date().toISOString();
  // Removed-provider detection must read the previously published data
  // before writeSetting wipes the directory.
  const removed = computeRemovedProviders(outDir, ltch.providers, pulledAtIso);
  const summary = writeSetting(outDir, {
    providers: ltch.providers,
    source: {
      window: 'CMS Long-Term Care Hospital Compare',
      datasets: [DATASETS.ltchGeneral, DATASETS.ltchQuality, DATASETS.ltchNational],
    },
    extraSummary: {
      national: ltch.national,
      footnotes_present: ltch.footnotesPresent,
      footnote_usage: ltch.footnoteUsage,
      cms_release_date: CMS_RELEASE_DATE,
      pulled_at: pulledAtIso,
    },
  });
  writeFileSync(join(outDir, 'removed.json'), JSON.stringify(removed, null, 2));
  return { summary, removedCount: removed.length };
}

async function buildIrfSetting() {
  const irfGeneral = await fetchAll(DATASETS.irfGeneral.id, DATASETS.irfGeneral.title);
  const irfQuality = await fetchAll(DATASETS.irfQuality.id, DATASETS.irfQuality.title);
  const irfNational = await fetchAll(DATASETS.irfNational.id, DATASETS.irfNational.title);
  const releaseDate = await fetchReleaseDate(DATASETS.irfQuality.id);
  const irf = buildIrf(irfGeneral, irfQuality, irfNational);
  const outDir = join(PUBLIC, 'irf');
  const pulledAtIso = new Date().toISOString();
  const removed = computeRemovedProviders(outDir, irf.providers, pulledAtIso, REMOVED_FIELDS.irf);
  const summary = writeSetting(outDir, {
    providers: irf.providers,
    source: {
      window: 'CMS Inpatient Rehabilitation Facility Compare',
      datasets: [DATASETS.irfGeneral, DATASETS.irfQuality, DATASETS.irfNational],
    },
    extraSummary: {
      national: irf.national,
      footnotes_present: irf.footnotesPresent,
      footnote_usage: irf.footnoteUsage,
      footnote_caveats: irf.footnoteCaveats,
      cms_release_date: releaseDate,
      pulled_at: pulledAtIso,
    },
  });
  writeFileSync(join(outDir, 'removed.json'), JSON.stringify(removed, null, 2));
  return { summary, removedCount: removed.length, providers: irf.providers };
}

async function buildHomeHealthSetting() {
  const hhAgencies = await fetchAll(DATASETS.homeHealth.id, DATASETS.homeHealth.title);
  const hhSurveys = await fetchAll(DATASETS.hhCahps.id, DATASETS.hhCahps.title);
  const hhDates = await fetchAll(DATASETS.hhDates.id, DATASETS.hhDates.title);
  const hhCahpsDates = await fetchAll(DATASETS.hhCahpsDates.id, DATASETS.hhCahpsDates.title);
  const hhNationalRows = await fetchAll(DATASETS.hhNational.id, DATASETS.hhNational.title);
  const releaseDate = await fetchReleaseDate(DATASETS.homeHealth.id);
  const hhProviders = buildHomeHealth(hhAgencies, hhSurveys);
  const outDir = join(PUBLIC, 'home-health');
  const pulledAtIso = new Date().toISOString();
  const removed = computeRemovedProviders(outDir, hhProviders, pulledAtIso, REMOVED_FIELDS['home-health']);
  const surveyPeriod = hhCahpsDates.length
    ? blankToNull(hhCahpsDates[0].measure_date_range)
    : null;
  const summary = writeSetting(outDir, {
    providers: hhProviders,
    source: {
      window: 'CMS Home Health Care Compare',
      datasets: [DATASETS.homeHealth, DATASETS.hhCahps, DATASETS.hhDates, DATASETS.hhCahpsDates, DATASETS.hhNational],
    },
    extraSummary: {
      coverage: {
        patient_care_star: hhProviders.filter((p) => p.quality.patient_care_star != null).length,
        survey_summary_star: hhProviders.filter((p) => p.survey.summary_star != null).length,
      },
      national: hhNationalBenchmarks(hhNationalRows[0]),
      measure_periods: hhMeasurePeriods(hhDates),
      survey_period: surveyPeriod,
      cms_release_date: releaseDate,
      pulled_at: pulledAtIso,
    },
  });
  writeFileSync(join(outDir, 'removed.json'), JSON.stringify(removed, null, 2));
  return { summary, removedCount: removed.length, providers: hhProviders };
}

// Single-setting rebuilds refresh only that setting's count and sample;
// the other settings' counts and the original generated_at are preserved
// so their published output does not churn.
function refreshSingleSettingMeta(setting, summary) {
  const metaPath = join(PUBLIC, 'postacute-build-meta.json');
  const priorMeta = readJsonIfExists(metaPath);
  const counts = {
    generated_at: priorMeta?.counts?.generated_at || summary.generated_at,
    'home-health': priorMeta?.counts?.['home-health'] ?? 0,
    irf: priorMeta?.counts?.irf ?? 0,
    ltach: priorMeta?.counts?.ltach ?? 0,
    [setting]: summary.total_providers,
  };
  writeCountsModule(counts);
  const samples = (priorMeta?.samples || []).filter((s) => s && s.setting !== setting);
  const index = JSON.parse(readFileSync(join(PUBLIC, setting, 'index.json'), 'utf8'));
  const sample = sampleLinks(setting, index);
  if (sample) samples.push(sample);
  writeFileSync(metaPath, JSON.stringify({ counts, samples }, null, 2));
}

const IRF_ONLY = process.argv.includes('--irf-only');
const HOME_HEALTH_ONLY = process.argv.includes('--home-health-only');

async function main() {
  if (LTACH_ONLY) {
    const { summary, removedCount } = await buildLtachSetting();
    refreshSingleSettingMeta('ltach', summary);
    console.log('\n✓ LTACH-only data build complete');
    console.log(`  LTACH: ${summary.total_providers.toLocaleString()} hospitals · ${summary.total_states} states · ${removedCount} removed-provider notice(s)`);
    return;
  }

  if (IRF_ONLY) {
    const { summary, removedCount } = await buildIrfSetting();
    refreshSingleSettingMeta('irf', summary);
    console.log('\n✓ IRF-only data build complete');
    console.log(`  IRF: ${summary.total_providers.toLocaleString()} facilities · ${summary.total_states} states · ${removedCount} removed-provider notice(s)`);
    return;
  }

  if (HOME_HEALTH_ONLY) {
    const { summary, removedCount } = await buildHomeHealthSetting();
    refreshSingleSettingMeta('home-health', summary);
    console.log('\n✓ Home-health-only data build complete');
    console.log(`  Home Health: ${summary.total_providers.toLocaleString()} agencies · ${summary.total_states} states · ${removedCount} removed-provider notice(s)`);
    return;
  }

  const hh = await buildHomeHealthSetting();
  const irf = await buildIrfSetting();
  const { summary: ltchSummary } = await buildLtachSetting();
  const hhSummary = hh.summary;
  const irfSummary = irf.summary;

  const counts = {
    generated_at: new Date().toISOString(),
    'home-health': hhSummary.total_providers,
    irf: irfSummary.total_providers,
    ltach: ltchSummary.total_providers,
  };
  writeCountsModule(counts);

  const ltachProvidersForSample = JSON.parse(
    readFileSync(join(PUBLIC, 'ltach', 'index.json'), 'utf8')
  );
  const samples = [
    sampleLinks('home-health', hh.providers),
    sampleLinks('irf', irf.providers),
    sampleLinks('ltach', ltachProvidersForSample),
  ];
  writeFileSync(join(PUBLIC, 'postacute-build-meta.json'), JSON.stringify({ counts, samples }, null, 2));

  console.log('\n✓ Post-acute data build complete');
  console.log(`  Home Health: ${hhSummary.total_providers.toLocaleString()} agencies · ${hhSummary.total_states} states · ${hh.removedCount} removed-provider notice(s)`);
  console.log(`  IRF:         ${irfSummary.total_providers.toLocaleString()} facilities · ${irfSummary.total_states} states · ${irf.removedCount} removed-provider notice(s)`);
  console.log(`  LTACH:       ${ltchSummary.total_providers.toLocaleString()} hospitals · ${ltchSummary.total_states} states`);
  console.log('  Sample deep links:');
  for (const s of samples) {
    if (!s) continue;
    console.log(`    /${s.setting}/${s.ccn}  ${s.name} (${s.city}, ${s.state})`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
