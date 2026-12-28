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

function fmtVal(v, kind) {
  if (v == null || v === '' || Number.isNaN(Number(v))) return 'Not Available';
  const n = Number(v);
  if (kind === 'score10') return `${n} of 10`;
  if (kind === 'minutes') return `${n} min`;
  if (kind === 'count') return n.toLocaleString('en-US');
  return `${n}%`;
}

// Displayed clinical measures: [metrics field, label, CMS base code, kind].
// The score shown is the value already on the provider record; the
// denominator, percentile, period, and footnote come from the sidecar.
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
  ['live_discharge_pct', 'Early live discharges', 'H_012_03', 'pct'],
  ['late_live_discharge_pct', 'Late live discharges', 'H_012_04', 'pct'],
  ['burdensome_transitions_t1_pct', 'Burdensome transitions, type 1', 'H_012_05', 'pct'],
  ['burdensome_transitions_t2_pct', 'Burdensome transitions, type 2', 'H_012_06', 'pct'],
  ['nurse_care_minutes_per_rhc_day', 'Nurse care minutes per routine home care day', 'H_012_08', 'minutes'],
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
  ['provided_home_care_only_pct', 'Provided routine home care only', 'Provided_Home_Care_only', 'pct'],
  ['bene_ma_pct', 'Patients in Medicare Advantage', 'Bene_MA_Pct', 'pct'],
  ['bene_dual_pct', 'Patients with Medicare and Medicaid', 'Bene_Dual_Pct', 'pct'],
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

function DetailRow({ label, value, denominator, percentile, period, footnote }) {
  const bits = [];
  if (denominator != null) bits.push(`Denominator: ${Number(denominator).toLocaleString('en-US')}`);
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

  const clinicalRows = MEASURE_ROWS.map(([field, label, base, kind]) => {
    const observed = measures[`${base}_OBSERVED`] || {};
    const denominator = base === 'H_012_00'
      ? measures.H_012_00_NUMBEROFCLAIMS?.score
      : measures[`${base}_DENOMINATOR`]?.score;
    const percentile = measures[`${base}_PERCENTILE`]?.score;
    return {
      key: field,
      label,
      value: fmtVal(metrics[field], kind),
      denominator: denominator ?? null,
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
      value: fmtVal(metrics[field], kind),
      denominator: null,
      percentile: null,
      period: entry.range || null,
      footnote: footnoteText(entry.footnote, HOSPICE_PROVIDER_FOOTNOTES),
    };
  }).filter((r) => metrics[r.key] != null || r.period);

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

        {cahpsRows.length ? (
          <>
            <h3 className="hp-detail-h">Family survey (CAHPS Hospice): all three boxes</h3>
            <div className="hp-detail">
              {cahpsRows.map((r) => (
                <div className="hp-detail-row" key={r.key}>
                  <div className="hp-detail-main">
                    <span className="k">{r.label}</span>
                    <span className="v">
                      {r.tbv != null ? `${r.tbv}% top` : 'Not Available'}
                    </span>
                  </div>
                  <div className="hp-detail-sub">
                    {[
                      r.bbv != null ? `Bottom box: ${r.bbv}%` : null,
                      r.mbv != null ? `Middle box: ${r.mbv}%` : null,
                      r.tbv != null ? `Top box: ${r.tbv}%` : null,
                      r.period ? `Period: ${r.period}` : null,
                    ].filter(Boolean).join(' · ')}
                  </div>
                  {r.footnote ? <div className="hp-detail-note">CMS footnote: {r.footnote}</div> : null}
                </div>
              ))}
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
