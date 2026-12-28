// IRF profile model — follows the LTACH v4.1 pattern
// (src/utils/ltachProfile.js, Dec 27, 2026).
//
// buildIrfProfileModel() turns one provider record from public/data/irf
// (general info + the full CMS Provider Data measure set, pivoted by
// scripts/build-postacute-data.js) plus the national figures and build
// meta into a plain-data model. Two renderers consume it:
//   - scripts/postacute-prerender.js (static HTML in the prerendered stub)
//   - src/components/IrfProfile.jsx (the live SPA page)
// so the crawled page and the rendered page carry the same content.
//
// Design rules (same as v4.1): every CMS field published for the provider
// is shown with matched national benchmarks and denominators; missing CMS
// values print CMS's own label, "Not Available", plus the footnote
// reason; footnote definitions are the CMS IRF QRP data dictionary
// definitions; the CMS release date, the pull date, and each measure's
// reporting period are shown separately; no overall grade.

import { toTitleCase, stateLabel } from './postAcute.js';
import {
  ltachNum,
  fmtPct,
  fmtSir,
  fmtCiLimit,
  fmtInt,
  fmtPredicted,
  fmtCmsDate,
  fmtIsoDate,
  fmtPeriod,
  footnoteCodes,
  measureMissing,
  LTACH_INFECTION_CAVEAT,
} from './ltachProfile.js';

// CMS IRF Quality Reporting Program footnote definitions (IRF QRP Data
// Dictionary). Lowercase sentence fragments, matching the LTACH style:
// they are printed after "Not Available — " and inside reason lists.
export const IRF_FOOTNOTE_DEFINITIONS = {
  1: 'the number of cases/patient stays is too small to report',
  2: 'data not available for this reporting period',
  3: 'results are based on a shorter time period than required',
  4: 'data suppressed by CMS for one or more quarters',
  5: 'data not submitted for this reporting period',
  6: 'the lower limit of the confidence interval cannot be calculated if the number of observed infections equals zero',
  7: 'results cannot be calculated for this reporting period',
  8: "this inpatient rehabilitation facility isn't required to submit quality data to Medicare because it's paid under a Medicare waiver program",
};

export const IRF_SCOPE_TEXT =
  'Scope: all results on this page are reported at the Medicare-provider level, for this CCN as a whole. CMS does not split these figures by campus, so where a provider number covers more than one campus, the figures combine them.';

export const IRF_DTC_DEFINITION =
  'Discharge to Community: the share of patients discharged to a community setting (home or self-care, with or without home health services) instead of another institution, based on Medicare claims. CMS counts a discharge toward this measure only when all three are true: the patient was discharged to a home or self-care setting, the patient was still alive 31 days after discharge, and the patient had no unplanned hospitalization during those 31 days. "Risk-standardized" means CMS adjusts for how sick each facility\'s patients were, so facilities can be compared fairly. It does not mean the adjusted figure is a raw count of patients who went home; the adjusted figure is the comparison number, the observed figure is this facility\'s raw result.';

export const IRF_PPR_DEFINITION =
  'Readmissions to any hospital within 30 days after discharge that CMS classifies as potentially preventable. "Potentially preventable" is a CMS claims definition, based on the diagnoses involved; it is not a judgment that any single readmission was someone\'s fault. "Risk-standardized" means CMS adjusts for how sick each facility\'s patients were, so facilities can be compared fairly.';

export const IRF_PPR_WITHIN_DEFINITION =
  'Transfers to a hospital during the rehabilitation stay itself, for reasons CMS classifies as potentially preventable. "Potentially preventable" is a CMS claims definition, based on the diagnoses involved; it is not a judgment that any single transfer was someone\'s fault. "Risk-standardized" means CMS adjusts for how sick each facility\'s patients were, so facilities can be compared fairly.';

export const IRF_SIR_DEFINITION =
  'A standardized infection ratio (SIR) compares the infections a facility reported with the number predicted for a facility of its size and patient mix. 1.0 means exactly as predicted. Below 1.0 means fewer infections than predicted; above 1.0 means more. CMS also publishes its own verdict against the national benchmark. Counts sit next to every ratio, so a SIR built on 1 infection does not read the same as one built on 40, and wide confidence intervals are shown, not hidden.';

export const IRF_FUNCTION_MISSING_NOTE =
  'If a measure in this section has no value for a facility, CMS marks it "Not Available" or attaches a footnote giving the reason. A missing value never means zero, and it never means the facility did well or badly.';

export const IRF_QUESTIONS = [
  'How many hours of therapy does a typical patient get each day, and which disciplines are included?',
  'What share of patients return to this facility from an acute hospital during their rehab stay?',
  'Who is in the building overnight if a patient gets worse, and how fast can they respond?',
  'How are families involved in goal-setting and discharge planning?',
  'What equipment or support is arranged before a patient goes home?',
  'Can the facility support dialysis, isolation, or wound care on site, if needed?',
];

export const IRF_NOT_COVERED =
  'IRF Compare does not publish on-site service lists (such as dialysis), staffing levels, inspection findings, or penalties for inpatient rehabilitation facilities. Those nursing-home datasets do not exist for this setting, and this page will not imply otherwise. Anything about this facility\'s specific services has to come from the facility itself; if it is ever listed here, it will be labeled as facility-reported and dated.';

function footnoteReasonText(measure) {
  const codes = footnoteCodes(measure);
  if (!codes.length) return null;
  const parts = codes.map((c) => {
    const def = IRF_FOOTNOTE_DEFINITIONS[c];
    return def ? `${def} (footnote ${c})` : `footnote ${c}`;
  });
  return parts.join('; ');
}

function missingModel(measure) {
  const reason = footnoteReasonText(measure);
  return {
    value: null,
    missingText: reason ? `Not Available — ${reason}` : 'Not Available',
    footnoteNote: reason,
  };
}

function verdictText(rawPerf) {
  if (!rawPerf) return null;
  const s = String(rawPerf).trim();
  if (!s || s === '-') return null;
  return `CMS: ${s.toLowerCase()}`;
}

function fmtFixed(n, digits) {
  return n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function missingNoteFor(codes, sectionLabel, caveatCodes = []) {
  const base = codes.length
    ? `Missing values in this section: when CMS publishes no number for a measure above, the page prints CMS's reason instead of a number. In the current CMS file, the reasons that appear for ${sectionLabel} are ${codes.map((c) => `${IRF_FOOTNOTE_DEFINITIONS[c] || 'see footnote'} (footnote ${c})`).join(', ')}. Where CMS publishes no value for a measure, its own label for the missing value is "Not Available." A missing number never means zero, and it never means the facility did well or badly.`
    : 'Missing values in this section: when CMS publishes no number for a measure above, the page prints CMS\'s reason instead of a number. Where CMS publishes no value for a measure, its own label for the missing value is "Not Available." A missing number never means zero, and it never means the facility did well or badly.';
  // Footnotes that occur in this family only next to published values
  // (in the current file, footnote 3 on the function measures) are
  // caveats on real numbers, not missing-value reasons; name them too so
  // the note accounts for every footnote the family carries.
  const extra = (caveatCodes || []).filter((c) => !codes.includes(c));
  if (!extra.length) return base;
  const caveatText = extra
    .map((c) => `${IRF_FOOTNOTE_DEFINITIONS[c] || 'see footnote'} (footnote ${c})`)
    .join(', ');
  return `${base} A footnote can also sit next to a published value in this section as a caveat on a real number: in the current CMS file, ${caveatText} appear${extra.length === 1 ? 's' : ''} that way for ${sectionLabel}.`;
}

// ── model ───────────────────────────────────────────────────────────────────

// meta:    { cmsReleaseDate, pulledAt, footnotesPresent, footnoteUsage, footnoteCaveats }
// context: { stateProviderCount, sameCityProviders: [{ccn, name}] }
export function buildIrfProfileModel(provider, national = {}, meta = {}, context = {}) {
  const M = provider.measures || {};
  const get = (code) => M[code] || null;
  const nat = (code) => (national && national[code] != null ? national[code] : null);

  const name = toTitleCase(provider.name || '');
  const city = toTitleCase(provider.city || '');
  const stateName = stateLabel(provider.state) || provider.state || '';

  // ── outcome cards ──
  function outcomeCard({ label, valueCode, ciLowCode, ciHighCode, perfCode, definition, measureLabel, explainerParts }) {
    const valueMeasure = get(valueCode);
    const period = fmtPeriod(valueMeasure);
    const sourceLine = period
      ? `Period: ${period} · CMS IRF Compare, claims-based measure ${measureLabel}`
      : `CMS IRF Compare, claims-based measure ${measureLabel}`;
    if (measureMissing(valueMeasure)) {
      return { label, ...missingModel(valueMeasure), verdict: null, ciText: null, explainer: null, definition, sourceLine };
    }
    const ciLow = ltachNum(get(ciLowCode)?.score);
    const ciHigh = ltachNum(get(ciHighCode)?.score);
    const ciText = ciLow != null && ciHigh != null
      ? `95% confidence interval: ${fmtFixed(ciLow, 1)}% to ${fmtFixed(ciHigh, 1)}%`
      : null;
    return {
      label,
      value: fmtPct(valueMeasure.score),
      missingText: null,
      footnoteNote: footnoteReasonText(valueMeasure),
      verdict: verdictText(get(perfCode)?.score),
      ciText,
      explainer: explainerParts ? explainerParts() : null,
      definition,
      sourceLine,
    };
  }

  const dtc = outcomeCard({
    label: 'Discharged to the community',
    valueCode: 'I_019_02_DTC_RS_RATE',
    ciLowCode: 'I_019_02_DTC_RS_RATE_2_5',
    ciHighCode: 'I_019_02_DTC_RS_RATE_97_5',
    perfCode: 'I_019_02_DTC_COMP_PERF',
    definition: IRF_DTC_DEFINITION,
    measureLabel: 'I019',
    explainerParts: () => {
      const obs = fmtPct(get('I_019_02_DTC_OBS_RATE')?.score);
      const num = fmtInt(get('I_019_02_DTC_NUMBER')?.score);
      const vol = fmtInt(get('I_019_02_DTC_VOLUME')?.score);
      const natObs = nat('I_019_02_DTC_NATL_OBS_RATE');
      const tail = obs && num && vol ? ` Observed rate ${obs} (${num} of ${vol} stays).` : obs ? ` Observed rate ${obs}.` : '';
      const natTail = natObs != null ? ` National observed rate ${fmtPct(String(natObs))}.` : '';
      return `Share of stays ending with the patient discharged home or to a community setting, risk-standardized by CMS.${tail}${natTail}`;
    },
  });

  const pprPd = outcomeCard({
    label: 'Potentially preventable readmissions within 30 days',
    valueCode: 'I_017_01_PPR_PD_RSRR',
    ciLowCode: 'I_017_01_PPR_PD_RSRR_2_5',
    ciHighCode: 'I_017_01_PPR_PD_RSRR_97_5',
    perfCode: 'I_017_01_PPR_PD_COMP_PERF',
    definition: IRF_PPR_DEFINITION,
    measureLabel: 'I017',
    explainerParts: () => {
      const obs = fmtPct(get('I_017_01_PPR_PD_OBS_RATE')?.score);
      const num = fmtInt(get('I_017_01_PPR_PD_OBS_READM')?.score);
      const vol = fmtInt(get('I_017_01_PPR_PD_VOLUME')?.score);
      const natObs = nat('I_017_01_PPR_PD_NATL_OBS_RATE');
      const tail = obs && num && vol ? ` Observed rate ${obs} (${num} readmissions out of ${vol} stays).` : obs ? ` Observed rate ${obs}.` : '';
      const natTail = natObs != null ? ` National observed rate ${fmtPct(String(natObs))}.` : '';
      return `Risk-standardized rate; lower is better.${tail}${natTail}`;
    },
  });

  const pprWi = outcomeCard({
    label: 'Potentially preventable readmissions during the stay',
    valueCode: 'I_018_01_PPR_WI_RSRR',
    ciLowCode: 'I_018_01_PPR_WI_RSRR_2_5',
    ciHighCode: 'I_018_01_PPR_WI_RSRR_97_5',
    perfCode: 'I_018_01_PPR_WI_COMP_PERF',
    definition: IRF_PPR_WITHIN_DEFINITION,
    measureLabel: 'I018',
    explainerParts: () => {
      const obs = fmtPct(get('I_018_01_PPR_WI_OBS_RATE')?.score);
      const num = fmtInt(get('I_018_01_PPR_WI_OBS_READM')?.score);
      const vol = fmtInt(get('I_018_01_PPR_WI_VOLUME')?.score);
      const natObs = nat('I_018_01_PPR_WI_NATL_OBS_RATE');
      const tail = obs && num && vol ? ` Observed rate ${obs} (${num} readmissions out of ${vol} stays).` : obs ? ` Observed rate ${obs}.` : '';
      const natTail = natObs != null ? ` National observed rate ${fmtPct(String(natObs))}.` : '';
      return `Risk-standardized rate; lower is better.${tail}${natTail}`;
    },
  });

  // ── Medicare spending (expandable) ──
  const mspbMeasure = get('I_020_01_MSPB_SCORE');
  let spending = null;
  if (!measureMissing(mspbMeasure)) {
    const natScore = nat('I_020_01_NATL_MSPB_SCORE');
    const period = fmtPeriod(mspbMeasure);
    spending = {
      score: fmtSir(mspbMeasure.score),
      nationalText: natScore != null ? `National figure: ${fmtFixed(Number(natScore), 2)} (same period)` : null,
      episodes: fmtInt(get('I_020_01_MSPB_NUMB')?.score),
      explainer:
        'The Medicare Spending Per Beneficiary ratio compares what Medicare paid for care during and after stays here with the national median facility. 1.00 is the national median. This is a cost pattern, not a quality grade; it is shown for context only.',
      sourceLine: period ? `Period: ${period} · CMS IRF Compare, measure I020` : 'CMS IRF Compare, measure I020',
    };
  } else if (mspbMeasure) {
    spending = { missingText: missingModel(mspbMeasure).missingText, score: null };
  }

  // ── outcome missing-value note (reasons computed from the current file) ──
  const outcomeCodes = (meta.footnoteUsage && meta.footnoteUsage.outcomes) || [];
  const outcomeNote = outcomeCodes.length
    ? `If CMS publishes no rate for an outcome like these, the card prints the reason instead of a number. In the current CMS file, the reasons that appear for outcomes like these are ${outcomeCodes.map((c) => `${IRF_FOOTNOTE_DEFINITIONS[c] || 'see footnote'} (footnote ${c})`).join(' and ')}. A missing number never means zero.`
    : 'If CMS publishes no rate for an outcome like these, the card prints the reason instead of a number. A missing number never means zero.';

  // ── infections ──
  const infectionDefs = [
    { prefix: 'I_006', label: 'Urinary tract infections from catheters (CAUTI)', daysLabel: 'catheter days' },
    { prefix: 'I_015', label: 'C. difficile intestinal infections (CDI)', daysLabel: 'patient days' },
  ];
  const infectionRows = infectionDefs.map(({ prefix, label, daysLabel }) => {
    const sir = get(`${prefix}_01_SIR`);
    if (measureMissing(sir)) {
      return { label, ...missingModel(sir), countsText: null, verdictLine: null };
    }
    const num = fmtInt(get(`${prefix}_01_NUMERATOR`)?.score);
    const pred = fmtPredicted(get(`${prefix}_01_ELIGCASES`)?.score);
    const days = fmtInt(get(`${prefix}_01_DOPC_DAYS`)?.score);
    const countsText = num != null && pred != null && days != null
      ? `${num} infection${num === '1' ? '' : 's'} · ${pred} predicted · ${days} ${daysLabel}`
      : null;
    const perf = verdictText(get(`${prefix}_01_COMP_PERF`)?.score);
    const ciLow = fmtCiLimit(get(`${prefix}_01_CI_LOWER`)?.score);
    const ciHigh = fmtCiLimit(get(`${prefix}_01_CI_UPPER`)?.score);
    const verdictLine = [perf, ciLow != null && ciHigh != null ? `95% CI ${ciLow} to ${ciHigh}` : null]
      .filter(Boolean)
      .join(' · ') || null;
    return {
      label,
      value: fmtSir(sir.score),
      missingText: null,
      footnoteNote: footnoteReasonText(sir),
      countsText,
      verdictLine,
    };
  });
  const infectionPeriod = fmtPeriod(get('I_006_01_SIR'));
  const infections = {
    definition: IRF_SIR_DEFINITION,
    rows: infectionRows,
    sourceLine: infectionPeriod
      ? `Period: ${infectionPeriod} · Reported by the facility to the National Healthcare Safety Network (NHSN) · Measures I006, I015`
      : 'Reported by the facility to the National Healthcare Safety Network (NHSN) · Measures I006, I015',
    caveat: LTACH_INFECTION_CAVEAT,
  };

  // ── function and safety rows ──
  function rateRow({ label, rateCode, numCode, denomCode, unit = 'stays', nationalCode, nationalLabel, adjCode, measureLabel }) {
    const rate = get(rateCode);
    if (measureMissing(rate)) {
      return { label, ...missingModel(rate), sub: null, sourceLine: null };
    }
    const num = fmtInt(get(numCode)?.score);
    const den = fmtInt(get(denomCode)?.score);
    const adj = adjCode ? fmtPct(get(adjCode)?.score) : null;
    const subParts = [];
    if (num != null && den != null) subParts.push(`${num} of ${den} ${unit}`);
    if (adj) subParts.push(`adjusted rate ${adj}`);
    const period = fmtPeriod(rate);
    const natVal = nationalCode ? nat(nationalCode) : null;
    const sourceParts = [];
    if (natVal != null) sourceParts.push(`${nationalLabel || 'National'}: ${fmtPct(String(natVal))} (same period)`);
    if (period) sourceParts.push(`Period: ${period}`);
    if (measureLabel) sourceParts.push(`Measure ${measureLabel}`);
    return {
      label,
      value: fmtPct(rate.score),
      missingText: null,
      footnoteNote: footnoteReasonText(rate),
      sub: subParts.join(' · ') || null,
      sourceLine: sourceParts.join(' · ') || null,
    };
  }

  const functionRows = [
    rateRow({
      label: 'Discharge Function Score: at or above the expected ability to care for themselves and move at discharge',
      rateCode: 'I_026_01_OBS_RATE',
      numCode: 'I_026_01_NUMERATOR',
      denomCode: 'I_026_01_DENOMINATOR',
      nationalCode: 'I_026_01_NATL_OBS_RATE',
      measureLabel: 'I026',
    }),
    rateRow({
      label: 'Self-care improvement at or above the expected level at discharge',
      rateCode: 'I_011_05_OBS_RATE',
      numCode: 'I_011_05_NUMERATOR',
      denomCode: 'I_011_05_DENOMINATOR',
      nationalCode: 'I_011_05_NATL_OBS_RATE',
      measureLabel: 'I011',
    }),
    rateRow({
      label: 'Mobility improvement at or above the expected level at discharge',
      rateCode: 'I_012_06_OBS_RATE',
      numCode: 'I_012_06_NUMERATOR',
      denomCode: 'I_012_06_DENOMINATOR',
      nationalCode: 'I_012_06_NATL_OBS_RATE',
      measureLabel: 'I012',
    }),
    rateRow({
      label: 'Falls with major injury',
      rateCode: 'I_013_01_OBS_RATE',
      numCode: 'I_013_01_NUMERATOR',
      denomCode: 'I_013_01_DENOMINATOR',
      nationalCode: 'I_013_01_NATL_OBS_RATE',
      measureLabel: 'I013',
    }),
    rateRow({
      label: 'Pressure ulcers or injuries that are new or worsened',
      rateCode: 'I_022_01_OBS_RATE',
      numCode: 'I_022_01_NUMERATOR',
      denomCode: 'I_022_01_DENOMINATOR',
      nationalCode: 'I_022_01_NATL_OBS_RATE',
      nationalLabel: 'National observed',
      adjCode: 'I_022_01_ADJ_RATE',
      measureLabel: 'I022',
    }),
  ];
  if (functionRows[4].value) {
    functionRows[4].sub = [functionRows[4].sub, `observed rate ${functionRows[4].value}`].filter(Boolean).join(' · ');
  }

  // ── handoffs ──
  function handoffRow({ label, rateCode, numCode, denomCode, unit, nationalCode, measureLabel }) {
    const rate = get(rateCode);
    const period = fmtPeriod(rate);
    const sourceParts = [`Measure ${measureLabel}`];
    if (period) sourceParts.push(period);
    if (measureMissing(rate)) {
      return { label, ...missingModel(rate), sub: null, sourceLine: sourceParts.join(' · ') };
    }
    const num = fmtInt(get(numCode)?.score);
    const den = fmtInt(get(denomCode)?.score);
    const natVal = nationalCode ? nat(nationalCode) : null;
    return {
      label,
      value: fmtPct(rate.score),
      missingText: null,
      footnoteNote: footnoteReasonText(rate),
      sub: num != null && den != null ? `${num} of ${den} ${unit}` : null,
      nationalText: natVal != null ? `National: ${fmtPct(String(natVal))}` : null,
      sourceLine: sourceParts.join(' · '),
    };
  }

  const handoffRows = [
    handoffRow({ label: 'Medication review completed, with follow-up on problems found', rateCode: 'I_021_01_OBS_RATE', numCode: 'I_021_01_NUMERATOR', denomCode: 'I_021_01_DENOMINATOR', unit: 'stays', nationalCode: 'I_021_01_NATL_OBS_RATE', measureLabel: 'I021' }),
    handoffRow({ label: 'Current medication list sent to the next care setting', rateCode: 'I_024_01_OBS_RATE', numCode: 'I_024_01_NUMERATOR', denomCode: 'I_024_01_DENOMINATOR', unit: 'stays', nationalCode: 'I_024_01_NATL_OBS_RATE', measureLabel: 'I024' }),
    handoffRow({ label: 'Current medication list given to the patient or family at discharge', rateCode: 'I_025_02_OBS_RATE', numCode: 'I_025_02_NUMERATOR', denomCode: 'I_025_02_DENOMINATOR', unit: 'stays', nationalCode: 'I_025_02_NATL_OBS_RATE', measureLabel: 'I025' }),
    handoffRow({ label: 'Health care staff who got a flu shot this season', rateCode: 'I_016_01_OBS_RATE', numCode: 'I_016_01_NUMERATOR', denomCode: 'I_016_01_DENOMINATOR', unit: 'staff', nationalCode: 'I_016_01_NATL_OBS_RATE', measureLabel: 'I016' }),
  ];
  for (const row of handoffRows) {
    if (row.nationalText) row.sourceLine = `${row.nationalText} · ${row.sourceLine}`;
    delete row.nationalText;
  }

  const handoffMissingNote = missingNoteFor(
    (meta.footnoteUsage && meta.footnoteUsage.handoffs) || [],
    'handoffs like these',
    (meta.footnoteCaveats && meta.footnoteCaveats.handoffs) || []
  );
  const functionMissingNote = missingNoteFor(
    (meta.footnoteUsage && meta.footnoteUsage.function) || [],
    'function and safety measures like these',
    (meta.footnoteCaveats && meta.footnoteCaveats.function) || []
  );

  // ── footnote dictionary paragraph ──
  const present = meta.footnotesPresent || [];
  const allCodes = Object.keys(IRF_FOOTNOTE_DEFINITIONS);
  const absent = allCodes.filter((c) => !present.includes(c));
  const dictParts = allCodes.map(
    (c) => `${c}, ${IRF_FOOTNOTE_DEFINITIONS[c]}${c === '4' ? ' (the only footnote that means a result was suppressed)' : ''}`
  );
  const footnoteDictionary =
    `CMS marks these cases with numbered footnotes. The CMS data dictionary defines all eight, and this page can print any of them: ${dictParts.join('; ')}. ` +
    (absent.length
      ? `Not every footnote appears in every release: in the current file, footnote${absent.length === 1 ? '' : 's'} ${absent.join(' and ')} do${absent.length === 1 ? 'es' : ''} not appear. `
      : 'Every one of the eight footnotes appears somewhere in the current file. ') +
    'A measure can carry two footnotes at once (combined footnotes), and a footnote can also sit next to a published value, as a caveat on a real number, not only next to a missing one.';

  // ── header / overview ──
  const facts = [];
  if (provider.ownership_type) {
    facts.push({ value: toTitleCase(provider.ownership_type), label: 'ownership' });
  }
  if (provider.certification_date) {
    facts.push({
      value: fmtCmsDate(provider.certification_date) || provider.certification_date,
      label: "Medicare certification date on the provider record (not necessarily this campus's opening date)",
    });
  }
  if (provider.cms_region) {
    facts.push({ value: `CMS Region ${provider.cms_region}`, label: '' });
  }
  if (provider.county) {
    facts.push({ value: toTitleCase(provider.county), label: 'county' });
  }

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
    ? `See all ${stateCount} ${stateName} inpatient rehab facilities in the ${stateName} directory.`
    : `See the ${stateName} directory.`;
  const otherOptions = sameCity.length
    ? {
        intro: `Other inpatient rehab facilities in ${city}: ${sameCity.map((p) => toTitleCase(p.name)).join(', ')}.`,
        directoryText,
      }
    : sameCityCount > 0
      ? {
          intro: `There ${sameCityCount === 1 ? 'is 1 other inpatient rehab facility' : `are ${sameCityCount} other inpatient rehab facilities`} in ${city}.`,
          directoryText,
        }
      : {
          intro: `${name} is the only inpatient rehab facility in ${city}.`,
          directoryText,
        };

  const sourceText =
    `Source: CMS Inpatient Rehabilitation Facility Compare (Provider Data Catalog), datasets Inpatient Rehabilitation Facility General Information (7t8x-u3ir), Provider Data (v9e4-nwhh), and National Data (nasn-k89k)` +
    (pulledLabel ? `, pulled ${pulledLabel}` : '') +
    (releaseLabel ? `. CMS release date: ${releaseLabel}` : '') +
    '. Each section shows its own reporting period; periods differ by measure family and are never blended. Comparisons use only CMS\'s published verdicts or national figures from the same dataset and period. This page carries no overall grade. It does not include inspection history, because CMS does not publish nursing-home-style inspections for inpatient rehabilitation facilities.';

  return {
    name,
    city,
    stateName,
    state: provider.state || '',
    county: provider.county ? toTitleCase(provider.county) : '',
    address: provider.address ? toTitleCase(provider.address) : '',
    zip: provider.zip || '',
    phone: provider.phone || '',
    ccn: provider.ccn,
    scopeText: IRF_SCOPE_TEXT.replace('for this CCN as a whole', `for CCN ${provider.ccn} as a whole`),
    facts,
    freshness,
    identityNote:
      'Identity and contact: CMS IRF Compare, General Information file. This facility provides intensive inpatient rehabilitation after illness, injury, or surgery, with therapy aimed at returning patients to their home and community.',
    cards: [dtc, pprPd, pprWi],
    spending,
    outcomeNote,
    infections,
    functionSection: { rows: functionRows, missingNote: functionMissingNote },
    handoffs: { rows: handoffRows, missingNote: handoffMissingNote, footnoteDictionary },
    questions: IRF_QUESTIONS,
    notCovered: IRF_NOT_COVERED,
    otherOptions,
    sourceText,
  };
}

// ── removed providers ───────────────────────────────────────────────────────

// Dated, neutral notice model for a provider that was in the previous CMS
// file but is not in the current one. Never a closure claim: absence from
// the file is all CMS tells us.
export function buildIrfRemovedModel(record, meta = {}) {
  const name = toTitleCase(record.name || '');
  const city = toTitleCase(record.city || '');
  const noticeDate = fmtIsoDate(record.notice_date) || record.notice_date || '';
  const releaseLabel = fmtIsoDate(meta.cmsReleaseDate);
  return {
    name,
    city,
    state: record.state || '',
    stateName: stateLabel(record.state) || record.state || '',
    county: record.county ? toTitleCase(record.county) : '',
    address: record.address ? toTitleCase(record.address) : '',
    zip: record.zip || '',
    phone: record.phone || '',
    ccn: record.ccn,
    noticeDate,
    heading: 'Not in the current CMS file',
    notice:
      `CMS's current Inpatient Rehabilitation Facility file${releaseLabel ? ` (release date ${releaseLabel})` : ''} does not list ${name} under CCN ${record.ccn}. ` +
      `This page was kept because the facility appeared in an earlier CMS file; it was marked not in the current file on ${noticeDate}. ` +
      'Absence from the current file is all this notice records. It does not say the facility has closed, and it does not say it is still operating. ' +
      'For current information about this facility, contact the facility or your state health department.',
    facts: [
      record.address ? { label: 'Last published address', value: `${toTitleCase(record.address)}, ${city}, ${record.state} ${record.zip || ''}`.trim() } : null,
      record.phone ? { label: 'Last published phone', value: record.phone } : null,
      record.ownership_type ? { label: 'Ownership (last published)', value: toTitleCase(record.ownership_type) } : null,
      record.certification_date ? { label: 'Medicare certification date (provider record)', value: fmtCmsDate(record.certification_date) || record.certification_date } : null,
      record.county ? { label: 'County (last published)', value: toTitleCase(record.county) } : null,
    ].filter(Boolean),
    sourceText:
      'Source: CMS Inpatient Rehabilitation Facility Compare (Provider Data Catalog), General Information file (7t8x-u3ir). Basic facts above are from the last CMS file that listed this provider.',
  };
}
