import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { computeBenchmarks, clearBenchmarksCache } from './benchmarks.js';
import {
  aggregateMatchesVintage,
  buildFacilityPageAggregates,
  computeNationalQmAverages,
  computeOwnerStarDist,
  ownerStarDistFor,
  starBucket,
} from './facilityAggregates.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

function facility(overrides) {
  return {
    ccn: '1',
    stars: 3,
    worst_owner: 'ACME',
    quality_measures: {
      mds: { ls: { 481: { s: 10 } }, ss: {} },
      claims: { 521: { adj: 20 } },
      qrp: { covid_res: 50, covid_staff: 40 },
    },
    total_deficiencies: 4,
    total_fines: 1000,
    ...overrides,
  };
}

describe('facility page aggregates', () => {
  it('clamps missing and out-of-range stars the way the facility page did', () => {
    assert.equal(starBucket(null), 1);
    assert.equal(starBucket(0), 1);
    assert.equal(starBucket(undefined), 1);
    assert.equal(starBucket(5), 5);
    assert.equal(starBucket(9), 5);
  });

  it('averages quality measures across facilities and skips empty records', () => {
    const avgs = computeNationalQmAverages([
      facility({}),
      facility({
        quality_measures: {
          mds: { ls: { 481: { s: 30 } }, ss: { 434: { s: 8 } } },
          claims: { 521: { obs: 10 } },
          qrp: { covid_res: 70 },
        },
      }),
      facility({ quality_measures: null }),
    ]);
    assert.equal(avgs.mds_ls_481, 20);
    assert.equal(avgs.mds_ss_434, 8);
    assert.equal(avgs.claims_521, 15);
    assert.equal(avgs.qrp_num_covid_res, 60);
    assert.equal(avgs.qrp_num_covid_staff, 40);
  });

  it('keeps star distributions only for operators with more than one home', () => {
    const dist = computeOwnerStarDist([
      facility({ ccn: '1', stars: 1, worst_owner: 'CHAIN' }),
      facility({ ccn: '2', stars: null, worst_owner: 'CHAIN' }),
      facility({ ccn: '3', stars: 5, worst_owner: 'CHAIN' }),
      facility({ ccn: '4', stars: 4, worst_owner: 'SOLO' }),
      facility({ ccn: '5', stars: 2, worst_owner: '' }),
    ]);
    assert.deepEqual(dist.CHAIN, [2, 0, 0, 0, 1]);
    assert.equal(dist.SOLO, undefined);
    assert.equal(Object.keys(dist).length, 1);
  });

  it('uses the precomputed national distribution and falls back to the loaded state', () => {
    const national = { CHAIN: [1, 1, 1, 1, 1] };
    const stateFacilities = [
      facility({ ccn: '1', stars: 2, worst_owner: 'CHAIN' }),
      facility({ ccn: '2', stars: 2, worst_owner: 'CHAIN' }),
    ];
    const current = stateFacilities[0];
    assert.deepEqual(ownerStarDistFor('CHAIN', national, stateFacilities, current), national.CHAIN);
    assert.deepEqual(ownerStarDistFor('CHAIN', null, stateFacilities, current), [0, 2, 0, 0, 0]);
    assert.deepEqual(ownerStarDistFor('SOLO', national, [], facility({ stars: 4, worst_owner: 'SOLO' })), [0, 0, 0, 1, 0]);
    assert.deepEqual(ownerStarDistFor(null, national, stateFacilities, current), [0, 0, 0, 0, 0]);
  });

  it('matches computeBenchmarks for the same input', () => {
    const data = {
      states: {
        WY: {
          facilities: [
            facility({ total_deficiencies: 2, total_fines: 100, stars: 5, rn_hprd: 1, total_hprd: 4, composite: 10 }),
            facility({ total_deficiencies: 4, total_fines: 300, stars: 1, rn_hprd: 0.5, total_hprd: 3, composite: 20 }),
          ],
        },
        CA: {
          facilities: [
            facility({ total_deficiencies: 10, total_fines: 500, stars: 3, rn_hprd: 0.2, total_hprd: 2, composite: 40 }),
          ],
        },
      },
    };
    clearBenchmarksCache();
    const expected = computeBenchmarks(data);
    const payload = buildFacilityPageAggregates(data);
    assert.deepEqual(payload.benchmarks, expected);
    assert.equal(payload.facility_count, 3);
    assert.equal(payload.state_count, 2);
    assert.equal(payload.benchmarks.state.WY.total_deficiencies, 3);
    assert.equal(payload.benchmarks.state.WY.total_fines, 200);
    assert.equal(payload.benchmarks.national.total_fines, 300);
  });

  it('does not load the national dataset from the facility page or nearby list', () => {
    const page = readFileSync(join(root, 'src/pages/FacilityPage.jsx'), 'utf8');
    const nearby = readFileSync(join(root, 'src/components/NearbyFacilities.jsx'), 'utf8');
    const hook = readFileSync(join(root, 'src/hooks/useFacilityPageAggregates.js'), 'utf8');
    assert.doesNotMatch(page, /useFacilityData\s*\(/);
    assert.doesNotMatch(nearby, /useFacilityData\s*\(/);
    assert.match(page, /useFacilityPageAggregates\s*\(/);
    assert.match(page, /facilities=\{allStateFacilities\}/);
    assert.match(hook, /data\/facility-page-aggregates\.json/);
    assert.match(hook, /\?v=/);
    assert.doesNotMatch(hook, /data\/states\//);
    assert.match(page, /aggregatesStatus === 'ready'/);
    assert.doesNotMatch(page, /computeNationalQmAverages/);
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    assert.match(pkg.scripts.deploy, /generate-facility-aggregates\.js/);
    assert.match(pkg.scripts.build, /generate-facility-aggregates\.js/);
  });

  it('rejects an aggregate built from a different CMS date', () => {
    assert.equal(aggregateMatchesVintage({ data_as_of: '2026-12-02', data_as_of_values: ['2026-12-02'] }, '2026-12-02'), true);
    assert.equal(aggregateMatchesVintage({ data_as_of: '2026-11-01', data_as_of_values: ['2026-11-01'] }, '2026-12-02'), false);
    assert.equal(aggregateMatchesVintage({ data_as_of: null, data_as_of_values: ['2026-11-01', '2026-12-02'] }, '2026-12-02'), true);
    assert.equal(aggregateMatchesVintage({ data_as_of: null, data_as_of_values: ['2026-11-01'] }, '2026-12-02'), false);
  });

  it('ships a small aggregate file whose state benchmarks match the state file', () => {
    const aggregatePath = join(root, 'public/data/facility-page-aggregates.json');
    const bytes = statSync(aggregatePath).size;
    assert.ok(bytes < 512 * 1024, `aggregate file should stay under 512KB, was ${bytes}`);
    const payload = JSON.parse(readFileSync(aggregatePath, 'utf8'));
    assert.equal(payload.state_count, Object.keys(payload.benchmarks.state).length);
    assert.ok(payload.facility_count > 10000);
    assert.equal(typeof payload.qm_averages.mds_ls_481, 'number');
    assert.equal(typeof payload.benchmarks.national.total_fines, 'number');
    assert.equal(typeof payload.benchmarks.national.total_hprd, 'number');

    for (const dist of Object.values(payload.owner_star_dist)) {
      assert.equal(dist.length, 5);
      const total = dist.reduce((sum, n) => sum + n, 0);
      assert.ok(total > 1);
      assert.ok(dist.every((n) => Number.isInteger(n) && n >= 0));
    }

    const wy = JSON.parse(readFileSync(join(root, 'public/data/states/WY.json'), 'utf8'));
    clearBenchmarksCache();
    const fromState = computeBenchmarks({ states: { WY: wy } });
    assert.deepEqual(payload.benchmarks.state.WY, fromState.state.WY);
    assert.equal(payload.data_as_of, wy._metadata.data_as_of);
    assert.deepEqual(payload.data_as_of_values, [wy._metadata.data_as_of]);
  });
});
