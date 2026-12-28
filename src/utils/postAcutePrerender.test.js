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
import { buildHomeHealthProfileModel } from './homeHealthProfile.js';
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
    // having no rows in the current CMS files.
    assert.equal(summary.providers_enriched + summary.published_ccns_without_current_rows, 6669);
    // A hospice with an HCI percentile and CAHPS box values.
    const withDetail = Object.values(details.providers).find(
      (p) => p.measures?.H_012_01_PERCENTILE?.score != null && p.cahps?.RATING_MBV?.score != null
    );
    assert.ok(withDetail, 'expected a TX hospice with percentile + CAHPS middle-box detail');
    assert.ok(withDetail.measures.H_001_01_DENOMINATOR !== undefined);
    assert.ok(withDetail.measures.H_012_01_OBSERVED.range);
    assert.ok(withDetail.cahps.RATING_TBV.score != null);
  });
});
