import { buildLtachProfileModel, buildLtachRemovedModel } from '../src/utils/ltachProfile.js';
import { buildIrfProfileModel, buildIrfRemovedModel } from '../src/utils/irfProfile.js';
import { buildHomeHealthProfileModel, buildHomeHealthRemovedModel } from '../src/utils/homeHealthProfile.js';

// Static SEO content for Home Health / IRF / LTACH provider and state pages.
//
// These routes used to be served only by the SPA rewrite to /index.html, so
// crawlers saw the homepage title and canonical for every provider URL and
// the client-side data fetch (/data/<setting>/...) is disallowed in
// robots.txt, which left the rendered page empty (soft 404). The functions
// below give each provider page its own title, description, self-canonical
// (via generate-seo-pages.js createPage) and a small static body block, the
// same pattern hospice stubs use, plus real content in the body.

export const POSTACUTE_SETTINGS = [
  {
    id: 'home-health',
    route: 'home-health',
    dataDir: 'home-health',
    reportLabel: 'Home Health Report',
    singular: 'home health agency',
    compareSource: 'CMS Home Health Compare',
  },
  {
    id: 'irf',
    route: 'irf',
    dataDir: 'irf',
    reportLabel: 'Inpatient Rehab Report',
    singular: 'inpatient rehabilitation facility',
    compareSource: 'CMS IRF Compare',
  },
  {
    id: 'ltach',
    route: 'ltach',
    dataDir: 'ltach',
    reportLabel: 'LTACH Report',
    singular: 'long-term acute care hospital',
    compareSource: 'CMS LTCH Compare',
  },
];

export const US_STATE_NAMES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California',
  CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia',
  FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois',
  IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana',
  ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota',
  MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada',
  NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
  NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma',
  OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina',
  SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont',
  VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin',
  WY: 'Wyoming', PR: 'Puerto Rico', VI: 'U.S. Virgin Islands',
  GU: 'Guam', MP: 'Northern Mariana Islands', AS: 'American Samoa',
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function postAcuteSeoTitle(provider, setting) {
  return `${provider.name} — ${setting.reportLabel} | The Oversight Report`;
}

export function postAcuteSeoDescription(provider, setting) {
  const place = [provider.city, provider.state].filter(Boolean).join(', ');
  const star = provider.quality && provider.quality.patient_care_star;
  const starText = star ? ` CMS quality-of-care star rating: ${star} of 5.` : '';
  return `${provider.name} in ${place}. Medicare-certified ${setting.singular}: ownership, services, and CMS quality data.${starText} Sourced from ${setting.compareSource}. Free.`;
}

const HH_SERVICE_LABELS = [
  ['nursing', 'Nursing care'],
  ['physical_therapy', 'Physical therapy'],
  ['occupational_therapy', 'Occupational therapy'],
  ['speech', 'Speech therapy'],
  ['medical_social', 'Medical social services'],
  ['home_health_aide', 'Home health aide'],
];

export function postAcuteBodyContent(provider, setting) {
  const stateCode = String(provider.state || '').toUpperCase();
  const stateName = US_STATE_NAMES[stateCode] || stateCode;
  const place = [provider.city, provider.state].filter(Boolean).join(', ');
  const star = provider.quality && provider.quality.patient_care_star;
  const facts = [];
  if (provider.address) {
    facts.push(`<li>Address: ${escapeHtml(provider.address)}, ${escapeHtml(place)} ${escapeHtml(provider.zip || '')}</li>`);
  }
  if (provider.phone) facts.push(`<li>Phone: ${escapeHtml(provider.phone)}</li>`);
  if (provider.ownership_type) facts.push(`<li>Ownership: ${escapeHtml(provider.ownership_type)}</li>`);
  if (provider.certification_date) facts.push(`<li>Medicare certification date: ${escapeHtml(provider.certification_date)}</li>`);
  if (star) facts.push(`<li>CMS quality-of-care star rating: ${escapeHtml(star)} of 5</li>`);
  if (provider.beds) facts.push(`<li>Beds: ${escapeHtml(provider.beds)}</li>`);
  if (provider.county) facts.push(`<li>County: ${escapeHtml(provider.county)}</li>`);

  let services = '';
  if (provider.services) {
    const offered = HH_SERVICE_LABELS.filter(([key]) => provider.services[key]).map(([, label]) => label);
    if (offered.length) {
      services = `<p>Services offered: ${offered.map(escapeHtml).join(', ')}.</p>`;
    }
  }

  return `
    <main style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:820px;margin:0 auto;padding:32px 24px;color:#0F172A;">
      <nav style="margin-bottom:24px;font-size:14px;">
        <a href="/${setting.route}" style="color:#4F46E5;text-decoration:none;">${escapeHtml(setting.reportLabel.replace(' Report', ''))}</a>
        ${stateCode ? ` &middot; <a href="/${setting.route}/state/${escapeHtml(stateCode)}" style="color:#4F46E5;text-decoration:none;">${escapeHtml(stateName)}</a>` : ''}
      </nav>
      <header style="margin-bottom:24px;">
        <h1 style="font-size:32px;line-height:1.15;margin:0 0 8px 0;">${escapeHtml(provider.name)}</h1>
        <p style="font-size:18px;color:#475569;margin:0;">${escapeHtml(place)} &middot; Medicare-certified ${escapeHtml(setting.singular)} &middot; CCN ${escapeHtml(provider.ccn)}</p>
      </header>
      ${facts.length ? `<ul style="font-size:16px;line-height:1.7;color:#1E293B;">${facts.join('')}</ul>` : ''}
      ${services}
      <p style="font-size:16px;line-height:1.6;color:#475569;">Quality measures, ownership, and services for ${escapeHtml(provider.name)} are sourced from ${escapeHtml(setting.compareSource)} and published by The Oversight Report. Free, no paywall.</p>
    </main>`;
}

// Basic facts embedded in the stub page as JSON. PostAcuteProviderPage
// falls back to this when the /data/ fetch fails (which is always the case
// for crawlers, since /data/ is robots-disallowed), so the rendered page
// shows a basic profile instead of a retry-only message.
//
// For the profiled settings (LTACH, IRF, home health), the fallback also
// carries the full measure set, the national figures, and the build meta,
// so the fallback render is the complete profile (the shared model),
// identical to the static body. Callers pass extras for those settings:
//   ltach:       { national, meta, stateProviderCount, sameCityCount }
//   irf:         { national, meta, stateProviderCount, sameCityCount }
//   home-health: { national, meta, stateProviderCount, sameCityCount }
// where the home-health meta also carries measurePeriods + surveyPeriod.
export function postAcuteFallbackData(provider, setting, extras = null) {
  const base = {
    setting: setting.id,
    ccn: provider.ccn,
    name: provider.name,
    address: provider.address || null,
    city: provider.city || null,
    state: provider.state || null,
    zip: provider.zip || null,
    phone: provider.phone || null,
    ownership_type: provider.ownership_type || null,
    certification_date: provider.certification_date || null,
    beds: provider.beds ?? null,
    county: provider.county || null,
    quality: {
      patient_care_star: provider.quality?.patient_care_star ?? null,
    },
    services: provider.services || null,
  };
  if (setting.id === 'ltach' && extras) {
    base.cms_region = provider.cms_region || null;
    base.measures = provider.measures || {};
    base.ltachNational = extras.national || {};
    base.ltachMeta = extras.meta || {};
    base.ltachStateCount = extras.stateProviderCount ?? null;
    base.ltachSameCityCount = extras.sameCityCount ?? 0;
  }
  if (setting.id === 'irf' && extras) {
    base.cms_region = provider.cms_region || null;
    base.quality = provider.quality || {};
    base.measures = provider.measures || {};
    base.irfNational = extras.national || {};
    base.irfMeta = extras.meta || {};
    base.irfStateCount = extras.stateProviderCount ?? null;
    base.irfSameCityCount = extras.sameCityCount ?? 0;
  }
  if (setting.id === 'home-health' && extras) {
    base.quality = provider.quality || {};
    base.survey = provider.survey || null;
    base.measures = provider.measures || {};
    base.hhNational = extras.national || {};
    base.hhMeta = extras.meta || {};
    base.hhStateCount = extras.stateProviderCount ?? null;
    base.hhSameCityCount = extras.sameCityCount ?? 0;
  }
  return base;
}

export function postAcuteFallbackScript(provider, setting, extras = null) {
  const json = JSON.stringify(postAcuteFallbackData(provider, setting, extras))
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
  return `<script type="application/json" id="postacute-provider-fallback">${json}</script>`;
}

// Directory snapshot embedded in each state stub page as JSON.
// PostAcuteStatePage fetches /data/<setting>/states/<CODE>.json, which is
// robots-disallowed, so crawlers always hit the fetch-failure branch; without
// this snapshot the rendered directory showed a false "0 listings" count and
// no entries. The snapshot carries the same public CMS entries and links as
// the state JSON, and the page labels it as a snapshot when it is used.
export function postAcuteStateFallbackData(setting, stateCode, providers) {
  return {
    setting: setting.id,
    state: String(stateCode || '').toUpperCase(),
    providers: (providers || [])
      .filter((p) => p && p.ccn && p.name)
      .map((p) => ({
        ccn: p.ccn,
        name: p.name,
        city: p.city || null,
        state: p.state || null,
        zip: p.zip || null,
        phone: p.phone || null,
        quality: {
          patient_care_star: p.quality?.patient_care_star ?? null,
          dtc_risk_standardized_pct: p.quality?.dtc_risk_standardized_pct ?? null,
        },
        survey: {
          summary_star: p.survey?.summary_star ?? null,
        },
      })),
  };
}

export function postAcuteStateFallbackScript(setting, stateCode, providers) {
  const json = JSON.stringify(postAcuteStateFallbackData(setting, stateCode, providers))
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
  return `<script type="application/json" id="postacute-state-fallback">${json}</script>`;
}

export function postAcuteStateBodyContent(setting, stateCode, providers) {
  const stateName = US_STATE_NAMES[stateCode] || stateCode;
  const items = providers
    .filter((p) => p && p.ccn && p.name)
    .map((p) => `<li><a href="/${setting.route}/${encodeURIComponent(p.ccn)}" style="color:#4F46E5;text-decoration:none;">${escapeHtml(p.name)}</a> — ${escapeHtml(p.city || '')}</li>`)
    .join('');
  return `
    <main style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:820px;margin:0 auto;padding:32px 24px;color:#0F172A;">
      <header style="margin-bottom:24px;">
        <h1 style="font-size:32px;line-height:1.15;margin:0 0 8px 0;">${escapeHtml(stateName)} ${escapeHtml(setting.singular)} directory</h1>
        <p style="font-size:18px;color:#475569;margin:0;">${providers.length} Medicare-certified ${escapeHtml(setting.singular)} listings in ${escapeHtml(stateName)}, sourced from ${escapeHtml(setting.compareSource)}.</p>
      </header>
      <ul style="font-size:16px;line-height:1.7;color:#1E293B;">${items}</ul>
    </main>`;
}

// ── LTACH v4.1 profile (static rendering of the shared model) ──────────────
//
// The LTACH provider page implements the v4.1 design (Dec 27, 2026): the
// same buildLtachProfileModel() model the SPA renders, so the static stub
// and the live page carry identical content. Home Health and IRF keep the
// generic body above.

const LTACH_PROFILE_CSS = `
.lp{font-family:"Plus Jakarta Sans",-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#0F172A;background:#fff;max-width:820px;margin:0 auto;padding:0 0 8px;}
.lp nav.lp-jump{position:sticky;top:0;background:#fff;border-bottom:1px solid #D7E0EA;padding:6px 8px;display:flex;flex-wrap:wrap;gap:4px;z-index:5;}
.lp nav.lp-jump a{font-size:13px;padding:8px 10px;min-height:40px;display:inline-flex;align-items:center;border:1px solid #D7E0EA;border-radius:999px;text-decoration:none;color:#2B6CB0;}
.lp section{padding:18px 16px;border-bottom:8px solid #F8FAFC;scroll-margin-top:108px;}
.lp .lp-eyebrow{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#64748B;margin:0 0 4px;}
.lp h1,.lp h2{font-family:"DM Serif Display",Georgia,"Times New Roman",serif;font-weight:400;}
.lp h1{font-size:26px;line-height:1.2;margin:0 0 6px;}
.lp h2{font-size:21px;margin:0 0 10px;}
.lp h3{font-size:15px;margin:16px 0 4px;}
.lp p,.lp li{font-size:15px;line-height:1.45;}
.lp .lp-addr{margin:0 0 2px;}
.lp .lp-meta{color:#64748B;font-size:13px;margin:0;}
.lp .lp-scope{color:#64748B;font-size:13px;margin:6px 0 0;}
.lp .lp-fresh{font-size:13px;background:#F8FAFC;border:1px solid #D7E0EA;border-radius:8px;padding:8px 10px;margin:12px 0 0;}
.lp .lp-facts{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px;}
.lp .lp-fact{border:1px solid #D7E0EA;border-radius:8px;padding:8px 10px;}
.lp .lp-fact b{display:block;font-size:16px;}
.lp .lp-fact span{font-size:12px;color:#64748B;}
.lp .lp-card{border:1px solid #D7E0EA;border-radius:12px;padding:14px;margin:12px 0;background:#fff;box-shadow:0 1px 3px rgba(15,23,42,.08);}
.lp .lp-big{font-size:28px;font-weight:700;letter-spacing:-.01em;}
.lp .lp-lbl{font-weight:600;font-size:15px;}
.lp .lp-verdict{display:inline-block;font-size:12px;font-weight:600;background:#E8EDF2;border:1px solid #0F172A;border-radius:999px;padding:3px 9px;margin:6px 0;}
.lp .lp-expl{font-size:13px;color:#475569;margin:6px 0 0;}
.lp .lp-fnote{font-size:13px;color:#475569;margin:10px 0 0;border-left:3px solid #D7E0EA;padding:2px 8px;}
.lp .lp-row{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px dashed #D7E0EA;}
.lp .lp-row:last-child{border-bottom:none;}
.lp .lp-row .lp-v{font-weight:700;white-space:nowrap;}
.lp .lp-row small{display:block;color:#64748B;font-weight:400;}
.lp details.lp-spending{border:1px solid #D7E0EA;border-radius:12px;margin:14px 0;background:#fbfbfb;box-shadow:0 1px 3px rgba(15,23,42,.08);}
.lp details.lp-spending summary{font-weight:600;font-size:15px;padding:12px 14px;min-height:44px;display:flex;align-items:center;cursor:pointer;}
.lp .lp-spend-body{padding:0 14px 14px;}
.lp .lp-spend-body .lp-big{font-size:28px;font-weight:700;letter-spacing:-.01em;}
.lp details.lp-defs{margin:8px 0 0;}
.lp details.lp-defs summary{font-size:13px;font-weight:600;color:#2B6CB0;cursor:pointer;padding:6px 0;}
.lp .lp-ask li{margin:6px 0;}
.lp a{color:#2B6CB0;}
.lp .lp-src{font-size:12px;color:#64748B;}
.lp ul{padding-left:18px;margin:6px 0;}
@media (min-width:900px){
.lp{max-width:1140px;}
.lp section{padding:26px 32px;scroll-margin-top:76px;}
.lp h1{font-size:32px;}
.lp h2{font-size:24px;}
.lp h3{font-size:16px;}
.lp .lp-facts{grid-template-columns:repeat(4,1fr);gap:10px;}
.lp .lp-cards{display:grid;grid-template-columns:1fr 1fr;gap:14px;align-items:start;}
.lp .lp-cards .lp-card{margin:0;}
.lp .lp-ask{columns:2;column-gap:32px;}
.lp .lp-ask li{break-inside:avoid;}
.lp details.lp-spending{max-width:720px;}
.lp .lp-fnote,.lp .lp-expl{max-width:860px;}
}`;

function lpRow(row) {
  const value = row.value != null
    ? `<span class="lp-v">${escapeHtml(row.value)}</span>`
    : `<span class="lp-v">${escapeHtml(row.missingText || 'Not Available')}</span>`;
  const sub = row.sub ? `<small>${escapeHtml(row.sub)}</small>` : '';
  const fnote = row.footnoteNote && row.value != null
    ? `<p class="lp-expl">CMS footnote: ${escapeHtml(row.footnoteNote)}</p>`
    : '';
  const note = row.note ? `<p class="lp-expl">${escapeHtml(row.note)}</p>` : '';
  const src = row.sourceLine ? `<p class="lp-src">${escapeHtml(row.sourceLine)}</p>` : '';
  return `<div class="lp-row"><div>${escapeHtml(row.label)}${sub}</div>${value}</div>${fnote}${note}${src}`;
}

function lpCard(card) {
  const big = card.value != null
    ? `<div class="lp-big">${escapeHtml(card.value)}</div>`
    : `<div class="lp-big" style="font-size:20px;">${escapeHtml(card.missingText || 'Not Available')}</div>`;
  const verdict = card.verdict ? `<span class="lp-verdict">${escapeHtml(card.verdict)}</span>` : '';
  const ci = card.ciText ? `<p class="lp-expl">${escapeHtml(card.ciText)}</p>` : '';
  const expl = card.explainer ? `<p class="lp-expl">${escapeHtml(card.explainer)}</p>` : '';
  const fnote = card.footnoteNote && card.value != null
    ? `<p class="lp-expl">CMS footnote: ${escapeHtml(card.footnoteNote)}</p>`
    : '';
  const defs = card.definition
    ? `<details class="lp-defs"><summary>How CMS defines this</summary><p class="lp-expl">${escapeHtml(card.definition)}</p></details>`
    : '';
  return `<div class="lp-card"><div class="lp-lbl">${escapeHtml(card.label)}</div>${big}${verdict}${ci}${expl}${fnote}${defs}<p class="lp-src">${escapeHtml(card.sourceLine)}</p></div>`;
}

export function ltachProfileBodyContent(provider, national, meta, context) {
  const m = buildLtachProfileModel(provider, national, meta, context);
  const place = [m.city, m.state].filter(Boolean).join(', ');

  let spending = '';
  if (m.spending && m.spending.score) {
    spending = `
    <details class="lp-spending">
      <summary>Medicare spending for this hospital's stays: cost context, not a quality grade</summary>
      <div class="lp-spend-body">
        <div class="lp-lbl">Medicare spending per patient stay</div>
        <div class="lp-big">${escapeHtml(m.spending.score)}</div>
        ${m.spending.nationalText ? `<span class="lp-verdict">${escapeHtml(m.spending.nationalText)}</span>` : ''}
        <p class="lp-expl">${escapeHtml(m.spending.explainer)}</p>
        ${m.spending.episodes ? `<div class="lp-row"><div>Medicare spending episodes counted for this hospital<small>Stays CMS counted for this hospital in this measure and period</small></div><span class="lp-v">${escapeHtml(m.spending.episodes)}</span></div>` : ''}
        <p class="lp-src">${escapeHtml(m.spending.sourceLine)}</p>
      </div>
    </details>`;
  } else if (m.spending && m.spending.missingText) {
    spending = `<p class="lp-fnote">Medicare spending for this hospital's stays: ${escapeHtml(m.spending.missingText)}.</p>`;
  }

  const infectionRows = m.infections.rows.map((row) => {
    const base = lpRow({ label: row.label, value: row.value, missingText: row.missingText, sub: row.countsText, footnoteNote: row.footnoteNote });
    const verdict = row.verdictLine ? `<p class="lp-src">${escapeHtml(row.verdictLine)}</p>` : '';
    return base + verdict;
  }).join('\n    ');

  const mob = m.recovery.mobility;
  const mobilityBlock = `
    <h3>${escapeHtml(mob.heading)}</h3>
    ${lpRow({ label: 'Adjusted change in mobility score', value: mob.value, missingText: mob.missingText, sub: mob.sub, footnoteNote: mob.footnoteNote })}
    <details class="lp-defs"><summary>Which patients this covers</summary><p class="lp-expl">${escapeHtml(mob.definition)}</p></details>
    ${mob.sourceLine ? `<p class="lp-src">${escapeHtml(mob.sourceLine)}</p>` : ''}`;

  const vent = m.recovery.vent;
  const ventBlock = `
    <h3>${escapeHtml(vent.heading)}</h3>
    ${lpRow(vent)}`;

  const sbt = m.recovery.breathingTrials;
  const sbtBlock = `
    <h3>${escapeHtml(sbt.heading)}</h3>
    ${sbt.rows.map((r) => lpRow(r)).join('\n    ')}
    <p class="lp-expl">${escapeHtml(sbt.explainer)}</p>
    <p class="lp-src">${escapeHtml(sbt.sourceLine)}</p>`;

  const df = m.recovery.dischargeFunction;
  const dfBlock = `
    <h3>${escapeHtml(df.heading)}</h3>
    ${lpRow(df)}`;

  const otherBlock = `
    <h3>Other safety and function measures</h3>
    ${m.recovery.otherRows.map((r) => lpRow(r)).join('\n    ')}
    <p class="lp-fnote">${escapeHtml(m.recovery.missingNote)}</p>`;

  return `<style>${LTACH_PROFILE_CSS}</style>
<div class="lp">
  <nav class="lp-jump" aria-label="Page sections">
    <a href="#overview">Overview</a>
    <a href="#glance">Outcomes</a>
    <a href="#infections">Infections</a>
    <a href="#recovery">Recovery</a>
    <a href="#handoffs">Handoffs</a>
    <a href="#questions">Questions</a>
  </nav>

  <section id="overview" aria-label="Overview">
    <p class="lp-eyebrow">Long-term acute care hospital${m.county ? ` · ${escapeHtml(m.county)} County, ${escapeHtml(m.stateName)}` : ''}</p>
    <h1>${escapeHtml(m.name)}</h1>
    <p class="lp-addr">${escapeHtml(m.address)}<br>${escapeHtml(place)} ${escapeHtml(m.zip)}</p>
    <p class="lp-meta">${escapeHtml(m.phone)} · CCN ${escapeHtml(m.ccn)}</p>
    <p class="lp-scope">${escapeHtml(m.scopeText)}</p>
    <div class="lp-facts">
      ${m.facts.map((f) => `<div class="lp-fact"><b>${escapeHtml(f.value)}</b>${f.label ? `<span>${escapeHtml(f.label)}</span>` : ''}</div>`).join('\n      ')}
    </div>
    <p class="lp-fresh">${escapeHtml(m.freshness)}</p>
    <p class="lp-src">${escapeHtml(m.identityNote)}</p>
  </section>

  <section id="glance" aria-label="At a glance">
    <p class="lp-eyebrow">At a glance</p>
    <h2>The two outcomes families ask about first</h2>
    <div class="lp-cards">
    ${m.cards.map(lpCard).join('\n    ')}
    </div>
    <p class="lp-fnote">${escapeHtml(m.outcomeNote)}</p>
    ${spending}
  </section>

  <section id="infections" aria-label="Infections">
    <p class="lp-eyebrow">Safety</p>
    <h2>Infections (standardized infection ratios)</h2>
    <details class="lp-defs">
      <summary>What is a standardized infection ratio (SIR)?</summary>
      <p class="lp-expl">${escapeHtml(m.infections.definition)}</p>
    </details>
    ${infectionRows}
    <p class="lp-src">${escapeHtml(m.infections.sourceLine)}</p>
    <p class="lp-fnote">${escapeHtml(m.infections.caveat)}</p>
  </section>

  <section id="recovery" aria-label="Function and ventilator outcomes">
    <p class="lp-eyebrow">Recovery</p>
    <h2>Function, mobility, and ventilator outcomes</h2>
    ${mobilityBlock}
    ${ventBlock}
    ${sbtBlock}
    ${dfBlock}
    ${otherBlock}
  </section>

  <section id="handoffs" aria-label="Care process and transitions">
    <p class="lp-eyebrow">Handoffs</p>
    <h2>Care process and discharge handoffs</h2>
    ${m.handoffs.rows.map((r) => lpRow(r)).join('\n    ')}
    <p class="lp-fnote">${escapeHtml(m.handoffs.missingNote)}</p>
    <p class="lp-fnote">${escapeHtml(m.handoffs.footnoteDictionary)}</p>
  </section>

  <section id="questions" aria-label="Questions to ask">
    <p class="lp-eyebrow">For families and discharge planners</p>
    <h2>Questions to ask, and what the data cannot tell you</h2>
    <h3>General questions to ask any LTACH (not specific to this hospital)</h3>
    <ul class="lp-ask">
      ${m.questions.map((q) => `<li>${escapeHtml(q)}</li>`).join('\n      ')}
    </ul>
    <h3>What CMS data does not cover</h3>
    <p>${escapeHtml(m.notCovered)}</p>
    <h3>Other options</h3>
    <p>${escapeHtml(m.otherOptions.intro)} <a href="/ltach/state/${escapeHtml(m.state)}">${escapeHtml(m.otherOptions.directoryText)}</a></p>
  </section>

  <section aria-label="Source">
    <p class="lp-eyebrow">Source and method</p>
    <p class="lp-src">${escapeHtml(m.sourceText)}</p>
  </section>
</div>`;
}

// Embedded record for a removed LTACH provider's stub page. The SPA reads
// it when the CCN is absent from the current data, so the rendered page
// shows the same dated "not in current CMS file" notice as the static body
// instead of a not-found message.
export function ltachRemovedFallbackScript(record, meta) {
  const json = JSON.stringify({ setting: 'ltach', removed: record, meta: meta || {} })
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
  return `<script type="application/json" id="ltach-removed-notice">${json}</script>`;
}

export function ltachRemovedBodyContent(record, meta) {
  const m = buildLtachRemovedModel(record, meta);
  return `<style>${LTACH_PROFILE_CSS}</style>
<div class="lp">
  <section aria-label="Not in current CMS file">
    <p class="lp-eyebrow">Long-term acute care hospital · ${escapeHtml(m.county ? `${m.county} County, ` : '')}${escapeHtml(m.stateName)}</p>
    <h1>${escapeHtml(m.name)}</h1>
    <p class="lp-meta">CCN ${escapeHtml(m.ccn)}</p>
    <h2>${escapeHtml(m.heading)}</h2>
    <p>${escapeHtml(m.notice)}</p>
    ${m.facts.length ? `<div class="lp-facts">${m.facts.map((f) => `<div class="lp-fact"><b style="font-size:14px;">${escapeHtml(f.value)}</b><span>${escapeHtml(f.label)}</span></div>`).join('')}</div>` : ''}
    <p><a href="/ltach/state/${escapeHtml(m.state)}">See the ${escapeHtml(m.stateName)} LTACH directory</a> for hospitals in the current CMS file.</p>
    <p class="lp-src">${escapeHtml(m.sourceText)}</p>
  </section>
</div>`;
}

export function postAcuteStateSeoTitle(setting, stateCode) {
  const stateName = US_STATE_NAMES[stateCode] || stateCode;
  return `${stateName} ${setting.reportLabel.replace(' Report', '')} Directory | The Oversight Report`;
}

// ── IRF and Home Health profiles (static rendering of the shared models) ──
//
// Same pattern as the LTACH v4.1 profile above: buildIrfProfileModel /
// buildHomeHealthProfileModel produce the model, this renders it to
// static HTML, and the SPA components render the identical model.

function lpSpendingBlock(spending, { summaryText, valueLabel, episodesLabel, missingPrefix }) {
  if (spending && spending.score) {
    return `
    <details class="lp-spending">
      <summary>${escapeHtml(summaryText)}</summary>
      <div class="lp-spend-body">
        <div class="lp-lbl">${escapeHtml(valueLabel)}</div>
        <div class="lp-big">${escapeHtml(spending.score)}</div>
        ${spending.nationalText ? `<span class="lp-verdict">${escapeHtml(spending.nationalText)}</span>` : ''}
        <p class="lp-expl">${escapeHtml(spending.explainer)}</p>
        ${spending.episodes ? `<div class="lp-row"><div>${escapeHtml(episodesLabel)}<small>Stays CMS counted for this provider in this measure and period</small></div><span class="lp-v">${escapeHtml(spending.episodes)}</span></div>` : ''}
        <p class="lp-src">${escapeHtml(spending.sourceLine)}</p>
      </div>
    </details>`;
  }
  if (spending && spending.missingText) {
    return `<p class="lp-fnote">${escapeHtml(missingPrefix)}: ${escapeHtml(spending.missingText)}.</p>`;
  }
  return '';
}

function lpOverviewSection(m, eyebrowLabel, extraLine) {
  const place = [m.city, m.state].filter(Boolean).join(', ');
  return `
  <section id="overview" aria-label="Overview">
    <p class="lp-eyebrow">${escapeHtml(eyebrowLabel)}${m.county ? ` · ${escapeHtml(m.county)} County, ${escapeHtml(m.stateName)}` : ''}</p>
    <h1>${escapeHtml(m.name)}</h1>
    <p class="lp-addr">${escapeHtml(m.address)}<br>${escapeHtml(place)} ${escapeHtml(m.zip)}</p>
    <p class="lp-meta">${escapeHtml(m.phone)} · CCN ${escapeHtml(m.ccn)}</p>
    <p class="lp-scope">${escapeHtml(m.scopeText)}</p>
    ${extraLine ? `<p class="lp-scope">${escapeHtml(extraLine)}</p>` : ''}
    <div class="lp-facts">
      ${m.facts.map((f) => `<div class="lp-fact"><b>${escapeHtml(f.value)}</b>${f.label ? `<span>${escapeHtml(f.label)}</span>` : ''}</div>`).join('\n      ')}
    </div>
    <p class="lp-fresh">${escapeHtml(m.freshness)}</p>
    <p class="lp-src">${escapeHtml(m.identityNote)}</p>
  </section>`;
}

function lpQuestionsSection(m, setting, audienceLabel) {
  return `
  <section id="questions" aria-label="Questions to ask">
    <p class="lp-eyebrow">For families and discharge planners</p>
    <h2>Questions to ask, and what the data cannot tell you</h2>
    <h3>General questions to ask any ${escapeHtml(audienceLabel)}</h3>
    <ul class="lp-ask">
      ${m.questions.map((q) => `<li>${escapeHtml(q)}</li>`).join('\n      ')}
    </ul>
    <h3>What CMS data does not cover</h3>
    <p>${escapeHtml(m.notCovered)}</p>
    <h3>Other options</h3>
    <p>${escapeHtml(m.otherOptions.intro)} <a href="/${escapeHtml(setting.route)}/state/${escapeHtml(m.state)}">${escapeHtml(m.otherOptions.directoryText)}</a></p>
  </section>

  <section aria-label="Source">
    <p class="lp-eyebrow">Source and method</p>
    <p class="lp-src">${escapeHtml(m.sourceText)}</p>
  </section>`;
}

export function irfProfileBodyContent(provider, national, meta, context) {
  const m = buildIrfProfileModel(provider, national, meta, context);
  const setting = POSTACUTE_SETTINGS.find((s) => s.id === 'irf');

  const spending = lpSpendingBlock(m.spending, {
    summaryText: "Medicare spending for this facility's stays: cost context, not a quality grade",
    valueLabel: 'Medicare spending per episode',
    episodesLabel: 'Medicare spending episodes counted for this facility',
    missingPrefix: "Medicare spending for this facility's stays",
  });

  const infectionRows = m.infections.rows.map((row) => {
    const base = lpRow({ label: row.label, value: row.value, missingText: row.missingText, sub: row.countsText, footnoteNote: row.footnoteNote });
    const verdict = row.verdictLine ? `<p class="lp-src">${escapeHtml(row.verdictLine)}</p>` : '';
    return base + verdict;
  }).join('\n    ');

  return `<style>${LTACH_PROFILE_CSS}</style>
<div class="lp">
  <nav class="lp-jump" aria-label="Page sections">
    <a href="#overview">Overview</a>
    <a href="#glance">Outcomes</a>
    <a href="#infections">Infections</a>
    <a href="#function">Function</a>
    <a href="#handoffs">Handoffs</a>
    <a href="#questions">Questions</a>
  </nav>
  ${lpOverviewSection(m, 'Inpatient rehabilitation facility', null)}

  <section id="glance" aria-label="At a glance">
    <p class="lp-eyebrow">At a glance</p>
    <h2>The outcomes families ask about first</h2>
    <div class="lp-cards">
    ${m.cards.map(lpCard).join('\n    ')}
    </div>
    <p class="lp-fnote">${escapeHtml(m.outcomeNote)}</p>
    ${spending}
  </section>

  <section id="infections" aria-label="Infections">
    <p class="lp-eyebrow">Safety</p>
    <h2>Infections (standardized infection ratios)</h2>
    <details class="lp-defs">
      <summary>What is a standardized infection ratio (SIR)?</summary>
      <p class="lp-expl">${escapeHtml(m.infections.definition)}</p>
    </details>
    ${infectionRows}
    <p class="lp-src">${escapeHtml(m.infections.sourceLine)}</p>
    <p class="lp-fnote">${escapeHtml(m.infections.caveat)}</p>
  </section>

  <section id="function" aria-label="Function and safety outcomes">
    <p class="lp-eyebrow">Recovery</p>
    <h2>Function and safety outcomes</h2>
    ${m.functionSection.rows.map((r) => lpRow(r)).join('\n    ')}
    <p class="lp-fnote">${escapeHtml(m.functionSection.missingNote)}</p>
  </section>

  <section id="handoffs" aria-label="Care process and transitions">
    <p class="lp-eyebrow">Handoffs</p>
    <h2>Care process and discharge handoffs</h2>
    ${m.handoffs.rows.map((r) => lpRow(r)).join('\n    ')}
    <p class="lp-fnote">${escapeHtml(m.handoffs.missingNote)}</p>
    <p class="lp-fnote">${escapeHtml(m.handoffs.footnoteDictionary)}</p>
  </section>
  ${lpQuestionsSection(m, setting, 'inpatient rehab facility (not specific to this facility)')}
</div>`;
}

export function homeHealthProfileBodyContent(provider, national, meta, context) {
  const m = buildHomeHealthProfileModel(provider, national, meta, context);
  const setting = POSTACUTE_SETTINGS.find((s) => s.id === 'home-health');

  const spending = lpSpendingBlock(m.spending, {
    summaryText: "Medicare spending for this agency's episodes: cost context, not a quality grade",
    valueLabel: 'Medicare spending per episode',
    episodesLabel: 'Home health episodes counted for this agency',
    missingPrefix: "Medicare spending for this agency's episodes",
  });

  return `<style>${LTACH_PROFILE_CSS}</style>
<div class="lp">
  <nav class="lp-jump" aria-label="Page sections">
    <a href="#overview">Overview</a>
    <a href="#glance">Outcomes</a>
    <a href="#process">Care measures</a>
    <a href="#survey">Survey</a>
    <a href="#questions">Questions</a>
  </nav>
  ${lpOverviewSection(m, 'Home health agency', m.servicesLine)}

  <section id="glance" aria-label="At a glance">
    <p class="lp-eyebrow">At a glance</p>
    <h2>The outcomes families ask about first</h2>
    <div class="lp-cards">
    ${m.cards.map(lpCard).join('\n    ')}
    </div>
    <p class="lp-fnote">${escapeHtml(m.outcomeNote)}</p>
    ${spending}
  </section>

  <section id="process" aria-label="Care process and improvement measures">
    <p class="lp-eyebrow">Care measures</p>
    <h2>How care was delivered, and how patients improved</h2>
    ${m.process.groups.map((g) => `<h3>${escapeHtml(g.heading)}</h3>\n    ${g.rows.map((r) => lpRow(r)).join('\n    ')}`).join('\n    ')}
  </section>

  <section id="survey" aria-label="Patient survey results">
    <p class="lp-eyebrow">Patient survey</p>
    <h2>What patients and families reported (HHCAHPS)</h2>
    ${m.surveySection.rows.map((r) => lpRow(r)).join('\n    ')}
    <p class="lp-src">${escapeHtml(m.surveySection.sourceLine)}</p>
    <p class="lp-fnote">${escapeHtml(m.surveySection.footnoteDictionary)}</p>
  </section>
  ${lpQuestionsSection(m, setting, 'home health agency (not specific to this agency)')}
</div>`;
}

// ── removed providers, all settings ─────────────────────────────────────────

const REMOVED_MODEL_BUILDERS = {
  ltach: buildLtachRemovedModel,
  irf: buildIrfRemovedModel,
  'home-health': buildHomeHealthRemovedModel,
};

const REMOVED_EYEBROW_LABELS = {
  ltach: 'Long-term acute care hospital',
  irf: 'Inpatient rehabilitation facility',
  'home-health': 'Home health agency',
};

const REMOVED_DIRECTORY_SUFFIX = {
  ltach: 'for hospitals in the current CMS file.',
  irf: 'for facilities in the current CMS file.',
  'home-health': 'for agencies in the current CMS file.',
};

// Embedded record for a removed provider's stub page, any setting. LTACH
// keeps its original element id; the other settings use the shared id.
// The SPA reads it when the CCN is absent from the current data, so the
// rendered page shows the same dated notice as the static body.
export function postAcuteRemovedFallbackScript(setting, record, meta) {
  const json = JSON.stringify({ setting: setting.id, removed: record, meta: meta || {} })
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
  const id = setting.id === 'ltach' ? 'ltach-removed-notice' : 'postacute-removed-notice';
  return `<script type="application/json" id="${id}">${json}</script>`;
}

export function postAcuteRemovedBodyContent(setting, record, meta) {
  if (setting.id === 'ltach') return ltachRemovedBodyContent(record, meta);
  const build = REMOVED_MODEL_BUILDERS[setting.id] || buildLtachRemovedModel;
  const m = build(record, meta);
  const directoryName = setting.id === 'irf' ? `${m.stateName} inpatient rehab` : `${m.stateName} home health`;
  return `<style>${LTACH_PROFILE_CSS}</style>
<div class="lp">
  <section aria-label="Not in current CMS file">
    <p class="lp-eyebrow">${escapeHtml(REMOVED_EYEBROW_LABELS[setting.id] || '')} · ${escapeHtml(m.county ? `${m.county} County, ` : '')}${escapeHtml(m.stateName)}</p>
    <h1>${escapeHtml(m.name)}</h1>
    <p class="lp-meta">CCN ${escapeHtml(m.ccn)}</p>
    <h2>${escapeHtml(m.heading)}</h2>
    <p>${escapeHtml(m.notice)}</p>
    ${m.facts.length ? `<div class="lp-facts">${m.facts.map((f) => `<div class="lp-fact"><b style="font-size:14px;">${escapeHtml(f.value)}</b><span>${escapeHtml(f.label)}</span></div>`).join('')}</div>` : ''}
    <p><a href="/${escapeHtml(setting.route)}/state/${escapeHtml(m.state)}">See the ${escapeHtml(directoryName)} directory</a> ${escapeHtml(REMOVED_DIRECTORY_SUFFIX[setting.id] || '')}</p>
    <p class="lp-src">${escapeHtml(m.sourceText)}</p>
  </section>
</div>`;
}
export function postAcuteStateSeoDescription(setting, stateCode, count) {
  const stateName = US_STATE_NAMES[stateCode] || stateCode;
  return `${count} Medicare-certified ${setting.singular} listings in ${stateName} with CMS quality data, ownership, and services. Sourced from ${setting.compareSource}. Free.`;
}
