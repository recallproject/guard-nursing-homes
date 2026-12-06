import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { getPostAcuteSetting, STATE_NAME } from '../data/postAcuteCatalog';
import { getCareSetting } from '../data/careSettings';
import { formatDataAsOf } from '../utils/facilityBriefContent';
import { formatMetric, formatPhone, toTitleCase } from '../utils/postAcute';
import { HowToReadPanel } from '../components/HowToReadPanel';
import '../styles/family-ia.css';

const ROWS_PER_PAGE = 50;

function QualityBadges({ settingId, provider }) {
  const badges = [];
  if (settingId === 'home-health') {
    const care = provider.quality?.patient_care_star;
    const survey = provider.survey?.summary_star;
    if (care != null) {
      badges.push(
        <span key="care" className="ia-stars">{formatMetric(care, 'stars')} quality of patient care</span>
      );
    }
    if (survey != null) {
      badges.push(
        <span key="survey" className="ia-stars">{formatMetric(survey, 'stars')} family survey</span>
      );
    }
  } else {
    const dtc = provider.quality?.dtc_risk_standardized_pct;
    if (dtc != null) {
      badges.push(
        <span key="dtc" className="ia-badge ia-badge--ok">
          {formatMetric(dtc, 'pct')} discharged to community
        </span>
      );
    }
  }
  if (!badges.length) return null;
  return (
    <p className="ia-fac-bits">
      {badges.map((b, i) => (
        <span key={b.key}>
          {i > 0 ? ' · ' : ''}
          {b}
        </span>
      ))}
    </p>
  );
}

export default function PostAcuteStatePage({ settingId }) {
  const setting = getPostAcuteSetting(settingId);
  const careSetting = getCareSetting(settingId);
  const { stateCode } = useParams();
  const code = (stateCode || '').toUpperCase();
  const stateName = STATE_NAME[code];

  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loadedCode, setLoadedCode] = useState('');
  const [asOfIso, setAsOfIso] = useState('');

  useEffect(() => {
    if (!setting || !stateName) return undefined;
    let cancelled = false;
    fetch(`/data/${setting.dataDir}/states/${encodeURIComponent(code)}.json`)
      .then((r) => {
        if (!r.ok) throw new Error('not-found');
        return r.json();
      })
      .then((json) => {
        if (cancelled) return;
        setData(json);
        setError(null);
        setLoadedCode(code);
        setPage(1);
        setSearch('');
      })
      .catch(() => {
        if (cancelled) return;
        setData(null);
        setError('not-found');
        setLoadedCode(code);
      });
    fetch(`/data/${setting.dataDir}/national-summary.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!cancelled && json?.generated_at) setAsOfIso(String(json.generated_at).slice(0, 10));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [setting, code, stateName]);

  const loading = loadedCode !== code;
  const asOfLabel = asOfIso ? formatDataAsOf(asOfIso) : null;

  const filtered = useMemo(() => {
    const list = data?.providers || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((p) => {
      const hay = `${p.name} ${p.city} ${p.zip} ${p.ccn}`.toLowerCase();
      return hay.includes(q);
    });
  }, [data, search]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / ROWS_PER_PAGE));
  const pageRows = filtered.slice((page - 1) * ROWS_PER_PAGE, page * ROWS_PER_PAGE);

  if (!setting) return null;
  if (!stateName) return <Navigate to={setting.route} replace />;

  const count = data?.count || 0;
  const title = careSetting ? careSetting.stateTitle(stateName) : `${stateName} ${setting.label}`;

  return (
    <div className="ia-page">
      <Helmet>
        <title>{`${title} | The Oversight Report`}</title>
        <meta
          name="description"
          content={`${count.toLocaleString('en-US')} Medicare-certified ${setting.plural} in ${stateName}. CMS-sourced quality data from ${setting.cmsTitle}.`}
        />
        <link rel="canonical" href={`https://www.oversightreports.com${setting.route}/state/${code}`} />
      </Helmet>

      <div className="ia-state-wrap">
        <section className="ia-state-head">
          <nav className="ia-crumbs" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span aria-hidden="true"> / </span>
            <Link to={setting.route}>{setting.label}</Link>
            <span aria-hidden="true"> / </span>
            <b>{stateName}</b>
          </nav>
          <h1>{title}</h1>
          <p className="ia-meta-row">
            {loading
              ? 'Loading directory…'
              : `${count.toLocaleString('en-US')} Medicare-certified ${setting.plural} in ${stateName}.`}
            {asOfLabel ? ` CMS data as of ${asOfLabel}.` : ''}
          </p>
          <div className="ia-toolbar">
            <label className="ia-filter" style={{ marginBottom: 0 }}>
              <span className="ia-sr-only">Filter {setting.plural} in {stateName}</span>
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Name, city, ZIP, or CCN"
                aria-label={`Filter ${setting.plural} in ${stateName}`}
              />
            </label>
          </div>
        </section>
      </div>

      <section className="ia-state-results" aria-label={`${setting.label} in ${stateName}`}>
        {error && loadedCode === code && (
          <p className="ia-empty">No {setting.label.toLowerCase()} directory found for {stateName}.</p>
        )}

        {!error && !loading && filtered.length === 0 && (
          <p className="ia-empty">No {setting.plural} in {stateName} match that filter.</p>
        )}

        <ul className="ia-name-results">
          {pageRows.map((p) => (
            <li key={p.ccn} className="ia-fac">
              <div>
                <h2 className="ia-fac-name">
                  <Link to={`${setting.route}/${encodeURIComponent(p.ccn)}`}>
                    {toTitleCase(p.name)}
                  </Link>
                </h2>
                <p className="ia-fac-bits">
                  {toTitleCase(p.city)}, {p.state} {p.zip} · CCN {p.ccn}
                  {p.phone ? ` · ${formatPhone(p.phone)}` : ''}
                </p>
                <QualityBadges settingId={settingId} provider={p} />
              </div>
              <div className="ia-fac-actions">
                <Link to={`${setting.route}/${encodeURIComponent(p.ccn)}`} className="ia-btn ia-btn--primary">
                  View
                </Link>
              </div>
            </li>
          ))}
        </ul>

        {pageCount > 1 && (
          <div className="ia-pagination">
            <button type="button" className="ia-btn" disabled={page <= 1} onClick={() => setPage((n) => n - 1)}>
              Previous
            </button>
            <span>Page {page} of {pageCount}</span>
            <button type="button" className="ia-btn" disabled={page >= pageCount} onClick={() => setPage((n) => n + 1)}>
              Next
            </button>
          </div>
        )}

        {careSetting && asOfLabel && (
          <div style={{ marginTop: 28 }}>
            <HowToReadPanel items={careSetting.howToRead(asOfLabel)} extraLinks={careSetting.extraLinks} />
          </div>
        )}
      </section>
    </div>
  );
}
