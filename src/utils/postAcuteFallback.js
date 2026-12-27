// Embedded provider fallback for post-acute provider pages.
//
// Each prerendered provider stub embeds its basic CMS facts in a
// <script type="application/json" id="postacute-provider-fallback"> block
// (see scripts/postacute-prerender.js). Crawlers cannot fetch the /data/
// JSON (robots-disallowed), so when the live fetch fails the provider page
// renders this basic profile instead of a retry-only message. Normal
// visitors never see it: a successful fetch renders the full page.

export function parseEmbeddedProviderFallback(text, { settingId, ccn } = {}) {
  if (!text) return null;
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  if (!data.name || !data.ccn) return null;
  // The stub belongs to one provider on one setting. Refuse stale data
  // after client-side navigation to a different provider or setting.
  if (settingId && data.setting !== settingId) return null;
  if (ccn && String(data.ccn).toUpperCase() !== String(ccn).toUpperCase()) return null;
  return data;
}

export function readEmbeddedProviderFallback(settingId, ccn) {
  if (typeof document === 'undefined') return null;
  const el = document.getElementById('postacute-provider-fallback');
  if (!el) return null;
  return parseEmbeddedProviderFallback(el.textContent, { settingId, ccn });
}

// Embedded state directory snapshot for post-acute state pages.
//
// Each prerendered state stub embeds its CMS directory entries in a
// <script type="application/json" id="postacute-state-fallback"> block (see
// scripts/postacute-prerender.js). When the /data/ state fetch fails (always
// the case for crawlers), PostAcuteStatePage renders this snapshot, labeled
// as a snapshot, instead of a false zero count and an empty directory.

export function parseEmbeddedStateFallback(text, { settingId, stateCode } = {}) {
  if (!text) return null;
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  if (!Array.isArray(data.providers) || data.providers.length === 0) return null;
  if (!data.providers.every((p) => p && p.ccn && p.name)) return null;
  // The stub belongs to one state in one setting. Refuse a stale snapshot
  // after client-side navigation to a different state or setting.
  if (settingId && data.setting !== settingId) return null;
  if (stateCode && String(data.state || '').toUpperCase() !== String(stateCode).toUpperCase()) return null;
  return data;
}

export function readEmbeddedStateFallback(settingId, stateCode) {
  if (typeof document === 'undefined') return null;
  const el = document.getElementById('postacute-state-fallback');
  if (!el) return null;
  return parseEmbeddedStateFallback(el.textContent, { settingId, stateCode });
}

// Embedded removed-provider notice for LTACH stub pages. A provider that
// was in the previous CMS file but is not in the current one keeps its URL
// with a dated, neutral "not in current CMS file" notice; the stub embeds
// the record in a <script type="application/json" id="ltach-removed-notice">
// block (see scripts/postacute-prerender.js) so the SPA renders the notice
// instead of a not-found message.

export function parseEmbeddedRemovedNotice(text, { ccn } = {}) {
  if (!text) return null;
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  if (data.setting !== 'ltach') return null;
  const record = data.removed;
  if (!record || !record.ccn || !record.name) return null;
  if (ccn && String(record.ccn).toUpperCase() !== String(ccn).toUpperCase()) return null;
  return { record, meta: data.meta || {} };
}

export function readEmbeddedRemovedNotice(ccn) {
  if (typeof document === 'undefined') return null;
  const el = document.getElementById('ltach-removed-notice');
  if (!el) return null;
  return parseEmbeddedRemovedNotice(el.textContent, { ccn });
}
