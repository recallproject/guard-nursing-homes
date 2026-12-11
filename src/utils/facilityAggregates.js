/**
 * Precomputed inputs for facility pages.
 *
 * Benchmarks, national quality-measure averages, and multi-facility owner
 * star distributions used to be derived in the browser from every state
 * file. The build script writes the same numbers to
 * public/data/facility-page-aggregates.json so a facility view does not
 * download the national dataset.
 *
 * State-level benchmark math is computeBenchmarks(). Quality-measure
 * averages and owner star buckets match the loops that used to run in
 * FacilityPage (null/0 stars count as 1 star, clamped to 1–5).
 */

import { clearBenchmarksCache, computeBenchmarks } from './benchmarks.js';

export function starBucket(stars) {
  return Math.max(1, Math.min(5, stars || 1));
}

export function computeNationalQmAverages(facilities) {
  if (!facilities?.length) return {};
  const sums = {};
  const counts = {};
  const addVal = (key, val) => {
    if (val != null && !isNaN(val)) {
      sums[key] = (sums[key] || 0) + val;
      counts[key] = (counts[key] || 0) + 1;
    }
  };
  for (const facility of facilities) {
    const qm = facility?.quality_measures;
    if (!qm) continue;
    Object.entries(qm.mds?.ls || {}).forEach(([code, v]) => addVal(`mds_ls_${code}`, v.s));
    Object.entries(qm.mds?.ss || {}).forEach(([code, v]) => addVal(`mds_ss_${code}`, v.s));
    Object.entries(qm.claims || {}).forEach(([code, v]) => addVal(`claims_${code}`, v.adj ?? v.obs));
    if (qm.qrp?.covid_res != null) addVal('qrp_num_covid_res', qm.qrp.covid_res);
    if (qm.qrp?.covid_staff != null) addVal('qrp_num_covid_staff', qm.qrp.covid_staff);
  }
  const avgs = {};
  for (const key of Object.keys(sums)) avgs[key] = sums[key] / counts[key];
  return avgs;
}

/**
 * Star counts for operators with more than one facility.
 * Index 0 is 1 star … index 4 is 5 stars. Single-facility operators are
 * omitted; the page derives those from the facility itself.
 * @returns {Record<string, number[]>}
 */
export function computeOwnerStarDist(facilities) {
  const byOwner = new Map();
  for (const facility of facilities || []) {
    const owner = facility?.worst_owner;
    if (!owner) continue;
    let dist = byOwner.get(owner);
    if (!dist) {
      dist = [0, 0, 0, 0, 0];
      byOwner.set(owner, dist);
    }
    dist[starBucket(facility.stars) - 1] += 1;
  }
  const out = {};
  for (const [owner, dist] of byOwner) {
    const total = dist[0] + dist[1] + dist[2] + dist[3] + dist[4];
    if (total > 1) out[owner] = dist;
  }
  return out;
}

/**
 * National distribution when the precomputed file has this operator,
 * otherwise the same-state facilities already loaded with the page.
 * `precomputed === null` means the file has not arrived yet.
 */
export function ownerStarDistFor(ownerName, precomputed, sameStateFacilities, facility) {
  if (ownerName && precomputed && Object.prototype.hasOwnProperty.call(precomputed, ownerName)) {
    return precomputed[ownerName];
  }
  const dist = [0, 0, 0, 0, 0];
  if (!ownerName) return dist;
  const pool = [];
  for (const item of sameStateFacilities || []) {
    if (item?.worst_owner === ownerName) pool.push(item);
  }
  const list = pool.length ? pool : (facility ? [facility] : []);
  for (const item of list) dist[starBucket(item?.stars) - 1] += 1;
  return dist;
}

export function flattenFacilities(data) {
  const facilities = [];
  if (!data?.states) return facilities;
  for (const stateData of Object.values(data.states)) {
    if (stateData?.facilities) facilities.push(...stateData.facilities);
  }
  return facilities;
}

/** CMS publication dates stamped on the state files this aggregate was built from. */
export function collectDataAsOf(data) {
  const dates = new Set();
  for (const stateData of Object.values(data?.states || {})) {
    const value = stateData?._metadata?.data_as_of;
    if (value) dates.add(String(value));
  }
  const data_as_of_values = [...dates].sort();
  return {
    data_as_of: data_as_of_values.length === 1 ? data_as_of_values[0] : null,
    data_as_of_values,
  };
}

/**
 * True when this aggregate was built from state files with the same CMS date
 * as the facility's state file. A mismatch means the two responses are from
 * different refreshes and must not be shown together.
 */
export function aggregateMatchesVintage(payload, dataAsOf) {
  if (!dataAsOf || !payload) return false;
  const version = String(dataAsOf);
  if (payload.data_as_of && payload.data_as_of !== version) return false;
  if (Array.isArray(payload.data_as_of_values) && payload.data_as_of_values.length > 0) {
    return payload.data_as_of_values.includes(version);
  }
  return !payload.data_as_of || payload.data_as_of === version;
}

export function buildFacilityPageAggregates(data) {
  clearBenchmarksCache();
  const facilities = flattenFacilities(data);
  return {
    ...collectDataAsOf(data),
    facility_count: facilities.length,
    state_count: data?.states ? Object.keys(data.states).length : 0,
    benchmarks: computeBenchmarks(data),
    qm_averages: computeNationalQmAverages(facilities),
    owner_star_dist: computeOwnerStarDist(facilities),
  };
}
