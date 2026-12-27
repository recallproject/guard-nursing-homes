// LTACH (LTCH) profile model — the v4.1 design (Dec 27, 2026).
//
// buildLtachProfileModel() turns one provider record from
// public/data/ltach (general info + the full CMS Provider Data measure set,
// pivoted by scripts/build-postacute-data.js) plus the national figures and
// build meta into a plain-data model. Two renderers consume it:
//   - scripts/postacute-prerender.js (static HTML in the prerendered stub)
//   - src/components/LtachProfile.jsx (the live SPA page)
// so the crawled page and the rendered page carry the same content.
//
// Design rules baked in here (v4.1, Dot + GrokBot reviews):
//   - Every CMS field published for the provider is shown, with matched
//     national benchmarks and denominators.
//   - Missing CMS values print CMS's own label, "Not Available", plus the
//     footnote reason. A missing number never reads as zero.
//   - Footnote definitions are the CMS LTCH data dictionary definitions.
//   - Beds and certification date are labeled as CMS provider-level facts.
//   - The CMS release date, the pull date, and each measure's reporting
//     period are shown separately; periods are never blended.
//   - No overall grade; comparisons use only CMS's published verdicts or
//     national figures from the same dataset and period.

import { toTitleCase, stateLabel } from './postAcute.js';

export const LTACH_FOOTNOTE_DEFINITIONS = {
  1: 'the number of cases/patient stays is too small to report',
  2: 'data not available for this reporting period',
  3: 'results are based on a shorter time period than required',
  4: 'data suppressed by CMS for one or more quarters',
  5: 'data not submitted for this reporting period',
  6: 'the lower limit of the confidence interval cannot be calculated if the number of observed infections equals zero',
  7: 'results cannot be calculated for this reporting period',
  8: "this long-term care hospital isn't required to submit quality data to Medicare because it's paid under a Medicare waiver program",
};

export const LTACH_SCOPE_TEXT =
  'Scope: all results on this page are reported at the Medicare-provider level, for this CCN as a whole. CMS does not split these figures by campus, so where a provider number covers more than one campus, the figures combine them.';

export const LTACH_DTC_DEFINITION =
  'A stay counts only if the patient was a Medicare fee-for-service patient discharged to a community setting (home or self-care, with or without home health services), was still alive 31 days after discharge, and had no unplanned readmission to an acute care hospital or another long-term care hospital during those 31 days. "Risk-standardized" means CMS adjusts for how sick each hospital\'s patients were, so hospitals can be compared fairly. It does not mean the adjusted figure is a raw count of patients who went home; the adjusted figure is the comparison number, the observed figure is this hospital\'s raw result.';

export const LTACH_PPR_DEFINITION =
  'Readmissions to any hospital within 30 days after discharge that CMS classifies as potentially preventable. "Potentially preventable" is a CMS claims definition, based on the diagnoses involved; it is not a judgment that any single readmission was someone\'s fault. "Risk-standardized" means CMS adjusts for how sick each hospital\'s patients were, so hospitals can be compared fairly.';

export const LTACH_SIR_DEFINITION =
  'A standardized infection ratio (SIR) compares the infections a hospital reported with the number predicted for a hospital of its size and patient mix. 1.0 means exactly as predicted. Below 1.0 means fewer infections than predicted; above 1.0 means more. CMS also publishes its own verdict against the national benchmark. Counts sit next to every ratio, so a SIR built on 1 infection does not read the same as one built on 40, and wide confidence intervals are shown, not hidden.';

export const LTACH_MOBILITY_DEFINITION =
  'This measure covers only patients who required invasive mechanical ventilation at admission, the population this score was built for. It tracks how much their ability to move (rolling in bed, sitting up, standing, walking) improved between admission and discharge. It does not describe patients who did not require invasive mechanical ventilation at admission, and the score is never shown as a hospital-wide figure.';

export const LTACH_INFECTION_CAVEAT =
  'A CMS footnote can also appear next to a published ratio like these. It can mean the figure rests on a shorter reporting period than required, or that data for one or more quarters was suppressed, even though a number is printed. A footnote beside a number is a caveat on that number, not a missing value.';

export const LTACH_RECOVERY_MISSING_NOTE =
  'If a measure in this section has no value for a hospital, CMS marks it "Not Available" or attaches a footnote giving the reason. A missing value never means zero, and it never means the hospital did well or badly.';

export const LTACH_QUESTIONS = [
  'How do you approach ventilator weaning, and how often are breathing trials done?',
  'What therapy (physical, occupational, speech) does a typical patient get each day?',
  'Who is in the building overnight if a patient gets worse, and how fast can they respond?',
  'How are families updated, and who is the main contact for discharge planning?',
  'Where do patients usually go at discharge, and what would make you transfer a patient back to an acute hospital?',
  'Can the hospital support dialysis, isolation, or wound care on site, if needed?',
];

export const LTACH_NOT_COVERED =
  'LTCH Compare does not publish on-site service lists (such as dialysis), staffing levels, inspection findings, or penalties for LTACHs. Those nursing-home datasets do not exist for this setting, and this page will not imply otherwise. Anything about this hospital\'s specific services has to come from the hospital itself; if it is ever listed here, it will be labeled as hospital-reported and dated.';

// ── formatting helpers ──────────────────────────────────────────────────────

export function ltachNum(raw) {
  if (raw == null) return null;
  const n = Number(String(raw).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function fmtFixed(n, digits) {
  return n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function fmtPct(raw, digits = 1) {
  const n = ltachNum(raw);
  return n == null ? null : `${fmtFixed(n, digits)}%`;
}

export function fmtSir(raw) {
  const n = ltachNum(raw);
  return n == null ? null : fmtFixed(n, 2);
}

// Confidence limits: CMS prints very small limits to 3 decimals (the
// C. difficile lower limit is 0.004, not 0.00); everything else is 2.
export function fmtCiLimit(raw) {
  const n = ltachNum(raw);
  if (n == null) return null;
  if (n > 0 && n < 0.01) return fmtFixed(n, 3);
  return fmtFixed(n, 2);
}

export function fmtInt(raw) {
  const n = ltachNum(raw);
  return n == null ? null : Math.round(n).toLocaleString('en-US');
}

export function fmtPredicted(raw) {
  const n = ltachNum(raw);
  return n == null ? null : fmtFixed(n, 1);
}

export function fmtSigned(raw) {
  const n = ltachNum(raw);
  if (n == null) return null;
  const body = fmtFixed(Math.abs(n), 1);
  return n > 0 ? `+${body}` : n < 0 ? `-${body}` : body;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "10/01/2023" → "Oct 1, 2023"
export function fmtCmsDate(raw) {
  if (!raw) return null;
  const m = String(raw).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return String(raw);
  return `${MONTHS[Number(m[1]) - 1]} ${Number(m[2])}, ${m[3]}`;
}

// "2026-12-16" → "Dec 16, 2026"
export function fmtIsoDate(raw) {
  if (!raw) return null;
  const m = String(raw).slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`;
}

export function fmtPeriod(measure) {
  if (!measure || !measure.start || !measure.end) return null;
  return `${fmtCmsDate(measure.start)} to ${fmtCmsDate(measure.end)}`;
}

export function footnoteCodes(measure) {
  if (!measure || !measure.footnote) return [];
  return String(measure.footnote).split(',').map((s) => s.trim()).filter(Boolean);
}

export function footnoteReasonText(measure) {
  const codes = footnoteCodes(measure);
  if (!codes.length) return null;
  const parts = codes.map((c) => {
    const def = LTACH_FOOTNOTE_DEFINITIONS[c];
    return def ? `${def} (footnote ${c})` : `footnote ${c}`;
  });
  return parts.join('; ');
}

// A measure value is missing when CMS published no score for it. CMS's own
// label for the missing value is "Not Available".
export function measureMissing(measure) {
  return !measure || measure.score == null || measure.score === '' || /^not available$/i.test(String(measure.score));
}

function verdictText(rawPerf) {
  if (!rawPerf) return null;
  const s = String(rawPerf).trim();
  if (!s || s === '-') return null;
  return `CMS: ${s.toLowerCase()}`;
}

function missingModel(measure) {
  const reason = footnoteReasonText(measure);
  return {
    value: null,
    missingText: reason ? `Not Available — ${reason}` : 'Not Available',
    footnoteNote: reason,
  };
}

// ── model ───────────────────────────────────────────────────────────────────

// meta:    { cmsReleaseDate, pulledAt, footnotesPresent, footnoteUsage }
// context: { stateProviderCount, sameCityProviders: [{ccn, name}] }
export function buildLtachProfileModel(provider, national = {}, meta = {}, context = {}) {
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
      ? `Period: ${period} · CMS LTCH Compare, claims-based measure ${measureLabel}`
      : `CMS LTCH Compare, claims-based measure ${measureLabel}`;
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
    valueCode: 'L_018_02_DTC_RS_RATE',
    ciLowCode: 'L_018_02_DTC_RS_RATE_2_5',
    ciHighCode: 'L_018_02_DTC_RS_RATE_97_5',
    perfCode: 'L_018_02_DTC_COMP_PERF',
    definition: LTACH_DTC_DEFINITION,
    measureLabel: 'L018',
    explainerParts: () => {
      const obs = fmtPct(get('L_018_02_DTC_OBS_RATE')?.score);
      const num = fmtInt(get('L_018_02_DTC_NUMBER')?.score);
      const vol = fmtInt(get('L_018_02_DTC_VOLUME')?.score);
      const tail = obs && num && vol ? ` Observed rate ${obs} (${num} of ${vol} stays).` : obs ? ` Observed rate ${obs}.` : '';
      return `Share of stays ending with the patient discharged home or to a community setting, risk-standardized by CMS.${tail}`;
    },
  });

  const ppr = outcomeCard({
    label: 'Potentially preventable readmissions within 30 days',
    valueCode: 'L_017_01_PPR_PD_RSRR',
    ciLowCode: 'L_017_01_PPR_PD_RSRR_2_5',
    ciHighCode: 'L_017_01_PPR_PD_RSRR_97_5',
    perfCode: 'L_017_01_PPR_PD_COMP_PERF',
    definition: LTACH_PPR_DEFINITION,
    measureLabel: 'L017',
    explainerParts: () => {
      const obs = fmtPct(get('L_017_01_PPR_PD_OBS_RATE')?.score);
      const num = fmtInt(get('L_017_01_PPR_PD_OBS_READM')?.score);
      const vol = fmtInt(get('L_017_01_PPR_PD_VOLUME')?.score);
      const tail = obs && num && vol ? ` Observed rate ${obs} (${num} readmissions out of ${vol} stays).` : obs ? ` Observed rate ${obs}.` : '';
      return `Risk-standardized rate; lower is better.${tail}`;
    },
  });

  // ── Medicare spending (expandable) ──
  const mspbMeasure = get('L_019_01_MSPB_SCORE');
  let spending = null;
  if (!measureMissing(mspbMeasure)) {
    const natScore = nat('L_019_01_NATL_MSPB_SCORE');
    const period = fmtPeriod(mspbMeasure);
    spending = {
      score: fmtSir(mspbMeasure.score),
      nationalText: natScore != null ? `National figure: ${fmtFixed(Number(natScore), 2)} (same period)` : null,
      episodes: fmtInt(get('L_019_01_MSPB_NUMB')?.score),
      explainer:
        'The Medicare Spending Per Beneficiary ratio compares what Medicare paid for care during and after stays here with the national median hospital. 1.00 is the national median. This is a cost pattern, not a quality grade; it is shown for context only.',
      sourceLine: period ? `Period: ${period} · CMS LTCH Compare, measure L019` : 'CMS LTCH Compare, measure L019',
    };
  } else if (mspbMeasure) {
    spending = { missingText: missingModel(mspbMeasure).missingText, score: null };
  }

  // ── outcome missing-value note (reasons computed from the current file) ──
  const outcomeCodes = (meta.footnoteUsage && meta.footnoteUsage.outcomes) || [];
  const outcomeNote = outcomeCodes.length
    ? `If CMS publishes no rate for an outcome like these, the card prints the reason instead of a number. In the current CMS file, the reasons that appear for outcomes like these are ${outcomeCodes.map((c) => `${LTACH_FOOTNOTE_DEFINITIONS[c] || 'see footnote'} (footnote ${c})`).join(' and ')}. A missing number never means zero.`
    : 'If CMS publishes no rate for an outcome like these, the card prints the reason instead of a number. A missing number never means zero.';

  // ── infections ──
  const infectionDefs = [
    { prefix: 'L_006', label: 'Urinary tract infections from catheters (CAUTI)', daysLabel: 'catheter days' },
    { prefix: 'L_007', label: 'Bloodstream infections from central lines (CLABSI)', daysLabel: 'line days' },
    { prefix: 'L_014', label: 'C. difficile intestinal infections', daysLabel: 'patient days' },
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
  const infectionPeriod = fmtPeriod(get('L_006_01_SIR'));
  const infections = {
    definition: LTACH_SIR_DEFINITION,
    rows: infectionRows,
    sourceLine: infectionPeriod
      ? `Period: ${infectionPeriod} · Reported by the hospital to the National Healthcare Safety Network (NHSN) · Measures L006, L007, L014`
      : 'Reported by the hospital to the National Healthcare Safety Network (NHSN) · Measures L006, L007, L014',
    caveat: LTACH_INFECTION_CAVEAT,
  };

  // ── recovery rows ──
  function rateRow({ label, rateCode, numCode, denomCode, unit = 'stays', nationalCode, nationalLabel, adjCode, valueFromObs = true }) {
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
    return {
      label,
      value: fmtPct(rate.score),
      missingText: null,
      footnoteNote: footnoteReasonText(rate),
      sub: subParts.join(' · ') || null,
      sourceLine: sourceParts.join(' · ') || null,
      valueFromObs,
    };
  }

  // Mobility (L011.06; fall back to the retired L011.05 codes on older files)
  const mobPrefix = M['L_011_06_ADJ_CHG_MOBL_SCORE'] ? 'L_011_06' : 'L_011_05';
  const mobMeasure = get(`${mobPrefix}_ADJ_CHG_MOBL_SCORE`);
  let mobility;
  if (measureMissing(mobMeasure)) {
    mobility = { heading: 'Change in mobility, patients on a ventilator', ...missingModel(mobMeasure), sub: null, definition: LTACH_MOBILITY_DEFINITION, sourceLine: null };
  } else {
    const obs = fmtSigned(get(`${mobPrefix}_OBS_CHG_MOBL_SCORE`)?.score);
    const den = fmtInt(get(`${mobPrefix}_DENOMINATOR`)?.score);
    const period = fmtPeriod(mobMeasure);
    mobility = {
      heading: 'Change in mobility, patients on a ventilator',
      value: fmtSigned(mobMeasure.score),
      missingText: null,
      footnoteNote: footnoteReasonText(mobMeasure),
      sub: [obs ? `Observed change ${obs}` : null, den ? `based on ${den} stays` : null].filter(Boolean).join(' · ') || null,
      definition: LTACH_MOBILITY_DEFINITION,
      sourceLine: period ? `Period: ${period} · Measure ${mobPrefix === 'L_011_06' ? 'L011.06' : 'L011.05'}` : null,
    };
  }

  const vent = rateRow({
    label: 'Observed share successfully weaned during the stay',
    rateCode: 'L_023_03_OBS_RATE',
    numCode: 'L_023_03_NUMERATOR',
    denomCode: 'L_023_03_DENOMINATOR',
    unit: 'patients',
    nationalCode: 'L_023_03_NATL_OBS_RATE',
    nationalLabel: 'National observed rate',
    adjCode: 'L_023_03_ADJ_RATE',
  });
  vent.heading = 'Ventilator liberation (weaning)';
  vent.sourceLine = [vent.sourceLine, 'Measure L023'].filter(Boolean).join(' · ') || 'Measure L023';

  // Breathing trials (L022, two components with different denominators)
  const sbt1 = get('L_022_02_OBS_RATE_C1');
  const sbt2 = get('L_022_02_OBS_RATE_C2');
  const sbtRows = [];
  if (measureMissing(sbt1)) {
    sbtRows.push({ label: 'Assessed for readiness for a spontaneous breathing trial by day 2', ...missingModel(sbt1), sub: null });
  } else {
    const n = fmtInt(get('L_022_02_NUMERATOR_C1')?.score);
    const d = fmtInt(get('L_022_02_DENOMINATOR_C1')?.score);
    sbtRows.push({
      label: 'Assessed for readiness for a spontaneous breathing trial by day 2',
      value: fmtPct(sbt1.score),
      missingText: null,
      footnoteNote: footnoteReasonText(sbt1),
      sub: n && d ? `${n} of ${d} patients on a ventilator` : null,
    });
  }
  if (measureMissing(sbt2)) {
    sbtRows.push({ label: 'Received a spontaneous breathing trial by day 2', ...missingModel(sbt2), sub: null });
  } else {
    const n = fmtInt(get('L_022_02_NUMERATOR_C2')?.score);
    const d = fmtInt(get('L_022_02_DENOMINATOR_C2')?.score);
    sbtRows.push({
      label: 'Received a spontaneous breathing trial by day 2',
      value: fmtPct(sbt2.score),
      missingText: null,
      footnoteNote: footnoteReasonText(sbt2),
      sub: n && d ? `${n} of ${d} patients who were ready for a trial` : null,
    });
  }
  const sbtN1 = fmtInt(get('L_022_02_NUMERATOR_C1')?.score);
  const sbtD1 = fmtInt(get('L_022_02_DENOMINATOR_C1')?.score);
  const sbtN2 = fmtInt(get('L_022_02_NUMERATOR_C2')?.score);
  const sbtD2 = fmtInt(get('L_022_02_DENOMINATOR_C2')?.score);
  const breathingTrials = {
    heading: 'Spontaneous breathing trials (measure L022)',
    rows: sbtRows,
    explainer: sbtN1 && sbtD1 && sbtN2 && sbtD2
      ? `CMS publishes this measure (L022) as two components with different denominators. The first counts patients on a ventilator who were assessed for readiness by day 2 (${sbtN1} of ${sbtD1}). The second counts the patients who were ready for a trial and received one by day 2: ${sbtN2} of ${sbtD2} patients who were ready for a trial received one. They are shown separately because the two denominators differ.`
      : 'CMS publishes this measure (L022) as two components with different denominators: patients assessed for readiness by day 2, and patients who were ready for a trial and received one by day 2. They are shown separately because the two denominators differ.',
    sourceLine: fmtPeriod(sbt1) ? `Period: ${fmtPeriod(sbt1)} · Measure L022, components 1 and 2` : 'Measure L022, components 1 and 2',
  };

  const dischargeFunction = rateRow({
    label: 'At or above the expected ability to care for themselves and move at discharge',
    rateCode: 'L_027_01_OBS_RATE',
    numCode: 'L_027_01_NUMERATOR',
    denomCode: 'L_027_01_DENOMINATOR',
    nationalCode: 'L_027_01_NATL_OBS_RATE',
  });
  dischargeFunction.heading = 'Function at discharge';
  dischargeFunction.sourceLine = [dischargeFunction.sourceLine, 'Measure L027 (Discharge Function Score)'].filter(Boolean).join(' · ');

  const falls = rateRow({
    label: 'Falls with major injury',
    rateCode: 'L_012_01_OBS_RATE',
    numCode: 'L_012_01_NUMERATOR',
    denomCode: 'L_012_01_DENOMINATOR',
    nationalCode: 'L_012_01_NATL_OBS_RATE',
  });
  falls.sourceLine = [falls.sourceLine, 'Measure L012'].filter(Boolean).join(' · ');

  const pressureUlcers = rateRow({
    label: 'Pressure ulcers or injuries that are new or worsened',
    rateCode: 'L_021_01_OBS_RATE',
    numCode: 'L_021_01_NUMERATOR',
    denomCode: 'L_021_01_DENOMINATOR',
    nationalCode: 'L_021_01_NATL_OBS_RATE',
    nationalLabel: 'National observed',
  });
  if (pressureUlcers.value) {
    pressureUlcers.sub = [pressureUlcers.sub, `observed rate ${pressureUlcers.value}`].filter(Boolean).join(' · ');
  }
  pressureUlcers.sourceLine = [pressureUlcers.sourceLine, 'Measure L021'].filter(Boolean).join(' · ');

  const recovery = {
    mobility,
    vent,
    breathingTrials,
    dischargeFunction,
    otherRows: [falls, pressureUlcers],
    missingNote: LTACH_RECOVERY_MISSING_NOTE,
  };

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
    handoffRow({ label: 'Medication review completed, with follow-up on problems found', rateCode: 'L_020_01_OBS_RATE', numCode: 'L_020_01_NUMERATOR', denomCode: 'L_020_01_DENOMINATOR', unit: 'stays', measureLabel: 'L020' }),
    handoffRow({ label: 'Current medication list sent to the next care setting', rateCode: 'L_025_01_OBS_RATE', numCode: 'L_025_01_NUMERATOR', denomCode: 'L_025_01_DENOMINATOR', unit: 'stays', nationalCode: 'L_025_01_NATL_OBS_RATE', measureLabel: 'L025' }),
    handoffRow({ label: 'Current medication list given to the patient or family at discharge', rateCode: 'L_026_02_OBS_RATE', numCode: 'L_026_02_NUMERATOR', denomCode: 'L_026_02_DENOMINATOR', unit: 'stays', nationalCode: 'L_026_02_NATL_OBS_RATE', measureLabel: 'L026' }),
    handoffRow({ label: 'Health care staff who got a flu shot this season', rateCode: 'L_015_01_OBS_RATE', numCode: 'L_015_01_NUMERATOR', denomCode: 'L_015_01_DENOMINATOR', unit: 'staff', nationalCode: 'L_015_01_NATL_OBS_RATE', measureLabel: 'L015 (NHSN)' }),
  ];
  for (const row of handoffRows) {
    if (row.nationalText) row.sourceLine = `${row.nationalText} · ${row.sourceLine}`;
    delete row.nationalText;
  }

  const handoffCodes = (meta.footnoteUsage && meta.footnoteUsage.handoffs) || [];
  const handoffMissingNote = handoffCodes.length
    ? `Missing values in this section: when CMS publishes no number for a measure above, the page prints CMS's reason instead of a number. In the current CMS file, the reasons that appear are ${handoffCodes.map((c) => `${LTACH_FOOTNOTE_DEFINITIONS[c] || 'see footnote'} (footnote ${c})`).join(', ')}. Where CMS publishes no value for a measure, its own label for the missing value is "Not Available." A missing number never means zero, and it never means the hospital did well or badly.`
    : 'Missing values in this section: when CMS publishes no number for a measure above, the page prints CMS\'s reason instead of a number. Where CMS publishes no value for a measure, its own label for the missing value is "Not Available." A missing number never means zero, and it never means the hospital did well or badly.';

  // ── footnote dictionary paragraph ──
  const present = meta.footnotesPresent || [];
  const absent = ['1', '2', '3', '4', '5', '6', '7', '8'].filter((c) => !present.includes(c));
  const dictParts = ['1', '2', '3', '4', '5', '6', '7', '8'].map(
    (c) => `${c}, ${LTACH_FOOTNOTE_DEFINITIONS[c]}${c === '4' ? ' (the only footnote that means a result was suppressed)' : ''}`
  );
  const footnoteDictionary =
    `CMS marks these cases with numbered footnotes. The CMS data dictionary defines all eight, and this page can print any of them: ${dictParts.join('; ')}. ` +
    (absent.length
      ? `Not every footnote appears in every release: in the current file, footnote${absent.length === 1 ? '' : 's'} ${absent.join(' and ')} do${absent.length === 1 ? 'es' : ''} not appear. `
      : 'Every one of the eight footnotes appears somewhere in the current file. ') +
    'A measure can carry two footnotes at once (combined footnotes), and a footnote can also sit next to a published value, as a caveat on a real number, not only next to a missing one.';

  // ── header / overview ──
  const facts = [];
  if (provider.beds != null) {
    facts.push({ value: String(provider.beds), label: 'beds, CMS provider total for this CCN (not necessarily this campus)' });
  }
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
    ? `See all ${stateCount} ${stateName} LTACHs in the ${stateName} directory.`
    : `See the ${stateName} directory.`;
  const otherOptions = sameCity.length
    ? {
        intro: `Other LTACHs in ${city}: ${sameCity.map((p) => toTitleCase(p.name)).join(', ')}.`,
        directoryText,
      }
    : sameCityCount > 0
      ? {
          intro: `There ${sameCityCount === 1 ? 'is 1 other LTACH' : `are ${sameCityCount} other LTACHs`} in ${city}.`,
          directoryText,
        }
      : {
          intro: `${name} is the only LTACH in ${city}.`,
          directoryText,
        };

  const sourceText =
    `Source: CMS Long-Term Care Hospital Compare (Provider Data Catalog), datasets Long-Term Care Hospital General Information (azum-44iv), Provider Data (fp6g-2gsn), and National Data (5zdx-ny2x)` +
    (pulledLabel ? `, pulled ${pulledLabel}` : '') +
    (releaseLabel ? `. CMS release date: ${releaseLabel}` : '') +
    '. Each section shows its own reporting period; periods differ by measure family and are never blended. Comparisons use only CMS\'s published verdicts or national figures from the same dataset and period. This page carries no overall grade. It does not include inspection history, because CMS does not publish nursing-home-style inspections for LTACHs.';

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
    scopeText: LTACH_SCOPE_TEXT.replace('for this CCN as a whole', `for CCN ${provider.ccn} as a whole`),
    facts,
    freshness,
    identityNote:
      'Identity and contact: CMS LTCH Compare, General Information file. This hospital treats medically complex patients who need hospital-level care for an extended stay, often including ventilator care and weaning.',
    cards: [dtc, ppr],
    spending,
    outcomeNote,
    infections,
    recovery,
    handoffs: { rows: handoffRows, missingNote: handoffMissingNote, footnoteDictionary },
    questions: LTACH_QUESTIONS,
    notCovered: LTACH_NOT_COVERED,
    otherOptions,
    sourceText,
  };
}

// ── removed providers ───────────────────────────────────────────────────────

// Dated, neutral notice model for a provider that was in the previous CMS
// file but is not in the current one. Never a closure claim: absence from
// the file is all CMS tells us.
export function buildLtachRemovedModel(record, meta = {}) {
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
      `CMS's current Long-Term Care Hospital file${releaseLabel ? ` (release date ${releaseLabel})` : ''} does not list ${name} under CCN ${record.ccn}. ` +
      `This page was kept because the hospital appeared in an earlier CMS file; it was marked not in the current file on ${noticeDate}. ` +
      'Absence from the current file is all this notice records. It does not say the hospital has closed, and it does not say it is still operating. ' +
      'For current information about this hospital, contact the hospital or your state health department.',
    facts: [
      record.address ? { label: 'Last published address', value: `${toTitleCase(record.address)}, ${city}, ${record.state} ${record.zip || ''}`.trim() } : null,
      record.phone ? { label: 'Last published phone', value: record.phone } : null,
      record.ownership_type ? { label: 'Ownership (last published)', value: toTitleCase(record.ownership_type) } : null,
      record.certification_date ? { label: 'Medicare certification date (provider record)', value: fmtCmsDate(record.certification_date) || record.certification_date } : null,
      record.beds != null ? { label: 'Beds (CMS provider total, last published)', value: String(record.beds) } : null,
    ].filter(Boolean),
    sourceText:
      'Source: CMS Long-Term Care Hospital Compare (Provider Data Catalog), General Information file (azum-44iv). Basic facts above are from the last CMS file that listed this provider.',
  };
}
