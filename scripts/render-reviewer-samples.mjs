// Render sample pages from the local vite build for reviewer samples.
// Serves dist/ with SPA fallback on localhost, renders with puppeteer,
// saves full HTML for IRF / Home Health / Hospice samples and a
// plain-text export of the hospice page (with collapsed sections
// expanded first, so the text covers the whole page).
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const OUT = '/home/hatch/workspace/oversight-fix-work/beefup-samples';
const PORT = 4317;

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.txt': 'text/plain', '.xml': 'application/xml',
};

const server = createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = join(DIST, urlPath);
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(PORT, r));
console.log(`serving ${DIST} on ${PORT}`);

const browser = await puppeteer.launch({
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

async function render(path) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(`http://localhost:${PORT}${path}`, { waitUntil: 'networkidle0', timeout: 90000 });
  await new Promise((r) => setTimeout(r, 1500));
  return page;
}

// ── IRF sample ──
{
  const page = await render('/irf/013025');
  const html = await page.content();
  writeFileSync(join(OUT, 'sample-irf-013025-rendered.html'), html);
  console.log('irf html bytes', html.length);
  await page.close();
}

// ── Home Health sample ──
{
  const page = await render('/home-health/017000');
  const html = await page.content();
  writeFileSync(join(OUT, 'sample-home-health-017000-rendered.html'), html);
  console.log('hh html bytes', html.length);
  await page.close();
}

// ── Hospice sample + plain-text export ──
{
  const page = await render('/hospice/001500');
  const html = await page.content();
  writeFileSync(join(OUT, 'sample-hospice-001500-rendered.html'), html);
  console.log('hospice html bytes', html.length);
  // Expand collapsed sections so the text export covers the full page.
  await page.evaluate(() => {
    document.querySelectorAll('button').forEach((b) => {
      if (/click to expand/i.test(b.textContent || '')) b.click();
    });
  });
  await new Promise((r) => setTimeout(r, 800));
  const text = await page.evaluate(() => document.body.innerText);
  writeFileSync(join(OUT, 'sample-hospice-001500.txt'), text);
  console.log('hospice text bytes', text.length);
  await page.close();
}

await browser.close();
server.close();
console.log('done');
