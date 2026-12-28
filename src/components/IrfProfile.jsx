import { Link } from 'react-router-dom';
import { buildIrfProfileModel, buildIrfRemovedModel } from '../utils/irfProfile';
import '../styles/ltach-profile.css';

// IRF profile: renders the shared model from src/utils/irfProfile.js —
// the same model the static prerender uses — so the live page and the
// crawled stub carry identical content. Follows the LTACH v4.1 design.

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

export default function IrfProfile({ provider, national, meta, context }) {
  const m = buildIrfProfileModel(provider, national || {}, meta || {}, context || {});
  const place = [m.city, m.state].filter(Boolean).join(', ');

  return (
    <div className="lp">
      <nav className="lp-jump" aria-label="Page sections">
        <a href="#overview">Overview</a>
        <a href="#glance">Outcomes</a>
        <a href="#infections">Infections</a>
        <a href="#function">Function</a>
        <a href="#handoffs">Handoffs</a>
        <a href="#questions">Questions</a>
      </nav>

      <section id="overview" aria-label="Overview">
        <p className="lp-eyebrow">
          Inpatient rehabilitation facility{m.county ? ` · ${m.county} County, ${m.stateName}` : ''}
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
        <h2>The outcomes families ask about first</h2>
        <div className="lp-cards">
          {m.cards.map((card) => <OutcomeCard key={card.label} card={card} />)}
        </div>
        <p className="lp-fnote">{m.outcomeNote}</p>
        {m.spending && m.spending.score ? (
          <details className="lp-spending">
            <summary>Medicare spending for this facility's stays: cost context, not a quality grade</summary>
            <div className="lp-spend-body">
              <div className="lp-lbl">Medicare spending per episode</div>
              <div className="lp-big">{m.spending.score}</div>
              {m.spending.nationalText ? <span className="lp-verdict">{m.spending.nationalText}</span> : null}
              <p className="lp-expl">{m.spending.explainer}</p>
              {m.spending.episodes ? (
                <div className="lp-row">
                  <div>
                    Medicare spending episodes counted for this facility
                    <small>Stays CMS counted for this provider in this measure and period</small>
                  </div>
                  <span className="lp-v">{m.spending.episodes}</span>
                </div>
              ) : null}
              <p className="lp-src">{m.spending.sourceLine}</p>
            </div>
          </details>
        ) : m.spending && m.spending.missingText ? (
          <p className="lp-fnote">Medicare spending for this facility's stays: {m.spending.missingText}.</p>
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

      <section id="function" aria-label="Function and safety outcomes">
        <p className="lp-eyebrow">Recovery</p>
        <h2>Function and safety outcomes</h2>
        {m.functionSection.rows.map((r) => <Row key={r.label} row={r} />)}
        <p className="lp-fnote">{m.functionSection.missingNote}</p>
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
        <h3>General questions to ask any inpatient rehab facility (not specific to this facility)</h3>
        <ul className="lp-ask">
          {m.questions.map((q) => <li key={q}>{q}</li>)}
        </ul>
        <h3>What CMS data does not cover</h3>
        <p>{m.notCovered}</p>
        <h3>Other options</h3>
        <p>
          {m.otherOptions.intro}{' '}
          <Link to={`/irf/state/${m.state}`}>{m.otherOptions.directoryText}</Link>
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
export function IrfRemovedNotice({ record, meta }) {
  const m = buildIrfRemovedModel(record, meta || {});
  return (
    <div className="lp">
      <section aria-label="Not in current CMS file">
        <p className="lp-eyebrow">
          Inpatient rehabilitation facility · {m.county ? `${m.county} County, ` : ''}{m.stateName}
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
          <Link to={`/irf/state/${m.state}`}>See the {m.stateName} inpatient rehab directory</Link>
          {' '}for facilities in the current CMS file.
        </p>
        <p className="lp-src">{m.sourceText}</p>
      </section>
    </div>
  );
}
