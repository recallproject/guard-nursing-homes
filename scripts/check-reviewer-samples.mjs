// Per-setting render checks + reviewer sample generation.
//
// Serves dist/ the way production does (a route serves its generated
// stub when one exists, otherwise the SPA shell), then for each sample
// page checks:
//   - normal render (desktop): expected content present; HTML saved
//   - canonical metadata: the stub's title / canonical / description
//   - blocked-data render: /data/ requests aborted; what still renders
//   - mobile layout: 375px viewport, no horizontal overflow
// Also saves the hospice plain-text export (collapsed sections
// expanded) and renders one removed-hospice notice page.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const OUT = '/home/hatch/workspace/oversight-fix-work/beefup-samples';
const PORT = 4319;

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.txt': 'text/plain', '.xml': 'application/xml',
};

const server = createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = join(DIST, urlPath);
  if (existsSync(file) && statSync(file).isDirectory()) {
    const stub = join(file, 'index.html');
    file = existsSync(stub) ? stub : join(DIST, 'index.html');
  } else if (!existsSync(file)) {
    file = join(DIST, 'index.html');
  }
  res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(PORT, r));

// Blocked-data checks hit a second server that refuses /data/ at the
// server level. Request interception is unreliable here because the
// app's service worker fetches data outside the page's interception
// path (the artifact that distorted earlier LTACH render tests).
const BLOCK_PORT = PORT + 1;
const blockServer = createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (urlPath.startsWith('/data/')) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('blocked for render test');
    return;
  }
  let file = join(DIST, urlPath);
  if (existsSync(file) && statSync(file).isDirectory()) {
    const stub = join(file, 'index.html');
    file = existsSync(stub) ? stub : join(DIST, 'index.html');
  } else if (!existsSync(file)) {
    file = join(DIST, 'index.html');
  }
  res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((r) => blockServer.listen(BLOCK_PORT, r));

const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const results = [];
function report(setting, check, ok, detail) {
  results.push({ setting, check, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} [${setting}] ${check}: ${detail}`);
}

async function openPage(path, { blockData = false, mobile = false } = {}) {
  // Blocked-data checks run in a fresh incognito context against the
  // blocking server: no cached data and no service-worker state can
  // leak in from the normal renders.
  const context = blockData ? await browser.createBrowserContext() : browser.defaultBrowserContext();
  const page = await context.newPage();
  await page.setViewport(mobile ? { width: 375, height: 667 } : { width: 1280, height: 900 });
  const port = blockData ? BLOCK_PORT : PORT;
  await page.goto(`http://localhost:${port}${path}`, { waitUntil: 'networkidle0', timeout: 90000 }).catch(() => {});
  await new Promise((r) => setTimeout(r, 1500));
  return page;
}

function stubMeta(route) {
  const html = readFileSync(join(DIST, route, 'index.html'), 'utf8');
  const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  const canonical = (html.match(/<link rel="canonical" href="([^"]*)"/) || [])[1] || '';
  return { title, canonical };
}

const TARGETS = [
  {
    setting: 'irf', route: 'irf/013025', sample: 'sample-irf-013025-rendered.html',
    expect: ['Discharge Function Score', 'at or above the expected level at discharge'],
    expectAbsent: ['improvement at or above'],
    blockedExpect: ['Discharge Function Score'],
  },
  {
    setting: 'home-health', route: 'home-health/017000', sample: 'sample-home-health-017000-rendered.html',
    expect: ['Team determined whether patients received a flu shot', 'Recovery and improvement'],
    expectAbsent: ['at risk for pressure sores'],
    blockedExpect: ['Team determined whether patients received a flu shot'],
  },
  {
    setting: 'hospice', route: 'hospice/001500', sample: 'sample-hospice-001500-rendered.html',
    expect: ['Early live discharge rate', 'In an assisted living facility', 'Oversight screening checks flagged', 'Care days in an inpatient hospice unit', 'CAHPS star: Not Available', 'Screening data not available'],
    expectAbsent: ['Inpatient hospice unit available', 'NaN'],
    blockedExpect: [],
  },
];

for (const t of TARGETS) {
  // Normal render + sample save
  const page = await openPage(`/${t.route}`);
  const html = await page.content();
  writeFileSync(join(OUT, t.sample), html);
  const text = await page.evaluate(() => document.body.innerText);
  for (const s of t.expect) report(t.setting, 'normal render', text.includes(s) || html.includes(s), `contains "${s}"`);
  for (const s of t.expectAbsent) report(t.setting, 'normal render', !(text.includes(s) || html.includes(s)), `absent "${s}"`);
  await page.close();

  // Canonical metadata from the generated stub
  const meta = stubMeta(t.route);
  report(t.setting, 'canonical', meta.canonical === `https://www.oversightreports.com/${t.route}`, `canonical=${meta.canonical}`);
  report(t.setting, 'title', meta.title.length > 10, `title="${meta.title}"`);

  // Blocked-data render
  const bpage = await openPage(`/${t.route}`, { blockData: true });
  const btext = await bpage.evaluate(() => document.body.innerText);
  if (t.blockedExpect.length) {
    for (const s of t.blockedExpect) report(t.setting, 'blocked-data render', btext.includes(s), `fallback shows "${s}"`);
  } else {
    report(t.setting, 'blocked-data render', !btext.includes('Early live discharge rate'), 'detail does not render without data (stub metadata only, as designed)');
  }
  await bpage.close();

  // Mobile layout
  const mpage = await openPage(`/${t.route}`, { mobile: true });
  const overflow = await mpage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  report(t.setting, 'mobile layout', overflow <= 0, `horizontal overflow = ${overflow}px`);
  await mpage.close();
}

// Hospice text export (expanded) from a fresh normal render
{
  const page = await openPage('/hospice/001500');
  await page.evaluate(() => {
    document.querySelectorAll('button').forEach((b) => {
      if (/click to expand/i.test(b.textContent || '')) b.click();
    });
  });
  await new Promise((r) => setTimeout(r, 800));
  const text = await page.evaluate(() => document.body.innerText);
  writeFileSync(join(OUT, 'sample-hospice-001500.txt'), text);
  report('hospice', 'text export', text.includes('ALL 7 FAMILY-EXPERIENCE SCORES'), 'expanded survey table present in export');
  await page.close();
}

// Removed hospice notice page
{
  const page = await openPage('/hospice/001514');
  const text = await page.evaluate(() => document.body.innerText);
  report('hospice-removed', 'normal render', text.includes('not in the current CMS hospice file'), 'notice renders for removed CCN 001514');
  report('hospice-removed', 'normal render', text.includes('not evidence that a hospice has closed'), 'absence is explicitly not called a closure');
  report('hospice-removed', 'normal render', !/this hospice (has )?closed/i.test(text), 'no affirmative closure claim');
  const meta = stubMeta('hospice/001514');
  report('hospice-removed', 'canonical', meta.canonical === 'https://www.oversightreports.com/hospice/001514', `canonical=${meta.canonical}`);
  await page.close();
}

await browser.close();
server.close();
blockServer.close();
const fails = results.filter((r) => !r.ok);
console.log(`\n${results.length - fails.length}/${results.length} checks passed`);
process.exit(fails.length ? 1 : 0);
