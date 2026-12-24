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
