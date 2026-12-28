import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  POSTACUTE_SETTINGS,
  homeHealthProfileBodyContent,
  irfProfileBodyContent,
  ltachProfileBodyContent,
  ltachRemovedBodyContent,
  ltachRemovedFallbackScript,
  postAcuteBodyContent,
  postAcuteFallbackData,
  postAcuteFallbackScript,
  postAcuteRemovedBodyContent,
  postAcuteRemovedFallbackScript,
  postAcuteSeoDescription,
  postAcuteSeoTitle,
  postAcuteStateBodyContent,
  postAcuteStateFallbackData,
  postAcuteStateFallbackScript,
} from '../../scripts/postacute-prerender.js';
import {
  buildLtachProfileModel,
  buildLtachRemovedModel,
} from './ltachProfile.js';
import { buildIrfProfileModel, buildIrfRemovedModel } from './irfProfile.js';
import { buildHomeHealthProfileModel, HH_DTC_DEFINITION } from './homeHealthProfile.js';
import { parseEmbeddedRemovedNotice } from './postAcuteFallback.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

function loadProvider(dataDir, stateCode, ccn) {
  const data = JSON.parse(
    readFileSync(join(root, `public/data/${dataDir}/states/${stateCode}.json`), 'utf8')
  );
  const provider = (data.providers || []).find((p) => p.ccn === ccn);
  assert.ok(provider, `expected provider ${ccn} in ${dataDir}/${stateCode}`);
  return provider;
}

const settingFor = (id) => POSTACUTE_SETTINGS.find((s) => s.id === id);

describe('post-acute prerender (home-health / ltach crawl fix)', () => {
  it('builds a unique title, description, and static body for Serani Homehealth (757822)', () => {
    const setting = settingFor('home-health');
    const provider = loadProvider('home-health', 'CA', '757822');
    const title = postAcuteSeoTitle(provider, setting);
    assert.match(title, /SERANI HOMEHEALTH/);
    assert.match(title, /Home Health Report/);
    const desc = postAcuteSeoDescription(provider, setting);
    assert.match(desc, /VAN NUYS, CA/);
    const body = postAcuteBodyContent(provider, setting);
    assert.match(body, /SERANI HOMEHEALTH/);
    assert.match(body, /VAN NUYS/);
    assert.match(body, /CCN 757822/);
    assert.match(body, /href="\/home-health"/);
    assert.match(body, /href="\/home-health\/state\/CA"/);
  });

  it('builds static content for the LTACH sample (452091)', () => {
    const setting = settingFor('ltach');
    const provider = loadProvider('ltach', 'TX', '452091');
    const body = postAcuteBodyContent(provider, setting);
    assert.match(body, /LONGVIEW/);
    assert.match(body, /CCN 452091/);
    assert.match(postAcuteSeoTitle(provider, setting), /LTACH Report/);
  });

  it('escapes provider names in body content', () => {
    const setting = settingFor('home-health');
    const body = postAcuteBodyContent(
      { ccn: '1', name: 'A & B <Home>', city: 'X', state: 'CA' },
      setting
    );
    assert.match(body, /A &amp; B &lt;Home&gt;/);
    assert.doesNotMatch(body, /<Home>/);
  });

  it('embeds fallback data with setting, CCN, name, and location', () => {
    const setting = settingFor('ltach');
    const provider = loadProvider('ltach', 'TX', '452091');
    const data = postAcuteFallbackData(provider, setting);
    assert.equal(data.setting, 'ltach');
    assert.equal(data.ccn, '452091');
    assert.match(data.name, /LONGVIEW CONTINUECARE/);
    assert.equal(data.city, 'LONGVIEW');
    assert.equal(data.state, 'TX');
    const script = postAcuteFallbackScript(provider, setting);
    assert.match(script, /<script type="application\/json" id="postacute-provider-fallback">/);
    const parsed = JSON.parse(script.replace(/<[^>]+>/g, ''));
    assert.equal(parsed.ccn, '452091');
  });

  it('state body lists provider links', () => {
    const setting = settingFor('ltach');
    const body = postAcuteStateBodyContent(setting, 'TX', [
      { ccn: '452091', name: 'LONGVIEW CONTINUECARE HOSPITAL', city: 'LONGVIEW' },
    ]);
    assert.match(body, /href="\/ltach\/452091"/);
    assert.match(body, /Texas/);
  });

  it('embeds a state directory snapshot with the real CMS entries', () => {
    const setting = settingFor('ltach');
    const tx = JSON.parse(
      readFileSync(join(root, 'public/data/ltach/states/TX.json'), 'utf8')
    );
    const data = postAcuteStateFallbackData(setting, 'TX', tx.providers);
    assert.equal(data.setting, 'ltach');
    assert.equal(data.state, 'TX');
    // Count follows the current CMS file (39 in the Dec 16, 2026 release);
    // assert against the data itself so per-release rebuilds stay green.
    assert.equal(data.providers.length, tx.providers.length);
    assert.ok(data.providers.some((p) => p.ccn === '452091'));
    assert.ok(data.providers.every((p) => p.ccn && p.name));
    const script = postAcuteStateFallbackScript(setting, 'TX', tx.providers);
    assert.match(script, /<script type="application\/json" id="postacute-state-fallback">/);
    const parsed = JSON.parse(script.replace(/<[^>]+>/g, ''));
    assert.equal(parsed.providers.length, tx.providers.length);
  });
});

describe('LTACH v4.1 profile (Dec 27, 2026)', () => {
  function loadSummary() {
    return JSON.parse(readFileSync(join(root, 'public/data/ltach/national-summary.json'), 'utf8'));
  }
  function loadMeta(summary) {
    return {
      cmsReleaseDate: summary.cms_release_date,
      pulledAt: summary.pulled_at,
      footnotesPresent: summary.footnotes_present,
      footnoteUsage: summary.footnote_usage,
    };
  }

  it('renders the full v4.1 profile for Longview (452091) with verified values', () => {
    const provider = loadProvider('ltach', 'TX', '452091');
    const summary = loadSummary();
    const tx = JSON.parse(readFileSync(join(root, 'public/data/ltach/states/TX.json'), 'utf8'));
    const body = ltachProfileBodyContent(provider, summary.national, loadMeta(summary), {
      stateProviderCount: tx.providers.length,
      sameCityProviders: [],
    });
    assert.match(body, /Longview Continuecare Hospital/);
    assert.match(body, /15\.0%/); // DTC risk-standardized
    assert.match(body, /24\.8%/); // PPR risk-standardized
    assert.match(body, /CMS: no different than the national rate/);
    assert.match(body, /306/); // MSPB episodes in the expandable spending block
    assert.match(body, /cost context, not a quality grade/);
    assert.match(body, /Received a spontaneous breathing trial by day 2/);
    assert.match(body, /63 of 63 patients who were ready for a trial/);
    assert.match(body, /0\.004 to 0\.35/); // C. difficile CI lower limit, not 0.00
    assert.match(body, /not necessarily this campus/); // provider-level labels
    assert.match(body, /CMS release date: Dec 16, 2026/);
    assert.match(body, /See all 39 Texas LTACHs/);
    assert.doesNotMatch(body, /assisted living/);
  });

  it('prints "Not Available" with the CMS footnote reason for missing values', () => {
    const base = loadProvider('ltach', 'TX', '452091');
    const summary = loadSummary();
    const provider = {
      ...base,
      measures: {
        ...base.measures,
        L_018_02_DTC_RS_RATE: { score: 'Not Available', footnote: '5', start: '10/01/2023', end: '09/30/2025' },
        L_020_01_OBS_RATE: { score: 'Not Available', footnote: '1', start: '04/01/2025', end: '03/31/2026' },
      },
    };
    const model = buildLtachProfileModel(provider, summary.national, loadMeta(summary), {});
    assert.equal(model.cards[0].value, null);
    assert.match(model.cards[0].missingText, /Not Available/);
    assert.match(model.cards[0].missingText, /data not submitted for this reporting period \(footnote 5\)/);
    const body = ltachProfileBodyContent(provider, summary.national, loadMeta(summary), {});
    assert.match(body, /Not Available/);
    assert.match(body, /the number of cases\/patient stays is too small to report/);
  });

  it('defines every footnote and never calls footnote 2 or 5 "suppressed"', () => {
    const provider = loadProvider('ltach', 'TX', '452091');
    const summary = loadSummary();
    const model = buildLtachProfileModel(provider, summary.national, loadMeta(summary), {});
    assert.match(model.handoffs.footnoteDictionary, /2, data not available for this reporting period/);
    assert.match(model.handoffs.footnoteDictionary, /5, data not submitted for this reporting period/);
    assert.match(model.handoffs.footnoteDictionary, /4, data suppressed by CMS for one or more quarters \(the only footnote that means a result was suppressed\)/);
    // Footnotes 4 and 8 do not appear in the current file.
    assert.match(model.handoffs.footnoteDictionary, /footnotes 4 and 8 do not appear/);
  });

  it('keeps removed-provider pages as dated neutral notices, never closure claims', () => {
    const removed = JSON.parse(readFileSync(join(root, 'public/data/ltach/removed.json'), 'utf8'));
    assert.equal(removed.length, 4);
    const summary = loadSummary();
    for (const record of removed) {
      const model = buildLtachRemovedModel(record, loadMeta(summary));
      assert.equal(model.heading, 'Not in the current CMS file');
      assert.match(model.notice, /does not say the hospital has closed/);
      assert.ok(model.noticeDate.length >= 8);
      const body = ltachRemovedBodyContent(record, loadMeta(summary));
      assert.match(body, /Not in the current CMS file/);
      // The only closure wording allowed is the explicit negation.
      assert.match(body, /does not say the hospital has closed/);
      assert.doesNotMatch(body, /closed permanently|shut down|is now closed/i);
      const script = ltachRemovedFallbackScript(record, loadMeta(summary));
      assert.match(script, /id="ltach-removed-notice"/);
    }
    const names = removed.map((r) => r.name).join(' ');
    assert.match(names, /COMMONWEALTH REGIONAL SPECIALTY HOSPITAL/);
    assert.match(names, /SOUTHEAST REGIONAL MEDICAL CENTER/);
    assert.match(names, /ADVANCED SPECIALTY HOSPITAL OF TOLEDO/);
    assert.match(names, /CENTRAL UTAH REHABILITATION HOSPITAL/);
  });
});

describe('post-acute full-data beef-up: IRF + Home Health + Hospice (Dec 27, 2026)', () => {
  function loadSummaryFor(dataDir) {
    return JSON.parse(readFileSync(join(root, `public/data/${dataDir}/national-summary.json`), 'utf8'));
  }
  function loadMetaFor(summary) {
    return {
      cmsReleaseDate: summary.cms_release_date,
      pulledAt: summary.pulled_at,
      footnotesPresent: summary.footnotes_present,
      footnoteUsage: summary.footnote_usage,
      footnoteCaveats: summary.footnote_caveats,
      measurePeriods: summary.measure_periods,
      surveyPeriod: summary.survey_period,
    };
  }

  it('renders the full IRF profile for Acute Rehabilitation Hospital of Plano (673055)', () => {
    const provider = loadProvider('irf', 'TX', '673055');
    assert.equal(Object.keys(provider.measures).length, 65); // all 15 CMS families
    const summary = loadSummaryFor('irf');
    const tx = JSON.parse(readFileSync(join(root, 'public/data/irf/states/TX.json'), 'utf8'));
    const body = irfProfileBodyContent(provider, summary.national, loadMetaFor(summary), {
      stateProviderCount: tx.providers.length,
      sameCityProviders: [],
    });
    assert.match(body, /Acute Rehabilitation Hospital Of Plano/);
    assert.match(body, /66\.3%/); // DTC risk-standardized
    assert.match(body, /CMS: no different than the national rate/);
    assert.match(body, /Discharge Function Score/);
    assert.match(body, /79\.0%/); // I_026 observed rate
    assert.match(body, /C\. difficile intestinal infections \(CDI\)/); // I_015 is CDI, not CLABSI
    assert.doesNotMatch(body, /CLABSI/);
    assert.match(body, /Medicare spending per episode/);
    assert.match(body, /1\.06/); // MSPB score
    assert.match(body, /CMS release date: Dec 16, 2026/);
    // CAUTI is missing for this facility with footnotes 6 and 7.
    assert.match(body, /Not Available/);
    assert.match(body, /results cannot be calculated for this reporting period \(footnote 7\)/);
  });

  it('prints the IRF footnote dictionary with the IRF waiver definition', () => {
    const provider = loadProvider('irf', 'TX', '673055');
    const summary = loadSummaryFor('irf');
    const model = buildIrfProfileModel(provider, summary.national, loadMetaFor(summary), {});
    assert.match(model.handoffs.footnoteDictionary, /2, data not available for this reporting period/);
    assert.match(model.handoffs.footnoteDictionary, /8, this inpatient rehabilitation facility isn't required to submit quality data/);
    // Footnotes 4 and 8 do not appear in the current IRF file.
    assert.match(model.handoffs.footnoteDictionary, /footnotes 4 and 8 do not appear/);
  });

  it('keeps removed IRF providers as dated neutral notices, never closure claims', () => {
    const removed = JSON.parse(readFileSync(join(root, 'public/data/irf/removed.json'), 'utf8'));
    assert.equal(removed.length, 3);
    const summary = loadSummaryFor('irf');
    const setting = settingFor('irf');
    for (const record of removed) {
      const model = buildIrfRemovedModel(record, loadMetaFor(summary));
      assert.equal(model.heading, 'Not in the current CMS file');
      assert.match(model.notice, /does not say the facility has closed/);
      const body = postAcuteRemovedBodyContent(setting, record, loadMetaFor(summary));
      assert.match(body, /Not in the current CMS file/);
      assert.doesNotMatch(body, /closed permanently|shut down|is now closed/i);
      const script = postAcuteRemovedFallbackScript(setting, record, loadMetaFor(summary));
      assert.match(script, /id="postacute-removed-notice"/);
      const parsed = parseEmbeddedRemovedNotice(
        script.replace(/<script[^>]*>/, '').replace(/<\/script>/, ''),
        { ccn: record.ccn, settingId: 'irf' }
      );
      assert.equal(parsed.record.ccn, record.ccn);
    }
    const names = removed.map((r) => r.name).join(' ');
    assert.match(names, /PALMS OF PASADENA HOSPITAL/);
    assert.match(names, /UTAH VALLEY SPECIALTY HOSPITAL/);
    assert.match(names, /BOGALUSA REHABILITATION HOSPITAL/);
  });

  it('renders the full Home Health profile with claims detail and survey boxes', () => {
    const tx = JSON.parse(readFileSync(join(root, 'public/data/home-health/states/TX.json'), 'utf8'));
    const provider = tx.providers.find(
      (p) => p.survey?.summary_star != null && p.survey?.discussed_medicines_star != null && p.measures?.dtc?.rate != null
    );
    assert.ok(provider, 'expected a TX agency with survey stars and DTC data');
    // All five previously dropped families are present in the data layer.
    for (const id of ['spending', 'skin_integrity', 'falls_major_injury', 'toh_provider', 'toh_patient', 'physician_actions']) {
      assert.ok(provider.measures[id], `missing measure family ${id}`);
    }
    assert.ok(provider.survey.discussed_medicines_star != null);
    const summary = loadSummaryFor('home-health');
    const body = homeHealthProfileBodyContent(provider, summary.national, loadMetaFor(summary), {
      stateProviderCount: tx.providers.length,
      sameCityProviders: [],
    });
    assert.match(body, /Remained at home after discharge \(Discharge to Community\)/);
    assert.match(body, /Quality of Patient Care star rating/);
    assert.match(body, /Team discussed medicines, pain, and home safety/);
    assert.match(body, /Period: January 01, 2023-December 31, 2025/); // PPR period from the CMS date-range file
    assert.match(body, /Survey period: April 1, 2025 to March 31, 2026/);
    assert.match(body, /CMS release date: Oct 21, 2026/);
    assert.match(body, /Medicare spending per episode/);
  });

  it('prints "Not Available" with the CMS footnote text for missing Home Health values', () => {
    const tx = JSON.parse(readFileSync(join(root, 'public/data/home-health/states/TX.json'), 'utf8'));
    const base = tx.providers.find((p) => p.measures?.dtc?.rate != null);
    assert.ok(base);
    const provider = {
      ...base,
      measures: {
        ...base.measures,
        dtc: {
          ...base.measures.dtc,
          rate: null,
          footnote: 'The number of patient episodes for this measure is too small to report.',
        },
      },
    };
    const summary = loadSummaryFor('home-health');
    const model = buildHomeHealthProfileModel(provider, summary.national, loadMetaFor(summary), {});
    const dtcCard = model.cards.find((c) => c.label.includes('Discharge to Community'));
    assert.equal(dtcCard.value, null);
    assert.match(dtcCard.missingText, /Not Available/);
    assert.match(dtcCard.missingText, /too small to report/);
  });

  it('embeds the full Home Health fallback so the SPA renders the same profile', () => {
    const setting = settingFor('home-health');
    const tx = JSON.parse(readFileSync(join(root, 'public/data/home-health/states/TX.json'), 'utf8'));
    const provider = tx.providers[0];
    const summary = loadSummaryFor('home-health');
    const data = postAcuteFallbackData(provider, setting, {
      national: summary.national,
      meta: loadMetaFor(summary),
      stateProviderCount: tx.providers.length,
      sameCityCount: 0,
    });
    assert.equal(data.measures.dtc.rate, provider.measures.dtc.rate);
    assert.equal(data.survey.summary_star, provider.survey.summary_star);
    assert.ok(data.hhMeta.measurePeriods.dtc);
  });

  it('has the hospice enrichment sidecar with denominators, percentiles, and CAHPS boxes', () => {
    const detailsPath = join(root, 'public/data/hospice/details/TX.json');
    const details = JSON.parse(readFileSync(detailsPath, 'utf8'));
    assert.ok(Object.keys(details.providers).length > 100);
    const summary = JSON.parse(readFileSync(join(root, 'public/data/hospice/details-summary.json'), 'utf8'));
    assert.ok(summary.providers_enriched >= 6400);
    // Every published hospice is accounted for: enriched, or recorded as
    // having no rows in the current CMS files. The published total follows
    // the refreshed base data (6,470 in the Nov 20, 2026 CMS release).
    const hospiceSummary = JSON.parse(
      readFileSync(join(root, 'public/data/hospice/national-summary.json'), 'utf8')
    );
    assert.equal(
      summary.providers_enriched + summary.published_ccns_without_current_rows,
      hospiceSummary.total_providers
    );
    // A hospice with an HCI percentile and CAHPS box values.
    const withDetail = Object.values(details.providers).find(
      (p) => p.measures?.H_012_01_PERCENTILE?.score != null && p.cahps?.RATING_MBV?.score != null
    );
    assert.ok(withDetail, 'expected a TX hospice with percentile + CAHPS middle-box detail');
    assert.ok(withDetail.measures.H_001_01_DENOMINATOR !== undefined);
    assert.ok(withDetail.measures.H_012_01_OBSERVED.range);
    assert.ok(withDetail.cahps.RATING_TBV.score != null);
  });

  it('IRF correction pass: legacy field carries the true Discharge Function Score (I_026)', () => {
    const provider = loadProvider('irf', 'AL', '013025');
    // I_026 observed rate is 87.81; the legacy I_011 self-care rate (82.44)
    // must not sit under the discharge function name anywhere.
    assert.equal(provider.measures.I_026_01_OBS_RATE.score, '87.81');
    assert.equal(provider.quality.discharge_function_score, 87.81);
    const summary = loadSummaryFor('irf');
    const model = buildIrfProfileModel(provider, summary.national, loadMetaFor(summary), {});
    const dfsRow = model.functionSection.rows.find((r) => r.label.includes('Discharge Function Score'));
    assert.ok(dfsRow);
    assert.equal(dfsRow.value, '87.8%');
  });

  it('IRF correction pass: function labels use the CMS at-or-above-expected wording', () => {
    const provider = loadProvider('irf', 'AL', '013025');
    const summary = loadSummaryFor('irf');
    const model = buildIrfProfileModel(provider, summary.national, loadMetaFor(summary), {});
    const labels = model.functionSection.rows.map((r) => r.label).join(' | ');
    assert.match(labels, /Self-care at or above the expected level at discharge/);
    assert.match(labels, /Mobility at or above the expected level at discharge/);
    assert.doesNotMatch(labels, /goals met or exceeded/);
  });

  it('IRF correction pass: discharge-to-community definition carries the full CMS criteria', () => {
    const provider = loadProvider('irf', 'AL', '013025');
    const summary = loadSummaryFor('irf');
    const model = buildIrfProfileModel(provider, summary.national, loadMetaFor(summary), {});
    const dtcCard = model.cards.find((c) => c.label.includes('Discharged to the community'));
    assert.match(dtcCard.definition, /home or self-care setting/);
    assert.match(dtcCard.definition, /still alive 31 days after discharge/);
    assert.match(dtcCard.definition, /no unplanned hospitalization during those 31 days/);
  });

  it('IRF correction pass: the function footnote note names footnote 3 as a published-value caveat', () => {
    const summary = loadSummaryFor('irf');
    // Footnote 3 occurs in the current IRF file on published function rows.
    assert.ok((summary.footnote_caveats?.function || []).includes('3'));
    const provider = loadProvider('irf', 'AL', '013025');
    const model = buildIrfProfileModel(provider, summary.national, loadMetaFor(summary), {});
    assert.match(model.functionSection.missingNote, /results are based on a shorter time period than required \(footnote 3\)/);
    assert.match(model.functionSection.missingNote, /caveat on a real number/);
  });

  it('Home Health correction pass: the flu-shot row is labeled correctly, with its CMS period', () => {
    const provider = loadProvider('home-health', 'AL', '017000');
    assert.equal(provider.measures.flu_shot_determination.rate, 30.96);
    const summary = loadSummaryFor('home-health');
    assert.equal(summary.measure_periods.flu_shot_determination, 'January 01, 2025-December 31, 2025');
    const model = buildHomeHealthProfileModel(provider, summary.national, loadMetaFor(summary), {});
    const safety = model.process.groups.find((g) => g.id === 'safety');
    const fluRow = safety.rows.find((r) => r.id === 'flu_shot_determination');
    assert.match(fluRow.label, /flu shot/);
    assert.equal(fluRow.value, '31.0%');
    assert.match(fluRow.sourceLine, /Period: January 01, 2025-December 31, 2025/);
    // There is no pressure-sore risk row at all: CMS publishes no such
    // measure in the current file, and the standalone "Not Available"
    // row was removed (Dec 27, 2026, GrokBot's suggestion).
    assert.ok(!model.process.groups.some((g) => g.rows.some((r) => r.id === 'risk_determination')));
    assert.ok(!homeHealthProfileBodyContent(provider, summary.national, loadMetaFor(summary), {}).includes('at risk for pressure sores'));
  });

  it('Home Health correction pass: skin-integrity row explains the CMS rate/count pairing', () => {
    const provider = loadProvider('home-health', 'AL', '017000');
    const summary = loadSummaryFor('home-health');
    const model = buildHomeHealthProfileModel(provider, summary.national, loadMetaFor(summary), {});
    const safety = model.process.groups.find((g) => g.id === 'safety');
    const skinRow = safety.rows.find((r) => r.id === 'skin_integrity');
    assert.equal(skinRow.value, '0.0%');
    assert.equal(skinRow.sub, '4 of 1,221 episodes');
    assert.match(skinRow.note, /not simply the numerator divided by the denominator/);
    assert.match(skinRow.note, /shown exactly as CMS reports them/);
  });

  it('Home Health correction pass: measures render grouped as recovery, safety, and handoffs', () => {
    const provider = loadProvider('home-health', 'AL', '017000');
    const summary = loadSummaryFor('home-health');
    const model = buildHomeHealthProfileModel(provider, summary.national, loadMetaFor(summary), {});
    assert.deepEqual(model.process.groups.map((g) => g.id), ['recovery', 'safety', 'handoffs']);
    assert.equal(model.process.groups[0].rows.length, 6);
    assert.equal(model.process.groups[1].rows.length, 5);
    assert.equal(model.process.groups[2].rows.length, 2);
    const body = homeHealthProfileBodyContent(provider, summary.national, loadMetaFor(summary), {});
    assert.match(body, /Recovery and improvement/);
    assert.match(body, /Safety and prevention/);
    assert.match(body, /Handoffs and care coordination/);
    assert.match(body, /Team determined whether patients received a flu shot/);
    assert.match(body, /not simply the numerator divided by the denominator/);
  });

  it('Hospice correction pass: refreshed base, CAHPS star shown as CMS\u2019s, no derived "CMS overall" figure', () => {
    const hospiceSummary = JSON.parse(
      readFileSync(join(root, 'public/data/hospice/national-summary.json'), 'utf8')
    );
    // Base and detail layer come from the same CMS release.
    assert.equal(hospiceSummary.cms_release_date, '2026-11-20');
    assert.equal(hospiceSummary.total_providers, 6470);
    const provider = loadProvider('hospice', 'AZ', '001500');
    // No Oversight-derived figure under a CMS name anywhere on the record.
    assert.equal(provider.cms_overall_rating, undefined);
    // Agave Hospice (001500): CMS CAHPS summary star is 3; the Hospice
    // Care Index composite is 10 of 10, shown as its own measure.
    assert.equal(provider.cahps.summary_star_rating, 3);
    assert.equal(provider.metrics.hci_composite, 10);
    const pageSource = readFileSync(join(root, 'src/pages/HospiceProviderPage.jsx'), 'utf8');
    assert.match(pageSource, /CMS CAHPS summary star rating/);
    assert.doesNotMatch(pageSource, /hp-star-label">CMS overall star rating/);
  });

  it('Home Health final pass: the discharge-to-community definition carries all three CMS criteria', () => {
    assert.match(HH_DTC_DEFINITION, /still alive 31 days after discharge/);
    assert.match(HH_DTC_DEFINITION, /no unplanned hospitalization during those 31 days/);
    assert.match(HH_DTC_DEFINITION, /discharged to a home or self-care setting/);
  });

  it('Hospice final pass: nearby cards show only the labeled CMS CAHPS star, or Not Available', () => {
    const pageSource = readFileSync(join(root, 'src/pages/HospiceProviderPage.jsx'), 'utf8');
    // The unlabeled stars derived from the flagged-pattern count are gone.
    assert.doesNotMatch(pageSource, /flagged_count \?\? 0\) === 0 \? '★★★★'/);
    assert.match(pageSource, /CAHPS star: Not Available/);
    assert.match(pageSource, /Screening data not available/);
    // Data premises (GrokBot verification, Dec 27, 2026): CMS publishes
    // no CAHPS summary star for these three, and no screening values at
    // all for Advent.
    const az = JSON.parse(readFileSync(join(root, 'public/data/hospice/states/AZ.json'), 'utf8'));
    for (const ccn of ['001565', '031665', '031764']) {
      const p = az.providers.find((x) => x.ccn === ccn);
      assert.ok(p, `${ccn} is published`);
      assert.equal(p.cahps.summary_star_rating, null, `${ccn} has no CMS CAHPS star`);
    }
    const advent = az.providers.find((x) => x.ccn === '001565');
    assert.equal(advent.metrics.live_discharge_pct, null);
    assert.equal(advent.metrics.gip_pct, null);
  });

  it('Hospice final pass: screening is labeled as Oversight\u2019s, assisted living is in the care summary, no inpatient-availability claim', () => {
    const pageSource = readFileSync(join(root, 'src/pages/HospiceProviderPage.jsx'), 'utf8');
    assert.match(pageSource, /Oversight screening: metrics outside the national distribution/);
    assert.match(pageSource, /Oversight screening checks flagged/);
    assert.match(pageSource, /care_provided_assisted_living_pct/);
    assert.doesNotMatch(pageSource, /Inpatient hospice unit available/);
    assert.match(pageSource, /Care days in an inpatient hospice unit/);
  });

  it('Hospice final pass: the 249 removed hospices keep notice records, never closure claims', () => {
    const removed = JSON.parse(readFileSync(join(root, 'public/data/hospice/removed.json'), 'utf8'));
    assert.equal(removed.length, 249);
    for (const r of removed) {
      assert.ok(r.ccn && r.name && r.state, 'record carries basic facts');
      assert.equal(r.absent_from_release, '2026-11-20');
      assert.ok(r.notice_date, 'record carries a notice date');
      assert.doesNotMatch(JSON.stringify(r), /clos(e|ed|ure)/i);
    }
    // A currently published hospice is never on the removed list.
    assert.ok(!removed.some((r) => r.ccn === '001565'));
    const pageSource = readFileSync(join(root, 'src/pages/HospiceProviderPage.jsx'), 'utf8');
    assert.match(pageSource, /not in the current CMS hospice file/);
    assert.match(pageSource, /not evidence that a hospice has closed/);
  });
});
