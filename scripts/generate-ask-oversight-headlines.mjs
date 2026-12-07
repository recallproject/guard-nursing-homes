/**
 * Generates api/lib/facility-headlines.json — a compact CCN -> headline map
 * for the Ask Oversight agent: { "025036": [stars, harmCount, jeopardyCount] }.
 *
 * Source: public/data/states/*.json (the same CMS-derived state files the
 * facility pages use). Only headline facts that are already freely visible
 * on the site are included. Run: node scripts/generate-ask-oversight-headlines.mjs
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const statesDir = path.join(root, 'public', 'data', 'states');
const outPath = path.join(root, 'api', 'lib', 'facility-headlines.json');

const files = (await readdir(statesDir)).filter((f) => /^[A-Z]{2}\.json$/.test(f));
const headlines = {};
for (const file of files) {
  const data = JSON.parse(await readFile(path.join(statesDir, file), 'utf8'));
  const facilities = Array.isArray(data) ? data : data.facilities || [];
  for (const f of facilities) {
    if (!f || !f.ccn) continue;
    headlines[String(f.ccn)] = [
      Number.isFinite(Number(f.stars)) ? Number(f.stars) : null,
      Number(f.harm_count) || 0,
      Number(f.jeopardy_count) || 0,
    ];
  }
}

await writeFile(outPath, JSON.stringify(headlines));
console.log(`Wrote ${Object.keys(headlines).length} facility headlines to ${outPath}`);
