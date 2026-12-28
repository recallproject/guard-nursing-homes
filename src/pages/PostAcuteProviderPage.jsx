import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { getPostAcuteSetting } from '../data/postAcuteCatalog';
import { formatDataAsOf } from '../utils/facilityBriefContent';
import {
  formatDateYear,
  formatMetric,
  formatPhone,
  getPath,
  isValidCcn,
  sanitizeCcn,
  stateLabel,
  toTitleCase,
} from '../utils/postAcute';
import { readEmbeddedProviderFallback, readEmbeddedRemovedNotice } from '../utils/postAcuteFallback';
import LtachProfile, { LtachRemovedNotice } from '../components/LtachProfile';
import IrfProfile, { IrfRemovedNotice } from '../components/IrfProfile';
import HomeHealthProfile, { HomeHealthRemovedNotice } from '../components/HomeHealthProfile';
import '../styles/post-acute-setting.css';

const indexCache = new Map();
const stateCache = new Map();
const summaryCache = new Map();
const summaryJsonCache = new Map();
const removedCache = new Map();

// Full national-summary JSON (LTACH profile needs the national figures and
// build meta, not just the generated_at date).
async function loadSummaryJson(setting) {
  if (!summaryJsonCache.has(setting.id)) {
    summaryJsonCache.set(
      setting.id,
      fetch(`/data/${setting.dataDir}/national-summary.json`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
    );
  }
  return summaryJsonCache.get(setting.id);
}

async function loadRemovedRecords(setting) {
  if (!removedCache.has(setting.id)) {
    removedCache.set(
      setting.id,
      fetch(`/data/${setting.dataDir}/removed.json`)
        .then((r) => (r.ok ? r.json() : []))
        .then((json) => (Array.isArray(json) ? json : []))
        .catch(() => [])
    );
  }
  return removedCache.get(setting.id);
}

function ltachMetaFromSummary(summary) {
  if (!summary) return {};
  return {
    cmsReleaseDate: summary.cms_release_date || null,
    pulledAt: summary.pulled_at || summary.generated_at || null,
    footnotesPresent: summary.footnotes_present || [],
    footnoteUsage: summary.footnote_usage || {},
    ...(summary.footnote_caveats ? {
      footnoteCaveats: summary.footnote_caveats,
    } : {}),
  };
}

// Home health's profile model also needs the per-measure reporting
// periods and the survey period from its summary.
function homeHealthMetaFromSummary(summary) {
  if (!summary) return {};
  return {
    ...ltachMetaFromSummary(summary),
    measurePeriods: summary.measure_periods || {},
    surveyPeriod: summary.survey_period || null,
  };
}

const REMOVED_NOTICE_COMPONENTS = {
  ltach: LtachRemovedNotice,
  irf: IrfRemovedNotice,
  'home-health': HomeHealthRemovedNotice,
};

async function loadAsOfIso(setting) {
  if (!summaryCache.has(setting.id)) {
    summaryCache.set(
      setting.id,
      fetch(`/data/${setting.dataDir}/national-summary.json`)
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => (json?.generated_at ? String(json.generated_at).slice(0, 10) : ''))
        .catch(() => '')
    );
  }
  return summaryCache.get(setting.id);
}

function qualitySnippet(settingId, p) {
  if (settingId === 'home-health') {
    const care = p.quality?.patient_care_star;
    if (care != null) return `${formatMetric(care, 'stars')} patient care`;
    const survey = p.survey?.summary_star;
    if (survey != null) return `${formatMetric(survey, 'stars')} family survey`;
    return null;
  }
  const dtc = p.quality?.dtc_risk_standardized_pct;
  if (dtc != null) return `${formatMetric(dtc, 'pct')} discharged to community`;
  return null;
}

function StarDisplay({ value }) {
  if (value == null || Number.isNaN(Number(value))) {
    return <span className="pas-stars pas-stars-na">Not reported</span>;
  }
  const n = Number(value);
  const cls = n <= 2 ? 'low' : n < 4 ? 'mid' : 'high';
  return <span className={`pas-stars pas-stars-${cls}`}>{n.toFixed(n % 1 === 0 ? 0 : 1)} ★</span>;
}

function MetricValue({ item, provider }) {
  const raw = getPath(provider, item.key);
  if (item.format === 'stars') return <StarDisplay value={raw} />;
  const formatted = formatMetric(raw, item.format);
  if (formatted == null) return <span className="pas-muted">Not reported</span>;
  return <span className="pas-metric-val">{formatted}</span>;
}

const SERVICE_LABELS = [
  ['nursing', 'Nursing'],
  ['physical_therapy', 'Physical therapy'],
  ['occupational_therapy', 'Occupational therapy'],
  ['speech', 'Speech'],
  ['medical_social', 'Medical social work'],
  ['home_health_aide', 'Home health aide'],
];

export default function PostAcuteProviderPage({ settingId }) {
  const setting = getPostAcuteSetting(settingId);
  const { ccn: rawCcn } = useParams();
  const ccn = sanitizeCcn(rawCcn);
  const loadKey = ccn || 'invalid';
  const [provider, setProvider] = useState(null);
  const [nearby, setNearby] = useState([]);
  const [error, setError] = useState(null);
  const [loadedCcn, setLoadedCcn] = useState('');
  const [asOfIso, setAsOfIso] = useState('');
  const [profileSummary, setProfileSummary] = useState(null);
  const [stateProviderCount, setStateProviderCount] = useState(0);
  const [removed, setRemoved] = useState(null);

  useEffect(() => {
    if (!setting) return undefined;
    let cancelled = false;

    // A CCN missing from the current data is not always a bad URL: a
    // provider removed from the CMS file keeps its page with a dated,
    // neutral notice. Check the removed list before settling on not-found.
    async function settleNotFound() {
      try {
        const [records, summary] = await Promise.all([
          loadRemovedRecords(setting),
          loadSummaryJson(setting),
        ]);
        const record = records.find((r) => String(r.ccn).toUpperCase() === ccn);
        if (record) {
          if (!cancelled) {
            setRemoved({ record, meta: ltachMetaFromSummary(summary) });
            setProvider(null);
            setNearby([]);
            setError(null);
            setLoadedCcn(loadKey);
          }
          return;
        }
      } catch { /* fall through to not-found */ }
      if (!cancelled) {
        setProvider(null);
        setNearby([]);
        setError('not-found');
        setLoadedCcn(loadKey);
      }
    }

    async function load() {
      if (!isValidCcn(ccn)) {
        if (!cancelled) {
          setProvider(null);
          setNearby([]);
          setError('not-found');
          setLoadedCcn(loadKey);
        }
        return;
      }
      try {
        let index = indexCache.get(setting.id);
        if (!index) {
          const idxRes = await fetch(`/data/${setting.dataDir}/index.json`);
          if (!idxRes.ok) throw new Error('index');
          index = await idxRes.json();
          indexCache.set(setting.id, index);
        }
        const entry = index.find((p) => String(p.ccn).toUpperCase() === ccn);
        if (!entry) {
          await settleNotFound();
          return;
        }
        const cacheKey = `${setting.id}:${entry.state}`;
        let st = stateCache.get(cacheKey);
        if (!st) {
          const stRes = await fetch(`/data/${setting.dataDir}/states/${encodeURIComponent(entry.state)}.json`);
          if (!stRes.ok) throw new Error('state');
          st = await stRes.json();
          stateCache.set(cacheKey, st);
        }
        const match = (st.providers || []).find((p) => String(p.ccn).toUpperCase() === ccn);
        if (!match) {
          await settleNotFound();
          return;
        }
        const others = (st.providers || [])
          .filter((p) => p.ccn !== match.ccn && p.city === match.city)
          .slice(0, 6);
        const asOf = await loadAsOfIso(setting);
        const summary = await loadSummaryJson(setting);
        if (!cancelled) {
          setProvider(match);
          setNearby(others);
          setError(null);
          setRemoved(null);
          setAsOfIso(asOf);
          setProfileSummary(summary);
          setStateProviderCount((st.providers || []).length);
          setLoadedCcn(loadKey);
        }
      } catch {
        if (!cancelled) {
          setProvider(null);
          setNearby([]);
          setError('load');
          setLoadedCcn(loadKey);
        }
      }
    }

    load();
    return () => { cancelled = true; };
  }, [setting, ccn, loadKey]);

  const loading = loadedCcn !== loadKey;
  const titleName = useMemo(() => toTitleCase(provider?.name || ''), [provider]);

  if (!setting) return null;

  if (loading) {
    return (
      <div className="pas">
        <div className="pas-state-msg">Loading {setting.singular}…</div>
      </div>
    );
  }

  if (removed) {
    const rmName = toTitleCase(removed.record.name);
    const RemovedNotice = REMOVED_NOTICE_COMPONENTS[setting.id] || LtachRemovedNotice;
    return (
      <>
        <Helmet>
          <title>{`${rmName} | ${setting.label} | The Oversight Report`}</title>
          <meta
            name="description"
            content={`${rmName} is not in the current CMS ${setting.label.toLowerCase()} file. This page records the last published CMS facts and the date the change was noticed.`}
          />
          <link rel="canonical" href={`https://www.oversightreports.com${setting.route}/${removed.record.ccn}`} />
        </Helmet>
        <RemovedNotice record={removed.record} meta={removed.meta} />
      </>
    );
  }

  if (error === 'load') {
    // The data fetch failed. This is NOT a missing page: render with no
    // Helmet, so the prerendered stub's title, meta and canonical stay
    // intact and no noindex is emitted for a transient load failure.
    // Prerendered stubs embed the provider's basic CMS facts; when they
    // are present (always true for crawlers, whose /data/ fetches are
    // robots-disallowed), render that basic profile instead of a
    // retry-only message, so the rendered page still identifies the
    // provider by name, location, and CCN.
    // A removed provider's stub embeds its notice record; render the
    // notice rather than a load error (the /data/ fetches behind it are
    // expected to fail for crawlers, and the CCN is not in the data anyway).
    {
      const notice = readEmbeddedRemovedNotice(ccn, setting.id);
      if (notice) {
        const RemovedNotice = REMOVED_NOTICE_COMPONENTS[setting.id] || LtachRemovedNotice;
        return <RemovedNotice record={notice.record} meta={notice.meta} />;
      }
    }
    const fallback = readEmbeddedProviderFallback(setting.id, ccn);
    if (fallback && setting.id === 'ltach' && fallback.measures) {
      // LTACH stubs embed the full measure set: render the complete v4.1
      // profile from the fallback, identical to the static stub body.
      const fbProvider = {
        ...fallback,
        quality: fallback.quality || {},
      };
      return (
        <LtachProfile
          provider={fbProvider}
          national={fallback.ltachNational || {}}
          meta={fallback.ltachMeta || {}}
          context={{
            stateProviderCount: fallback.ltachStateCount ?? undefined,
            sameCityCount: fallback.ltachSameCityCount ?? 0,
          }}
        />
      );
    }
    if (fallback && setting.id === 'irf' && fallback.measures) {
      // IRF stubs embed the full measure set: render the complete profile
      // from the fallback, identical to the static stub body.
      const fbProvider = {
        ...fallback,
        quality: fallback.quality || {},
      };
      return (
        <IrfProfile
          provider={fbProvider}
          national={fallback.irfNational || {}}
          meta={fallback.irfMeta || {}}
          context={{
            stateProviderCount: fallback.irfStateCount ?? undefined,
            sameCityCount: fallback.irfSameCityCount ?? 0,
          }}
        />
      );
    }
    if (fallback && setting.id === 'home-health' && fallback.measures) {
      // Home health stubs embed the full measure detail: render the
      // complete profile from the fallback, identical to the static body.
      const fbProvider = {
        ...fallback,
        quality: fallback.quality || {},
      };
      return (
        <HomeHealthProfile
          provider={fbProvider}
          national={fallback.hhNational || {}}
          meta={fallback.hhMeta || {}}
          context={{
            stateProviderCount: fallback.hhStateCount ?? undefined,
            sameCityCount: fallback.hhSameCityCount ?? 0,
          }}
        />
      );
    }
    if (fallback) {
      const fbName = toTitleCase(fallback.name);
      const fbLoc = `${toTitleCase(fallback.city)}, ${fallback.state} ${fallback.zip || ''}`.trim();
      return (
        <div className="pas">
          <div className="pas-crumb">
            <Link to="/">Home</Link>
            <span className="pas-crumb-sep">/</span>
            <Link to={setting.route}>{setting.label}</Link>
            <span className="pas-crumb-sep">/</span>
            <Link to={`${setting.route}/state/${fallback.state}`}>{stateLabel(fallback.state)}</Link>
            <span className="pas-crumb-sep">/</span>
            {fbName}
          </div>
          <header className="pas-provider-head">
            <div>
              <div className="pas-eyebrow">{setting.label} · CMS Care Compare</div>
              <h1 className="pas-provider-title">{fbName}</h1>
              <p className="pas-loc">
                {toTitleCase(fallback.address)}
                {fallback.address ? ', ' : ''}
                {fbLoc}
              </p>
              <p className="pas-meta">
                CCN {fallback.ccn}
                {fallback.phone ? ` · ${formatPhone(fallback.phone)}` : ''}
                {fallback.ownership_type ? ` · ${toTitleCase(fallback.ownership_type)}` : ''}
                {fallback.certification_date ? ` · certified ${formatDateYear(fallback.certification_date) || fallback.certification_date}` : ''}
                {fallback.beds != null ? ` · ${fallback.beds} beds` : ''}
              </p>
              {fallback.quality?.patient_care_star != null && (
                <div className="pas-flag-row">
                  <StarDisplay value={fallback.quality.patient_care_star} />
                  <span className="pas-muted">Quality of patient care</span>
                </div>
              )}
            </div>
          </header>
          {fallback.services && (
            <section className="pas-section">
              <div className="pas-section-inner">
                <div className="pas-eyebrow">Services offered</div>
                <h2>What this agency reports offering.</h2>
                <ul className="pas-services">
                  {SERVICE_LABELS.map(([key, label]) => (
                    <li key={key} className={fallback.services[key] ? 'on' : 'off'}>
                      <span aria-hidden="true">{fallback.services[key] ? '✓' : '–'}</span>
                      {label}
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}
          <div className="pas-state-msg">
            <p>Live quality measures for {fbName} could not be loaded, so this page is showing the basic CMS record above.</p>
            <button type="button" className="pas-btn" onClick={() => window.location.reload()}>Retry</button>
          </div>
        </div>
      );
    }
    return (
      <div className="pas">
        <div className="pas-state-msg">
          <h2>We couldn&apos;t load that {setting.singular} just now.</h2>
          <p>Please check your connection and try again.</p>
          <button type="button" className="pas-btn" onClick={() => window.location.reload()}>Retry</button>
        </div>
      </div>
    );
  }

  if (error || !provider) {
    // Removed provider reached without a successful data load (e.g.
    // client-side navigation onto a stub page): the embedded notice wins
    // over the not-found message, and the page is not noindexed.
    {
      const notice = readEmbeddedRemovedNotice(ccn, setting.id);
      if (notice) {
        const RemovedNotice = REMOVED_NOTICE_COMPONENTS[setting.id] || LtachRemovedNotice;
        return <RemovedNotice record={notice.record} meta={notice.meta} />;
      }
    }
    return (
      <div className="pas">
        <Helmet>
          <title>{`${setting.label} not found | The Oversight Report`}</title>
          <meta name="robots" content="noindex" />
        </Helmet>
        <div className="pas-state-msg">
          <h2>We couldn&apos;t find that {setting.singular}.</h2>
          <p>CCN {ccn || rawCcn} is not in the current CMS {setting.label.toLowerCase()} file.</p>
          <Link to={setting.route} className="pas-btn">Back to {setting.label} search</Link>
        </div>
      </div>
    );
  }

  const loc = `${toTitleCase(provider.city)}, ${provider.state} ${provider.zip || ''}`.trim();
  const desc = `${titleName} in ${loc}. CMS ${setting.label.toLowerCase()} data: CCN ${provider.ccn}${provider.phone ? `, ${formatPhone(provider.phone)}` : ''}. Sourced from ${setting.cmsTitle}.`;

  if (settingId === 'ltach') {
    // v4.1 LTACH profile design (Dec 27, 2026): full CMS measure set from
    // the shared model, identical to the prerendered static body.
    return (
      <>
        <Helmet>
          <title>{`${titleName} | ${setting.label} | The Oversight Report`}</title>
          <meta name="description" content={desc} />
          <link rel="canonical" href={`https://www.oversightreports.com${setting.route}/${provider.ccn}`} />
        </Helmet>
        <div className="pas">
          <div className="pas-crumb">
            <Link to="/">Home</Link>
            <span className="pas-crumb-sep">/</span>
            <Link to={setting.route}>{setting.label}</Link>
            <span className="pas-crumb-sep">/</span>
            <Link to={`${setting.route}/state/${provider.state}`}>{stateLabel(provider.state)}</Link>
            <span className="pas-crumb-sep">/</span>
            {titleName}
          </div>
        </div>
        <LtachProfile
          provider={provider}
          national={profileSummary?.national || {}}
          meta={ltachMetaFromSummary(profileSummary)}
          context={{
            stateProviderCount,
            sameCityProviders: nearby.map((p) => ({ ccn: p.ccn, name: p.name })),
          }}
        />
      </>
    );
  }

  if (settingId === 'irf') {
    // IRF profile: full CMS measure set from the shared model, identical
    // to the prerendered static body.
    return (
      <>
        <Helmet>
          <title>{`${titleName} | ${setting.label} | The Oversight Report`}</title>
          <meta name="description" content={desc} />
          <link rel="canonical" href={`https://www.oversightreports.com${setting.route}/${provider.ccn}`} />
        </Helmet>
        <div className="pas">
          <div className="pas-crumb">
            <Link to="/">Home</Link>
            <span className="pas-crumb-sep">/</span>
            <Link to={setting.route}>{setting.label}</Link>
            <span className="pas-crumb-sep">/</span>
            <Link to={`${setting.route}/state/${provider.state}`}>{stateLabel(provider.state)}</Link>
            <span className="pas-crumb-sep">/</span>
            {titleName}
          </div>
        </div>
        <IrfProfile
          provider={provider}
          national={profileSummary?.national || {}}
          meta={ltachMetaFromSummary(profileSummary)}
          context={{
            stateProviderCount,
            sameCityProviders: nearby.map((p) => ({ ccn: p.ccn, name: p.name })),
          }}
        />
      </>
    );
  }

  if (settingId === 'home-health') {
    // Home health profile: full CMS measure detail from the shared
    // model, identical to the prerendered static body.
    return (
      <>
        <Helmet>
          <title>{`${titleName} | ${setting.label} | The Oversight Report`}</title>
          <meta name="description" content={desc} />
          <link rel="canonical" href={`https://www.oversightreports.com${setting.route}/${provider.ccn}`} />
        </Helmet>
        <div className="pas">
          <div className="pas-crumb">
            <Link to="/">Home</Link>
            <span className="pas-crumb-sep">/</span>
            <Link to={setting.route}>{setting.label}</Link>
            <span className="pas-crumb-sep">/</span>
            <Link to={`${setting.route}/state/${provider.state}`}>{stateLabel(provider.state)}</Link>
            <span className="pas-crumb-sep">/</span>
            {titleName}
          </div>
        </div>
        <HomeHealthProfile
          provider={provider}
          national={profileSummary?.national || {}}
          meta={homeHealthMetaFromSummary(profileSummary)}
          context={{
            stateProviderCount,
            sameCityProviders: nearby.map((p) => ({ ccn: p.ccn, name: p.name })),
          }}
        />
      </>
    );
  }

  return (
    <>
      <Helmet>
        <title>{`${titleName} | ${setting.label} | The Oversight Report`}</title>
        <meta name="description" content={desc} />
        <link rel="canonical" href={`https://www.oversightreports.com${setting.route}/${provider.ccn}`} />
      </Helmet>

      <div className="pas">
        <div className="pas-crumb">
          <Link to="/">Home</Link>
          <span className="pas-crumb-sep">/</span>
          <Link to={setting.route}>{setting.label}</Link>
          <span className="pas-crumb-sep">/</span>
          <Link to={`${setting.route}/state/${provider.state}`}>{stateLabel(provider.state)}</Link>
          <span className="pas-crumb-sep">/</span>
          {titleName}
        </div>

        <header className="pas-provider-head">
          <div>
            <div className="pas-eyebrow">{setting.label} · CMS Care Compare</div>
            <h1 className="pas-provider-title">{titleName}</h1>
            <p className="pas-loc">
              {toTitleCase(provider.address)}
              {provider.address ? ', ' : ''}
              {loc}
            </p>
            <p className="pas-meta">
              CCN {provider.ccn}
              {provider.phone ? ` · ${formatPhone(provider.phone)}` : ''}
              {provider.ownership_type ? ` · ${toTitleCase(provider.ownership_type)}` : ''}
              {provider.certification_date ? ` · certified ${formatDateYear(provider.certification_date) || provider.certification_date}` : ''}
              {provider.beds != null ? ` · ${provider.beds} beds` : ''}
            </p>
            {provider.quality?.patient_care_star != null && (
              <div className="pas-flag-row">
                <StarDisplay value={provider.quality.patient_care_star} />
                <span className="pas-muted">Quality of patient care</span>
              </div>
            )}
            {provider.survey?.summary_star != null && (
              <div className="pas-flag-row">
                <StarDisplay value={provider.survey.summary_star} />
                <span className="pas-muted">Family survey (HHCAHPS) summary</span>
              </div>
            )}
          </div>
        </header>

        {provider.services && (
          <section className="pas-section">
            <div className="pas-section-inner">
              <div className="pas-eyebrow">Services offered</div>
              <h2>What this agency reports offering.</h2>
              <ul className="pas-services">
                {SERVICE_LABELS.map(([key, label]) => (
                  <li key={key} className={provider.services[key] ? 'on' : 'off'}>
                    <span aria-hidden="true">{provider.services[key] ? '✓' : '–'}</span>
                    {label}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {setting.metricGroups.map((group) => (
          <section key={group.title} className="pas-section">
            <div className="pas-section-inner">
              <div className="pas-eyebrow">CMS measures</div>
              <h2>{group.title}</h2>
              <div className="pas-metrics">
                {group.items.map((item) => (
                  <div key={item.key} className="pas-metric">
                    <div className="pas-metric-label">{item.label}</div>
                    <MetricValue item={item} provider={provider} />
                    {item.better && (
                      <div className="pas-metric-hint">{item.better} is better</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>
        ))}

        {nearby.length > 0 && (
          <section className="pas-section pas-section-alt">
            <div className="pas-section-inner">
              <div className="pas-eyebrow">Nearby in {toTitleCase(provider.city)}</div>
              <h2>Other {setting.plural} in this city.</h2>
              <ul className="pas-result-list">
                {nearby.map((p) => {
                  const snippet = qualitySnippet(settingId, p);
                  return (
                    <li key={p.ccn}>
                      <Link to={`${setting.route}/${encodeURIComponent(p.ccn)}`} className="pas-result-row">
                        <span className="pas-result-name">{toTitleCase(p.name)}</span>
                        <span className="pas-result-meta">
                          CCN {p.ccn}
                          {snippet ? ` · ${snippet}` : ''}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        )}

        <section className="pas-method">
          <div className="pas-section-inner">
            <h3>Source</h3>
            <p>
              {setting.cmsTitle}. Identity, contact, and the CMS quality fields published for this setting
              {asOfIso ? <>, as of {formatDataAsOf(asOfIso)}</> : null}.
              This page does not include a complete inspection history.
            </p>
            <p>
              <Link to={setting.route}>← All {setting.plural}</Link>
              {' · '}
              <a href={setting.catalogUrl} target="_blank" rel="noopener noreferrer">CMS dataset</a>
            </p>
          </div>
        </section>
      </div>
    </>
  );
}
