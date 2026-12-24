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
export function postAcuteFallbackData(provider, setting) {
  return {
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
}

export function postAcuteFallbackScript(provider, setting) {
  const json = JSON.stringify(postAcuteFallbackData(provider, setting))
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

export function postAcuteStateSeoTitle(setting, stateCode) {
  const stateName = US_STATE_NAMES[stateCode] || stateCode;
  return `${stateName} ${setting.reportLabel.replace(' Report', '')} Directory | The Oversight Report`;
}

export function postAcuteStateSeoDescription(setting, stateCode, count) {
  const stateName = US_STATE_NAMES[stateCode] || stateCode;
  return `${count} Medicare-certified ${setting.singular} listings in ${stateName} with CMS quality data, ownership, and services. Sourced from ${setting.compareSource}. Free.`;
}
