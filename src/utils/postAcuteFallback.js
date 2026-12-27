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
