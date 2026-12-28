// Home Health profile model — follows the LTACH v4.1 pattern
// (src/utils/ltachProfile.js, Dec 27, 2026).
//
// buildHomeHealthProfileModel() turns one provider record from
// public/data/home-health (the CMS agencies file's full measure detail,
// the HHCAHPS survey file, and the national benchmarks, assembled by
// scripts/build-postacute-data.js) plus build meta into a plain-data
// model. Two renderers consume it:
//   - scripts/postacute-prerender.js (static HTML in the prerendered stub)
//   - src/components/HomeHealthProfile.jsx (the live SPA page)
// so the crawled page and the rendered page carry the same content.
//
// Design rules (same as v4.1): every CMS field published for the provider
// is shown with matched national benchmarks and denominators; missing CMS
// values print CMS's own label, "Not Available", plus the reason (the
// agencies file carries the reason as full footnote text; the survey
// file uses numbered footnotes defined in the CMS Home Health Data
// Dictionary); the CMS release date, the pull date, and each measure's
// reporting period are shown separately; no overall grade.

import { toTitleCase, stateLabel } from './postAcute.js';
import {
  fmtPct,
  fmtSir,
  fmtInt,
  fmtCmsDate,
  fmtIsoDate,
  footnoteCodes,
} from './ltachProfile.js';

// HHCAHPS footnote definitions (CMS Home Health Data Dictionary,
// "Footnote Details"). Lowercase sentence fragments, matching the LTACH
// style: they are printed after "Not Available — " and inside reason
// lists. Only codes 8-13 are defined for HHCAHPS in the dictionary.
export const HHCAHPS_FOOTNOTE_DEFINITIONS = {
  8: 'there were problems with the data and they are being corrected',
  9: "zero, or very few, patients met the survey's rules for inclusion; the scores shown, if any, reflect a very small number of surveys and may not accurately tell how an agency is doing",
  10: 'survey results are based on less than 12 months of data',
  11: 'fewer than 70 patients completed the survey; use the scores shown, if any, with caution, as the number of surveys may be too low to accurately tell how an agency is doing',
  12: 'no survey results are available for this period',
  13: 'data suppressed by CMS for one or more quarters',
};

export const HH_SCOPE_TEXT =
  'Scope: all results on this page are reported at the Medicare-provider level, for this CCN as a whole. CMS does not split these figures by branch office, so where an agency runs more than one branch under one provider number, the figures combine them.';

export const HH_DTC_DEFINITION =
  'Discharge to Community: how often patients remained in a community setting (home or self-care, with or without home health services) after being discharged from home health, based on Medicare claims. CMS counts a discharge toward this measure only when all three are true: the patient was discharged to a home or self-care setting, the patient was still alive 31 days after discharge, and the patient had no unplanned hospitalization during those 31 days. "Risk-standardized" means CMS adjusts for how sick each agency\'s patients were, so agencies can be compared fairly. CMS sorts each agency as better than, no different than, or worse than the national rate; that verdict is printed on the card.';

export const HH_PPR_DEFINITION =
  'Potentially Preventable Readmissions: how often patients who had a recent hospital stay were readmitted to a hospital for a potentially preventable reason within 30 days of discharge from home health, based on Medicare claims. "Potentially preventable" is a CMS claims definition, based on the diagnoses involved; it is not a judgment that any single readmission was someone\'s fault. "Risk-standardized" means CMS adjusts for how sick each agency\'s patients were, so agencies can be compared fairly.';

export const HH_PPH_DEFINITION =
  'Potentially Preventable Hospitalizations: how often patients were admitted to the hospital for a potentially preventable condition while receiving home health care, based on Medicare claims. "Potentially preventable" is a CMS claims definition, based on the diagnoses involved; it is not a judgment that any single hospitalization was someone\'s fault. "Risk-standardized" means CMS adjusts for how sick each agency\'s patients were, so agencies can be compared fairly.';

export const HH_STAR_DEFINITION =
  'The Quality of Patient Care star rating is a CMS summary of the agency\'s process and improvement measures, from 1 to 5 stars. It is a summary of the measures in the "How care was delivered, and how patients improved" section below, not a separate survey or inspection. Half stars are possible.';

export const HH_QUESTIONS = [
  'How soon after the referral or hospital discharge does the first visit happen, and who makes it?',
  'Which services would come to the home, and how many visits per week?',
  'How are medication problems found, and how fast does the agency act on them with the doctor?',
  'What happens if the patient gets worse at night or on a weekend?',
  'How does the agency coordinate with the patient\'s doctor, hospital, and family?',
  'How does the agency decide when a patient no longer needs home health care?',
];

export const HH_NOT_COVERED =
  'Home Health Compare does not publish inspection findings, complaint investigations, staffing hours, or visit-by-visit records in these datasets, and this page will not imply otherwise. Anything about this agency\'s specific staffing or availability has to come from the agency itself; if it is ever listed here, it will be labeled as agency-reported and dated.';

const SERVICE_LABELS = [
  ['nursing', 'Nursing care'],
  ['physical_therapy', 'Physical therapy'],
  ['occupational_therapy', 'Occupational therapy'],
  ['speech', 'Speech pathology'],
  ['medical_social', 'Medical social services'],
  ['home_health_aide', 'Home health aide'],
];

function fmtFixed(n, digits) {
  return n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function starDisplay(raw) {
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return `${Number.isInteger(n) ? n : n.toFixed(1)} of 5 stars`;
}

function verdictText(rawPerf) {
  if (!rawPerf) return null;
  const s = String(rawPerf).trim();
  if (!s || s === '-') return null;
  return `CMS: ${s.toLowerCase()}`;
}

// The agencies file's footnotes are full CMS sentences. A missing value
// prints the label plus that sentence as the reason.
function textMissing(footnote) {
  return {
    value: null,
    missingText: footnote ? `Not Available — ${footnote.replace(/\.\s*$/, '')}` : 'Not Available',
    footnoteNote: footnote || null,
  };
}

function surveyReason(codesRaw) {
  const codes = footnoteCodes({ footnote: codesRaw });
  if (!codes.length) return null;
  const parts = codes.map((c) => {
    const def = HHCAHPS_FOOTNOTE_DEFINITIONS[c];
    return def ? `${def} (footnote ${c})` : `footnote ${c}`;
  });
  return parts.join('; ');
}

// ── model ───────────────────────────────────────────────────────────────────

// meta:    { cmsReleaseDate, pulledAt, measurePeriods, surveyPeriod }
// context: { stateProviderCount, sameCityProviders: [{ccn, name}] }
export function buildHomeHealthProfileModel(provider, national = {}, meta = {}, context = {}) {
  const measures = provider.measures || {};
  const survey = provider.survey || {};
  const surveyFootnotes = survey.footnotes || {};
  const periods = meta.measurePeriods || {};

  const name = toTitleCase(provider.name || '');
  const city = toTitleCase(provider.city || '');
  const stateName = stateLabel(provider.state) || provider.state || '';

  // ── cards: patient care star + the three claims outcomes ──
  const starMeasure = measures.patient_care_star || {};
  const starCard = starMeasure.value != null || provider.quality?.patient_care_star != null
    ? {
        label: 'Quality of Patient Care star rating',
        value: starDisplay(starMeasure.value ?? provider.quality?.patient_care_star),
        missingText: null,
        footnoteNote: starMeasure.footnote || null,
        verdict: null,
        ciText: null,
        explainer: 'The CMS summary star rating for this agency\'s quality of patient care measures.',
        definition: HH_STAR_DEFINITION,
        sourceLine: 'CMS Home Health Compare, Quality of Patient Care star rating',
      }
    : {
        label: 'Quality of Patient Care star rating',
        ...textMissing(starMeasure.footnote),
        verdict: null,
        ciText: null,
        explainer: null,
        definition: HH_STAR_DEFINITION,
        sourceLine: 'CMS Home Health Compare, Quality of Patient Care star rating',
      };

  function claimsCard({ id, label, definition, directionText, countNoun }) {
    const m = measures[id] || {};
    const period = periods[id] || null;
    const sourceLine = period
      ? `Period: ${period} · CMS Home Health Compare, claims-based measure`
      : 'CMS Home Health Compare, claims-based measure';
    if (m.rate == null) {
      return { label, ...textMissing(m.footnote), verdict: null, ciText: null, explainer: null, definition, sourceLine };
    }
    const ciText = m.ci_low != null && m.ci_high != null
      ? `95% confidence interval: ${fmtFixed(Number(m.ci_low), 1)}% to ${fmtFixed(Number(m.ci_high), 1)}%`
      : null;
    const obs = fmtPct(m.observed);
    const num = fmtInt(m.numerator);
    const den = fmtInt(m.denominator);
    const natObs = national[`${id}_observed`];
    const tail = obs && num && den ? ` Observed rate ${obs} (${num} ${countNoun} out of ${den} episodes).` : obs ? ` Observed rate ${obs}.` : '';
    const natTail = natObs != null ? ` National observed rate ${fmtPct(natObs)}.` : '';
    return {
      label,
      value: fmtPct(m.rate),
      missingText: null,
      footnoteNote: m.footnote || null,
      verdict: verdictText(m.categorization),
      ciText,
      explainer: `Risk-standardized rate; ${directionText}.${tail}${natTail}`,
      definition,
      sourceLine,
    };
  }

  const cards = [
    starCard,
    claimsCard({ id: 'dtc', label: 'Remained at home after discharge (Discharge to Community)', definition: HH_DTC_DEFINITION, directionText: 'higher is better', countNoun: 'patients at home' }),
    claimsCard({ id: 'ppr', label: 'Potentially preventable readmissions within 30 days', definition: HH_PPR_DEFINITION, directionText: 'lower is better', countNoun: 'readmissions' }),
    claimsCard({ id: 'pph', label: 'Potentially preventable hospitalizations during care', definition: HH_PPH_DEFINITION, directionText: 'lower is better', countNoun: 'hospitalizations' }),
  ];

  const claimsMissingTexts = ['dtc', 'ppr', 'pph']
    .map((id) => (measures[id]?.rate == null ? measures[id]?.footnote : null))
    .filter(Boolean);
  const outcomeNote = claimsMissingTexts.length
    ? `If CMS publishes no rate for an outcome like these, the card prints the reason instead of a number. For this agency, the reason given is: ${[...new Set(claimsMissingTexts)].join(' ')} A missing number never means zero.`
    : 'If CMS publishes no rate for an outcome like these, the card prints the reason instead of a number. A missing number never means zero.';

  // ── Medicare spending (expandable) ──
  const spendingMeasure = measures.spending || {};
  let spending = null;
  if (spendingMeasure.ratio != null) {
    const period = periods.spending || null;
    spending = {
      score: fmtSir(spendingMeasure.ratio),
      nationalText: national.spending != null ? `National figure: ${fmtFixed(Number(national.spending), 2)} (same period)` : null,
      episodes: fmtInt(spendingMeasure.episodes),
      explainer:
        'The Medicare spending figure compares how much Medicare spends on an episode of care at this agency with the average for all home health episodes nationally. 1.00 is the national average. This is a cost pattern, not a quality grade; it is shown for context only.',
      sourceLine: period ? `Period: ${period} · CMS Home Health Compare, Medicare spending per episode` : 'CMS Home Health Compare, Medicare spending per episode',
    };
  } else if (spendingMeasure.footnote || spendingMeasure.episodes != null) {
    spending = { missingText: textMissing(spendingMeasure.footnote).missingText, score: null };
  }

  // ── process and improvement rows ──
  // The "determined whether patients..." measure is the flu-shot
  // determination measure (CMS: "determined whether patients received a
  // flu shot for the current flu season"); an earlier version mislabeled
  // it as a pressure-sore risk check. A standalone "Not Available"
  // pressure-sore row was carried for one pass and then removed
  // entirely (Dec 27, 2026, GrokBot's suggestion): CMS's current
  // agencies file publishes no such measure, so there is no row for it.
  const PROCESS_DEFS = [
    ['timely_care', 'Care began in a timely manner'],
    ['flu_shot_determination', 'Team determined whether patients received a flu shot for the current flu season'],
    ['walking_improvement', 'Patients got better at walking or moving around'],
    ['bed_transfer_improvement', 'Patients got better at getting in and out of bed'],
    ['bathing_improvement', 'Patients got better at bathing'],
    ['breathing_improvement', 'Patients’ breathing improved'],
    ['medication_improvement', 'Patients got better at taking their medications by mouth'],
    ['skin_integrity', 'New or worsened pressure ulcers or injuries (lower is better)'],
    ['physician_actions', 'Physician-recommended actions for medication issues were completed'],
    ['falls_major_injury', 'Falls with major injury (lower is better)'],
    ['discharge_function', 'Discharge Function Score'],
    ['toh_provider', 'Reconciled medication list sent to the next care provider'],
    ['toh_patient', 'Reconciled medication list given to the patient or family'],
  ];
  // CMS publishes the skin-integrity rate separately from the episode
  // counts and calculates it under the measure's own rules; it is not the
  // numerator divided by the denominator, so CMS can publish 0.0% next to
  // a small nonzero count (for example 4 of 1,221 episodes). The note
  // beside the row says so, so the pairing does not read as an error.
  const SKIN_INTEGRITY_NOTE =
    'CMS publishes this rate separately from the episode counts beside it, and calculates it under the measure\'s own rules; it is not simply the numerator divided by the denominator, so the published rate can read 0.0% even when the count beside it is not zero. Both figures are shown exactly as CMS reports them.';
  const processRows = PROCESS_DEFS.map(([id, label]) => {
    const m = measures[id] || {};
    const period = periods[id] || null;
    const natVal = national[id];
    const sourceParts = [];
    if (natVal != null) sourceParts.push(`National: ${fmtPct(natVal)} (same period)`);
    if (period) sourceParts.push(`Period: ${period}`);
    if (m.rate == null) {
      return { id, label, ...textMissing(m.footnote), sub: null, sourceLine: sourceParts.join(' · ') || null };
    }
    const num = fmtInt(m.numerator);
    const den = fmtInt(m.denominator);
    return {
      id,
      label,
      value: fmtPct(m.rate),
      missingText: null,
      footnoteNote: m.footnote || null,
      sub: num != null && den != null ? `${num} of ${den} episodes` : null,
      note: id === 'skin_integrity' ? SKIN_INTEGRITY_NOTE : null,
      sourceLine: sourceParts.join(' · ') || null,
    };
  });
  // Dot's grouping (Dec 27, 2026 review): the long measures table is
  // split into recovery, safety, and handoffs groups. Missing-data
  // reasons ride on each row itself (the row prints "Not Available" plus
  // CMS's reason, and any footnote prints beside the value), so there is
  // no separate missing-data block under the table.
  const PROCESS_GROUPS = [
    {
      id: 'recovery',
      heading: 'Recovery and improvement',
      ids: ['walking_improvement', 'bed_transfer_improvement', 'bathing_improvement', 'breathing_improvement', 'medication_improvement', 'discharge_function'],
    },
    {
      id: 'safety',
      heading: 'Safety and prevention',
      ids: ['timely_care', 'flu_shot_determination', 'skin_integrity', 'falls_major_injury', 'physician_actions'],
    },
    {
      id: 'handoffs',
      heading: 'Handoffs and care coordination',
      ids: ['toh_provider', 'toh_patient'],
    },
  ];
  const rowsById = Object.fromEntries(processRows.map((r) => [r.id, r]));
  const processGroups = PROCESS_GROUPS.map((g) => ({
    id: g.id,
    heading: g.heading,
    rows: g.ids.map((id) => rowsById[id]).filter(Boolean),
  }));

  // ── HHCAHPS survey rows ──
  function surveyStarRow({ label, star, pct, pctLabel, starFootnote, pctFootnote }) {
    const note = surveyReason(starFootnote) || surveyReason(pctFootnote);
    if (star == null && pct == null) {
      return {
        label,
        value: null,
        missingText: note ? `Not Available — ${note}` : 'Not Available',
        footnoteNote: note,
        sub: null,
        sourceLine: null,
      };
    }
    return {
      label,
      value: star != null ? starDisplay(star) : fmtPct(pct),
      missingText: null,
      footnoteNote: note,
      sub: pct != null && pctLabel ? `${fmtPct(pct)} ${pctLabel}` : null,
      sourceLine: null,
    };
  }

  const surveyRows = [
    surveyStarRow({
      label: 'HHCAHPS survey summary star rating',
      star: survey.summary_star, pct: null, pctLabel: null,
      starFootnote: surveyFootnotes.summary_star, pctFootnote: null,
    }),
    surveyStarRow({
      label: 'Team gave care in a professional way',
      star: survey.professional_care_star, pct: survey.professional_care_pct, pctLabel: 'said the team was always professional',
      starFootnote: surveyFootnotes.professional_care_star, pctFootnote: surveyFootnotes.professional_care_pct,
    }),
    surveyStarRow({
      label: 'Team communicated well',
      star: survey.communication_star, pct: survey.communication_pct, pctLabel: 'said the team always communicated well',
      starFootnote: surveyFootnotes.communication_star, pctFootnote: surveyFootnotes.communication_pct,
    }),
    surveyStarRow({
      label: 'Team discussed medicines, pain, and home safety',
      star: survey.discussed_medicines_star, pct: survey.discussed_medicines_pct, pctLabel: 'said the team always discussed medicines, pain, and home safety',
      starFootnote: surveyFootnotes.discussed_medicines_star, pctFootnote: surveyFootnotes.discussed_medicines_pct,
    }),
    surveyStarRow({
      label: 'Overall care star rating',
      star: survey.overall_care_star, pct: survey.overall_rating_9or10_pct, pctLabel: 'rated the agency 9 or 10 out of 10',
      starFootnote: surveyFootnotes.overall_care_star, pctFootnote: surveyFootnotes.overall_rating_pct,
    }),
    surveyStarRow({
      label: 'Would definitely recommend this agency',
      star: null, pct: survey.would_recommend_pct, pctLabel: null,
      starFootnote: null, pctFootnote: surveyFootnotes.would_recommend_pct,
    }),
    surveyStarRow({
      label: 'Completed surveys',
      star: null, pct: null, pctLabel: null,
      starFootnote: null, pctFootnote: surveyFootnotes.completed_surveys,
    }),
    surveyStarRow({
      label: 'Survey response rate',
      star: null, pct: survey.response_rate_pct, pctLabel: null,
      starFootnote: null, pctFootnote: surveyFootnotes.response_rate_pct,
    }),
  ];
  // Completed surveys is a count, not a percent or a star.
  const completedRow = surveyRows[6];
  if (survey.completed_surveys != null) {
    completedRow.value = fmtInt(survey.completed_surveys);
    completedRow.missingText = null;
    completedRow.footnoteNote = surveyReason(surveyFootnotes.completed_surveys);
  }
  const surveyPeriod = meta.surveyPeriod || null;
  const surveySourceLine = surveyPeriod
    ? `Survey period: ${surveyPeriod} · CMS Home Health CAHPS (HHCAHPS)`
    : 'CMS Home Health CAHPS (HHCAHPS)';

  const surveyCodesPresent = new Set();
  for (const raw of [...Object.values(surveyFootnotes), survey.footnote_number]) {
    for (const c of footnoteCodes({ footnote: raw })) surveyCodesPresent.add(c);
  }
  const surveyFootnoteDictionary = surveyCodesPresent.size
    ? `CMS marks survey results with numbered footnotes when the numbers rest on few surveys or a short period. The footnotes on this agency's survey are: ${[...surveyCodesPresent].sort().map((c) => `${c}, ${HHCAHPS_FOOTNOTE_DEFINITIONS[c] || 'see the CMS Home Health Data Dictionary'} (footnote ${c})`).join('; ')}. A footnote can also sit next to a published value, as a caveat on a real number, not only next to a missing one.`
    : 'CMS marks survey results with numbered footnotes when the numbers rest on few surveys or a short period; this agency\'s survey carries none in the current file.';

  // ── header / overview ──
  const facts = [];
  if (provider.ownership_type) {
    facts.push({ value: toTitleCase(provider.ownership_type), label: 'ownership' });
  }
  if (provider.certification_date) {
    facts.push({
      value: fmtCmsDate(provider.certification_date) || provider.certification_date,
      label: 'Medicare certification date on the provider record',
    });
  }
  if (provider.quality?.patient_care_star != null) {
    facts.push({ value: starDisplay(provider.quality.patient_care_star), label: 'Quality of Patient Care star rating' });
  }
  if (survey.summary_star != null) {
    facts.push({ value: starDisplay(survey.summary_star), label: 'HHCAHPS survey summary star rating' });
  }

  const offered = SERVICE_LABELS.filter(([key]) => provider.services?.[key]).map(([, label]) => label);
  const servicesLine = offered.length
    ? `Services this agency reports offering (CMS provider file): ${offered.join(', ')}.`
    : null;

  const releaseLabel = fmtIsoDate(meta.cmsReleaseDate);
  const pulledLabel = meta.pulledAt ? fmtIsoDate(meta.pulledAt) : null;
  const freshness =
    (releaseLabel ? `CMS release date: ${releaseLabel}. ` : '') +
    (pulledLabel ? `Data pulled from CMS on ${pulledLabel}. ` : '') +
    'Each section below shows its own reporting period, listed separately from the release date; periods differ by measure and are never blended.';

  const sameCity = context.sameCityProviders || [];
  const sameCityCount = context.sameCityCount != null ? context.sameCityCount : sameCity.length;
  const stateCount = context.stateProviderCount;
  const directoryText = stateCount
    ? `See all ${stateCount} ${stateName} home health agencies in the ${stateName} directory.`
    : `See the ${stateName} directory.`;
  const otherOptions = sameCity.length
    ? {
        intro: `Other home health agencies in ${city}: ${sameCity.map((p) => toTitleCase(p.name)).join(', ')}.`,
        directoryText,
      }
    : sameCityCount > 0
      ? {
          intro: `There ${sameCityCount === 1 ? 'is 1 other home health agency' : `are ${sameCityCount} other home health agencies`} in ${city}.`,
          directoryText,
        }
      : {
          intro: `${name} is the only home health agency in ${city}.`,
          directoryText,
        };

  const sourceText =
    `Source: CMS Home Health Care Compare (Provider Data Catalog), datasets Home Health Care Agencies (6jpm-sxkc), Patient Survey HHCAHPS (ccn4-8vby), National Data (97z8-de96), and Measure Date Range (c886-nwpj)` +
    (pulledLabel ? `, pulled ${pulledLabel}` : '') +
    (releaseLabel ? `. CMS release date: ${releaseLabel}` : '') +
    '. Each section shows its own reporting period; periods differ by measure family and are never blended. Comparisons use only CMS\'s published categorizations or national figures from the same dataset and period. This page carries no overall grade beyond the star ratings CMS itself publishes.';

  return {
    name,
    city,
    stateName,
    state: provider.state || '',
    county: '',
    address: provider.address ? toTitleCase(provider.address) : '',
    zip: provider.zip || '',
    phone: provider.phone || '',
    ccn: provider.ccn,
    scopeText: HH_SCOPE_TEXT.replace('for this CCN as a whole', `for CCN ${provider.ccn} as a whole`),
    facts,
    freshness,
    identityNote:
      'Identity, contact, and services: CMS Home Health Compare, Agencies file. This agency provides care in patients\' homes; it is not a facility with beds.',
    servicesLine,
    cards,
    spending,
    outcomeNote,
    process: { groups: processGroups },
    surveySection: { rows: surveyRows, sourceLine: surveySourceLine, footnoteDictionary: surveyFootnoteDictionary },
    questions: HH_QUESTIONS,
    notCovered: HH_NOT_COVERED,
    otherOptions,
    sourceText,
  };
}

// ── removed providers ───────────────────────────────────────────────────────

// Dated, neutral notice model for a provider that was in the previous CMS
// file but is not in the current one. Never a closure claim: absence from
// the file is all CMS tells us.
export function buildHomeHealthRemovedModel(record, meta = {}) {
  const name = toTitleCase(record.name || '');
  const city = toTitleCase(record.city || '');
  const noticeDate = fmtIsoDate(record.notice_date) || record.notice_date || '';
  const releaseLabel = fmtIsoDate(meta.cmsReleaseDate);
  return {
    name,
    city,
    state: record.state || '',
    stateName: stateLabel(record.state) || record.state || '',
    county: '',
    address: record.address ? toTitleCase(record.address) : '',
    zip: record.zip || '',
    phone: record.phone || '',
    ccn: record.ccn,
    noticeDate,
    heading: 'Not in the current CMS file',
    notice:
      `CMS's current Home Health file${releaseLabel ? ` (release date ${releaseLabel})` : ''} does not list ${name} under CCN ${record.ccn}. ` +
      `This page was kept because the agency appeared in an earlier CMS file; it was marked not in the current file on ${noticeDate}. ` +
      'Absence from the current file is all this notice records. It does not say the agency has closed, and it does not say it is still operating. ' +
      'For current information about this agency, contact the agency or your state health department.',
    facts: [
      record.address ? { label: 'Last published address', value: `${toTitleCase(record.address)}, ${city}, ${record.state} ${record.zip || ''}`.trim() } : null,
      record.phone ? { label: 'Last published phone', value: record.phone } : null,
      record.ownership_type ? { label: 'Ownership (last published)', value: toTitleCase(record.ownership_type) } : null,
      record.certification_date ? { label: 'Medicare certification date (provider record)', value: fmtCmsDate(record.certification_date) || record.certification_date } : null,
    ].filter(Boolean),
    sourceText:
      'Source: CMS Home Health Care Compare (Provider Data Catalog), Agencies file (6jpm-sxkc). Basic facts above are from the last CMS file that listed this provider.',
  };
}
