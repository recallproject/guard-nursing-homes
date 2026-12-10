// Precompute facility-page benchmarks, national quality-measure averages,
// and multi-facility owner star distributions.
//
// Output: public/data/facility-page-aggregates.json
// Run from `npm run build` (before vite) so a CMS refresh of
// public/data/states/*.json is picked up on the next deploy.

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFacilityPageAggregates } from '../src/utils/facilityAggregates.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DATA = join(__dirname, '..', 'public', 'data');
const STATES_DIR = join(PUBLIC_DATA, 'states');

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, stable(value[key])])
    );
  }
  return value;
}

const stateFiles = readdirSync(STATES_DIR).filter((file) => file.endsWith('.json')).sort();
const states = {};
let stateBytes = 0;
for (const file of stateFiles) {
  const path = join(STATES_DIR, file);
  stateBytes += statSync(path).size;
  const code = file.replace(/\.json$/, '');
  states[code] = JSON.parse(readFileSync(path, 'utf8'));
}

const payload = stable(buildFacilityPageAggregates({ states }));
const json = `${JSON.stringify(payload)}\n`;
const outPath = join(PUBLIC_DATA, 'facility-page-aggregates.json');
writeFileSync(outPath, json);

const outBytes = statSync(outPath).size;
console.log(
  `facility-page-aggregates.json: ${payload.facility_count.toLocaleString()} facilities, ` +
  `${payload.state_count} states, ${Object.keys(payload.owner_star_dist).length.toLocaleString()} multi-facility owners, ` +
  `${Object.keys(payload.qm_averages).length} quality-measure averages, ` +
  `${(outBytes / 1024).toFixed(0)} KB (state files ${(stateBytes / 1024 / 1024).toFixed(1)} MB)`
);
