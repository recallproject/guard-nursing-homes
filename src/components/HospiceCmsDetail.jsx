// CMS measure detail layer for hospice provider pages.
//
// The main hospice data build keeps headline values only. This section
// adds the layer CMS publishes underneath them — per-measure footnotes
// and reporting periods, the denominators behind each rate, percentile
// ranks for the Hospice Care Index indicators, and the CAHPS
// middle/bottom-box detail — from the sidecar written by
// scripts/enrich-hospice-data.js (public/data/hospice/details/{STATE}.json).
// It is additive: the values already on the page are not changed; this
// section is labeled with its own CMS release and pull dates because the
// sidecar is refreshed on the CMS release cadence.
//
// Footnote definitions: CMS Hospice Data Dictionary (provider data file)
// and the CAHPS Hospice Survey codes documented in
// scripts/build-hospice-data.js.

export const HOSPICE_PROVIDER_FOOTNOTES = {
  1: 'The number of patient stays is too small to report (less than 20 patient stays).',
  2: 'Data not available for this reporting period.',
  3: 'Data suppressed by CMS upon request from the agency.',
  4: 'Data not submitted for this reporting period.',
  5: 'Results are based on a shorter time period than required.',
  8: 'Data suppressed by CMS.',
  12: "Results aren't available for this reporting period.",
  13: 'Number of patients is too small to report.',
  14: 'Value only reflects the specific year of data used for the current refresh, and does not mean a hospice has not provided care at this site in more recent years or is unable to provide care at this site.',
};

export const HOSPICE_CAHPS_FOOTNOTES = {
  1: 'The number of cases/patients is too few to report.',
  2: 'Data submitted were based on a sample size of fewer than 100 patients.',
  6: 'Fewer than 50 completed surveys.',
  7: 'No data are available from the provider for this period.',
  9: 'Not applicable.',
  10: 'Score is suppressed because the response rate was less than the minimum.',
  11: 'Results are not comparable to other providers.',
  15: 'Different methodology was used.',
};

function footnoteText(raw, defs) {
  if (!raw) return null;
  const parts = String(raw).split(',').map((s) => s.trim()).filter(Boolean)
    .map((c) => defs[c] || `CMS footnote ${c}.`);
  return parts.length ? parts.join(' ') : null;
}

// CMS publishes a few hospice figures with thousands commas; the
// enrichment script strips them at parse time, and this helper strips
// them again defensively so a comma can never render as "NaN".
function num(v) {
  if (v == null || v === '') return NaN;
  return Number(String(v).replace(/,/g, ''));
}

function fmtVal(v, kind) {
  if (v == null || v === '' || Number.isNaN(num(v))) return 'Not Available';
  const n = num(v);
  if (kind === 'score10') return `${n} of 10`;
  if (kind === 'minutes') return `${n} min`;
  if (kind === 'count') return n.toLocaleString('en-US');
  if (kind === 'usd') return `$${n.toLocaleString('en-US')}`;
  return `${n}%`;
}

// Displayed clinical measures: [metrics field, label, CMS base code, kind].
// The score shown is the value already on the provider record; the
// denominator, percentile, period, and footnote come from the sidecar.
// Rows marked 'detail' have no field on the provider record (the main
// hospice build does not carry them), so their score comes from the
// sidecar's observed value — same CMS release, same pull. Added
// Dec 27, 2026 so the section really does show every CMS measure:
// H_012_02, H_012_07, H_012_09, and H_012_10 were previously omitted.
const MEASURE_ROWS = [
  ['treatment_preferences_pct', 'Treatment preferences documented', 'H_001_01', 'pct'],
  ['beliefs_values_addressed_pct', 'Beliefs and values addressed', 'H_002_01', 'pct'],
  ['pain_screening_pct', 'Pain screening', 'H_003_01', 'pct'],
  ['pain_assessment_pct', 'Pain assessment', 'H_004_01', 'pct'],
  ['dyspnea_screening_pct', 'Dyspnea screening', 'H_005_01', 'pct'],
  ['dyspnea_treatment_pct', 'Dyspnea treatment', 'H_006_01', 'pct'],
  ['opioid_bowel_regimen_pct', 'Bowel regimen with opioid treatment', 'H_007_01', 'pct'],
  ['composite_process_pct', 'Composite process measure', 'H_008_01', 'pct'],
  ['hvldl_pct', 'Hospice visits in the last days of life', 'H_011_01', 'pct'],
  ['hci_composite', 'Hospice Care Index (HCI) overall score', 'H_012_00', 'score10'],
  ['gip_pct', 'Continuous home care / general inpatient days (CHC/GIP)', 'H_012_01', 'pct'],
  [null, 'Gaps in nursing visits', 'H_012_02', 'pct', 'detail'],
  ['live_discharge_pct', 'Early live discharges', 'H_012_03', 'pct'],
  ['late_live_discharge_pct', 'Late live discharges', 'H_012_04', 'pct'],
  ['burdensome_transitions_t1_pct', 'Burdensome transitions, type 1', 'H_012_05', 'pct'],
  ['burdensome_transitions_t2_pct', 'Burdensome transitions, type 2', 'H_012_06', 'pct'],
  [null, 'Per-beneficiary Medicare spending', 'H_012_07', 'usd', 'detail'],
  ['nurse_care_minutes_per_rhc_day', 'Nurse care minutes per routine home care day', 'H_012_08', 'minutes'],
  [null, 'Skilled nursing minutes on weekends', 'H_012_09', 'pct', 'detail'],
  [null, 'Visits near death', 'H_012_10', 'pct', 'detail'],
];

const UTILIZATION_ROWS = [
  ['avg_daily_census', 'Average daily census', 'Average_Daily_Census', 'count'],
  ['care_provided_home_pct', 'Care provided at home', 'Care_Provided_Home', 'pct'],
  ['care_provided_assisted_living_pct', 'Care provided in assisted living', 'Care_Provided_Assisted_Living', 'pct'],
  ['care_provided_nursing_facility_pct', 'Care provided in a nursing facility', 'Care_Provided_Nursing_Facility', 'pct'],
  ['care_provided_skilled_nursing_pct', 'Care provided in a skilled nursing facility', 'Care_Provided_Skilled_Nursing', 'pct'],
  ['care_provided_inpatient_hospital_pct', 'Care provided in an inpatient hospital', 'Care_Provided_Inpatient_Hospital', 'pct'],
  ['care_provided_inpatient_hospice_pct', 'Care provided in an inpatient hospice unit', 'Care_Provided_Inpatient_Hospice', 'pct'],
  ['care_provided_other_pct', 'Care provided in other locations', 'Care_Provided_other_locations', 'pct'],
  // The next four are Yes/No answers in the current CMS file, not
  // percentages (verified against the Nov 20, 2026 release, Dec 27,
  // 2026). Their values come from the sidecar; the provider record's
  // legacy *_pct fields stay null for them.
  ['provided_home_care_only_pct', 'Provided routine home care only', 'Provided_Home_Care_only', 'yesno'],
  ['provided_home_care_and_other', 'Provided routine home care and other levels of care', 'Provided_Home_Care_and_other', 'yesno'],
  ['bene_ma_pct', 'Served at least one patient in Medicare Advantage', 'Bene_MA_Pct', 'yesno'],
  ['bene_dual_pct', 'Served at least one patient with both Medicare and Medicaid', 'Bene_Dual_Pct', 'yesno'],
];

// Diagnosis mix: share of the hospice's patients with each primary
// diagnosis, published in the same CMS provider file. Values come from
// the sidecar (the main build carries no fields for them).
const DIAGNOSIS_ROWS = [
  ['Pct_Pts_w_Cancer', 'Cancer'],
  ['Pct_Pts_w_Dementia', 'Dementia'],
  ['Pct_Pts_w_Stroke', 'Stroke'],
  ['Pct_Pts_w_Circ_Heart_Disease', 'Circulatory / heart disease'],
  ['Pct_Pts_w_Resp_Disease', 'Respiratory disease'],
  ['Pct_Pts_w_other_conditions', 'Other conditions'],
];

const CAHPS_FAMILIES = [
  ['RATING', 'Overall rating of the hospice'],
  ['RECOMMEND', 'Would recommend the hospice'],
  ['TEAM_COMM', 'Communication with the hospice team'],
  ['TIMELY_CARE', 'Getting timely help'],
  ['RESPECT', 'Being treated with respect'],
  ['EMO_REL', 'Emotional and spiritual support'],
  ['SYMPTOMS', 'Help for pain and symptoms'],
  ['TRAINING', 'Training for family caregivers'],
];

function DetailRow({ label, value, denominator, denominatorLabel, percentile, period, footnote }) {
  const bits = [];
  if (denominator != null && !Number.isNaN(num(denominator))) {
    bits.push(`${denominatorLabel || 'Denominator'}: ${num(denominator).toLocaleString('en-US')}`);
  }
  if (percentile != null) bits.push(`National percentile: ${percentile}`);
  if (period) bits.push(`Period: ${period}`);
  return (
    <div className="hp-detail-row">
      <div className="hp-detail-main">
        <span className="k">{label}</span>
        <span className="v">{value}</span>
      </div>
      {bits.length ? <div className="hp-detail-sub">{bits.join(' · ')}</div> : null}
      {footnote ? <div className="hp-detail-note">CMS footnote: {footnote}</div> : null}
    </div>
  );
}

export default function HospiceCmsDetail({ provider, detail, meta }) {
  if (!detail) return null;
  // A published hospice with no rows in the current CMS files gets no
  // detail layer (the enrichment writes no entry for it, but guard here
  // too so an empty entry renders nothing).
  if (!Object.keys(detail.measures || {}).length && !Object.keys(detail.cahps || {}).length) return null;
  const metrics = provider.metrics || {};
  const measures = detail.measures || {};
  const cahps = detail.cahps || {};

  const clinicalRows = MEASURE_ROWS.map(([field, label, base, kind, source]) => {
    const observed = measures[`${base}_OBSERVED`] || {};
    const isHci = base === 'H_012_00';
    const denominator = isHci
      ? measures.H_012_00_NUMBEROFCLAIMS?.score
      : measures[`${base}_DENOMINATOR`]?.score;
    const percentile = measures[`${base}_PERCENTILE`]?.score;
    return {
      key: field || base,
      label,
      value: fmtVal(source === 'detail' ? observed.score : metrics[field], kind),
      denominator: denominator ?? null,
      // CMS defines H_012_00_NUMBEROFCLAIMS as the number of Medicare
      // claims behind the HCI score, not a denominator.
      denominatorLabel: isHci ? 'Medicare claims' : undefined,
      percentile: percentile ?? null,
      period: observed.range || null,
      footnote: footnoteText(observed.footnote, HOSPICE_PROVIDER_FOOTNOTES),
    };
  });

  const utilizationRows = UTILIZATION_ROWS.map(([field, label, code, kind]) => {
    const entry = measures[code] || {};
    return {
      key: field,
      label,
      value: kind === 'yesno'
        ? (entry.score === 'Yes' || entry.score === 'No' ? entry.score : 'Not Available')
        : fmtVal(metrics[field], kind),
      denominator: null,
      percentile: null,
      period: entry.range || null,
      footnote: footnoteText(entry.footnote, HOSPICE_PROVIDER_FOOTNOTES),
    };
  }).filter((r) => r.value !== 'Not Available' || r.period);

  const diagnosisRows = DIAGNOSIS_ROWS.map(([code, label]) => {
    const entry = measures[code] || {};
    return {
      key: code,
      label,
      value: fmtVal(entry.score, 'pct'),
      denominator: null,
      percentile: null,
      period: entry.range || null,
      footnote: footnoteText(entry.footnote, HOSPICE_PROVIDER_FOOTNOTES),
    };
  }).filter((r) => r.period);

  const cahpsRows = CAHPS_FAMILIES.map(([family, label]) => {
    const bbv = cahps[`${family}_BBV`];
    const mbv = cahps[`${family}_MBV`];
    const tbv = cahps[`${family}_TBV`];
    if (!bbv && !mbv && !tbv) return null;
    const footnote = footnoteText(tbv?.footnote || bbv?.footnote, HOSPICE_CAHPS_FOOTNOTES);
    return {
      key: family,
      label,
      bbv: bbv?.score ?? null,
      mbv: mbv?.score ?? null,
      tbv: tbv?.score ?? null,
      period: tbv?.range || bbv?.range || null,
      footnote,
    };
  }).filter(Boolean);
  const summaryStar = cahps.SUMMARY_STAR_RATING || null;

  const releaseText = meta?.cmsReleaseDate
    ? ` CMS Hospice Provider Data release: ${meta.cmsReleaseDate}.`
    : '';
  const pulledText = meta?.pulledAt
    ? ` Pulled from CMS on ${String(meta.pulledAt).slice(0, 10)}.`
    : '';

  return (
    <section className="hp-section hp-section-light">
      <div className="hp-section-inner">
        <div className="hp-section-eyebrow">{'// cms measure detail'}</div>
        <h2 className="hp-section-title">The full CMS record behind the headline numbers.</h2>
        <p className="hp-section-desc">
          Every CMS measure for this hospice with the denominator behind the rate, the national
          percentile where CMS publishes one, the reporting period, and the CMS footnote when a
          value is missing or caveated. Family-survey results show all three response boxes, not
          just the top one.{releaseText}{pulledText}
        </p>

        <h3 className="hp-detail-h">Clinical and claims measures</h3>
        <div className="hp-detail">
          {clinicalRows.map((r) => <DetailRow key={r.key} {...r} />)}
        </div>

        {utilizationRows.length ? (
          <>
            <h3 className="hp-detail-h">Who was served, and where care was delivered</h3>
            <div className="hp-detail">
              {utilizationRows.map((r) => <DetailRow key={r.key} {...r} />)}
            </div>
          </>
        ) : null}

        {diagnosisRows.length ? (
          <>
            <h3 className="hp-detail-h">Patient diagnoses (share of patients)</h3>
            <div className="hp-detail">
              {diagnosisRows.map((r) => <DetailRow key={r.key} {...r} />)}
            </div>
          </>
        ) : null}

        {cahpsRows.length ? (
          <>
            <h3 className="hp-detail-h">Family survey (CAHPS Hospice): all three boxes</h3>
            <div className="hp-detail">
              {cahpsRows.map((r) => {
                // A box score can be a CMS text value instead of a
                // number (the emotional/spiritual-support middle box is
                // "Not Applicable" in the current file); only numeric
                // boxes get a percent sign.
                const box = (v) => (v == null ? null : Number.isNaN(num(v)) ? String(v) : `${num(v)}%`);
                return (
                <div className="hp-detail-row" key={r.key}>
                  <div className="hp-detail-main">
                    <span className="k">{r.label}</span>
                    <span className="v">
                      {r.tbv != null ? (Number.isNaN(num(r.tbv)) ? String(r.tbv) : `${num(r.tbv)}% top`) : 'Not Available'}
                    </span>
                  </div>
                  <div className="hp-detail-sub">
                    {[
                      r.bbv != null ? `Bottom box: ${box(r.bbv)}` : null,
                      r.mbv != null ? `Middle box: ${box(r.mbv)}` : null,
                      r.tbv != null ? `Top box: ${box(r.tbv)}` : null,
                      r.period ? `Period: ${r.period}` : null,
                    ].filter(Boolean).join(' · ')}
                  </div>
                  {r.footnote ? <div className="hp-detail-note">CMS footnote: {r.footnote}</div> : null}
                </div>
                );
              })}
              {summaryStar ? (
                <div className="hp-detail-row">
                  <div className="hp-detail-main">
                    <span className="k">CAHPS summary star rating</span>
                    <span className="v">{summaryStar.star && summaryStar.star !== 'Not Applicable' ? `${summaryStar.star} of 5 stars` : 'Not Available'}</span>
                  </div>
                  <div className="hp-detail-sub">
                    {[
                      summaryStar.range ? `Period: ${summaryStar.range}` : null,
                    ].filter(Boolean).join(' · ')}
                  </div>
                  {footnoteText(summaryStar.footnote, HOSPICE_CAHPS_FOOTNOTES) ? (
                    <div className="hp-detail-note">CMS footnote: {footnoteText(summaryStar.footnote, HOSPICE_CAHPS_FOOTNOTES)}</div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
