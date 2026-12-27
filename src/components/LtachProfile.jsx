import { Link } from 'react-router-dom';
import { buildLtachProfileModel, buildLtachRemovedModel } from '../utils/ltachProfile';
import '../styles/ltach-profile.css';

// LTACH v4.1 profile (Dec 27, 2026). Renders the shared model from
// src/utils/ltachProfile.js — the same model the static prerender uses — so
// the live page and the crawled stub carry identical content.

function Row({ row }) {
  return (
    <>
      <div className="lp-row">
        <div>
          {row.label}
          {row.sub ? <small>{row.sub}</small> : null}
        </div>
        <span className="lp-v">{row.value != null ? row.value : (row.missingText || 'Not Available')}</span>
      </div>
      {row.footnoteNote && row.value != null ? <p className="lp-expl">CMS footnote: {row.footnoteNote}</p> : null}
      {row.sourceLine ? <p className="lp-src">{row.sourceLine}</p> : null}
    </>
  );
}

function OutcomeCard({ card }) {
  return (
    <div className="lp-card">
      <div className="lp-lbl">{card.label}</div>
      {card.value != null
        ? <div className="lp-big">{card.value}</div>
        : <div className="lp-big lp-big-na">{card.missingText || 'Not Available'}</div>}
      {card.verdict ? <span className="lp-verdict">{card.verdict}</span> : null}
      {card.ciText ? <p className="lp-expl">{card.ciText}</p> : null}
      {card.explainer ? <p className="lp-expl">{card.explainer}</p> : null}
      {card.footnoteNote && card.value != null ? <p className="lp-expl">CMS footnote: {card.footnoteNote}</p> : null}
      {card.definition ? (
        <details className="lp-defs">
          <summary>How CMS defines this</summary>
          <p className="lp-expl">{card.definition}</p>
        </details>
      ) : null}
      <p className="lp-src">{card.sourceLine}</p>
    </div>
  );
}

export default function LtachProfile({ provider, national, meta, context }) {
  const m = buildLtachProfileModel(provider, national || {}, meta || {}, context || {});
  const place = [m.city, m.state].filter(Boolean).join(', ');
  const mob = m.recovery.mobility;
  const vent = m.recovery.vent;
  const sbt = m.recovery.breathingTrials;
  const df = m.recovery.dischargeFunction;

  return (
    <div className="lp">
      <nav className="lp-jump" aria-label="Page sections">
        <a href="#overview">Overview</a>
        <a href="#glance">Outcomes</a>
        <a href="#infections">Infections</a>
        <a href="#recovery">Recovery</a>
        <a href="#handoffs">Handoffs</a>
        <a href="#questions">Questions</a>
      </nav>

      <section id="overview" aria-label="Overview">
        <p className="lp-eyebrow">
          Long-term acute care hospital{m.county ? ` · ${m.county} County, ${m.stateName}` : ''}
        </p>
        <h1>{m.name}</h1>
        <p className="lp-addr">{m.address}<br />{place} {m.zip}</p>
        <p className="lp-meta">{m.phone} · CCN {m.ccn}</p>
        <p className="lp-scope">{m.scopeText}</p>
        <div className="lp-facts">
          {m.facts.map((f, i) => (
            <div className="lp-fact" key={i}>
              <b>{f.value}</b>
              {f.label ? <span>{f.label}</span> : null}
            </div>
          ))}
        </div>
        <p className="lp-fresh">{m.freshness}</p>
        <p className="lp-src">{m.identityNote}</p>
      </section>

      <section id="glance" aria-label="At a glance">
        <p className="lp-eyebrow">At a glance</p>
        <h2>The two outcomes families ask about first</h2>
        <div className="lp-cards">
          {m.cards.map((card) => <OutcomeCard key={card.label} card={card} />)}
        </div>
        <p className="lp-fnote">{m.outcomeNote}</p>
        {m.spending && m.spending.score ? (
          <details className="lp-spending">
            <summary>Medicare spending for this hospital's stays: cost context, not a quality grade</summary>
            <div className="lp-spend-body">
              <div className="lp-lbl">Medicare spending per patient stay</div>
              <div className="lp-big">{m.spending.score}</div>
              {m.spending.nationalText ? <span className="lp-verdict">{m.spending.nationalText}</span> : null}
              <p className="lp-expl">{m.spending.explainer}</p>
              {m.spending.episodes ? (
                <div className="lp-row">
                  <div>
                    Medicare spending episodes counted for this hospital
                    <small>Stays CMS counted for this hospital in this measure and period</small>
                  </div>
                  <span className="lp-v">{m.spending.episodes}</span>
                </div>
              ) : null}
              <p className="lp-src">{m.spending.sourceLine}</p>
            </div>
          </details>
        ) : m.spending && m.spending.missingText ? (
          <p className="lp-fnote">Medicare spending for this hospital's stays: {m.spending.missingText}.</p>
        ) : null}
      </section>

      <section id="infections" aria-label="Infections">
        <p className="lp-eyebrow">Safety</p>
        <h2>Infections (standardized infection ratios)</h2>
        <details className="lp-defs">
          <summary>What is a standardized infection ratio (SIR)?</summary>
          <p className="lp-expl">{m.infections.definition}</p>
        </details>
        {m.infections.rows.map((row) => (
          <div key={row.label}>
            <Row row={{ label: row.label, value: row.value, missingText: row.missingText, sub: row.countsText, footnoteNote: row.footnoteNote }} />
            {row.verdictLine ? <p className="lp-src">{row.verdictLine}</p> : null}
          </div>
        ))}
        <p className="lp-src">{m.infections.sourceLine}</p>
        <p className="lp-fnote">{m.infections.caveat}</p>
      </section>

      <section id="recovery" aria-label="Function and ventilator outcomes">
        <p className="lp-eyebrow">Recovery</p>
        <h2>Function, mobility, and ventilator outcomes</h2>

        <h3>{mob.heading}</h3>
        <Row row={{ label: 'Adjusted change in mobility score', value: mob.value, missingText: mob.missingText, sub: mob.sub, footnoteNote: mob.footnoteNote }} />
        <details className="lp-defs">
          <summary>Which patients this covers</summary>
          <p className="lp-expl">{mob.definition}</p>
        </details>
        {mob.sourceLine ? <p className="lp-src">{mob.sourceLine}</p> : null}

        <h3>{vent.heading}</h3>
        <Row row={vent} />

        <h3>{sbt.heading}</h3>
        {sbt.rows.map((r) => <Row key={r.label} row={{ ...r, sourceLine: null }} />)}
        <p className="lp-expl">{sbt.explainer}</p>
        <p className="lp-src">{sbt.sourceLine}</p>

        <h3>{df.heading}</h3>
        <Row row={df} />

        <h3>Other safety and function measures</h3>
        {m.recovery.otherRows.map((r) => <Row key={r.label} row={r} />)}
        <p className="lp-fnote">{m.recovery.missingNote}</p>
      </section>

      <section id="handoffs" aria-label="Care process and transitions">
        <p className="lp-eyebrow">Handoffs</p>
        <h2>Care process and discharge handoffs</h2>
        {m.handoffs.rows.map((r) => <Row key={r.label} row={r} />)}
        <p className="lp-fnote">{m.handoffs.missingNote}</p>
        <p className="lp-fnote">{m.handoffs.footnoteDictionary}</p>
      </section>

      <section id="questions" aria-label="Questions to ask">
        <p className="lp-eyebrow">For families and discharge planners</p>
        <h2>Questions to ask, and what the data cannot tell you</h2>
        <h3>General questions to ask any LTACH (not specific to this hospital)</h3>
        <ul className="lp-ask">
          {m.questions.map((q) => <li key={q}>{q}</li>)}
        </ul>
        <h3>What CMS data does not cover</h3>
        <p>{m.notCovered}</p>
        <h3>Other options</h3>
        <p>
          {m.otherOptions.intro}{' '}
          <Link to={`/ltach/state/${m.state}`}>{m.otherOptions.directoryText}</Link>
        </p>
      </section>

      <section aria-label="Source">
        <p className="lp-eyebrow">Source and method</p>
        <p className="lp-src">{m.sourceText}</p>
      </section>
    </div>
  );
}

// Dated, neutral notice for a provider that is not in the current CMS file.
// Never a closure claim.
export function LtachRemovedNotice({ record, meta }) {
  const m = buildLtachRemovedModel(record, meta || {});
  return (
    <div className="lp">
      <section aria-label="Not in current CMS file">
        <p className="lp-eyebrow">
          Long-term acute care hospital · {m.county ? `${m.county} County, ` : ''}{m.stateName}
        </p>
        <h1>{m.name}</h1>
        <p className="lp-meta">CCN {m.ccn}</p>
        <h2>{m.heading}</h2>
        <p>{m.notice}</p>
        {m.facts.length ? (
          <div className="lp-facts">
            {m.facts.map((f) => (
              <div className="lp-fact" key={f.label}>
                <b style={{ fontSize: 14 }}>{f.value}</b>
                <span>{f.label}</span>
              </div>
            ))}
          </div>
        ) : null}
        <p>
          <Link to={`/ltach/state/${m.state}`}>See the {m.stateName} LTACH directory</Link>
          {' '}for hospitals in the current CMS file.
        </p>
        <p className="lp-src">{m.sourceText}</p>
      </section>
    </div>
  );
}
