import { useEffect, useState } from 'react';
import { aggregateMatchesVintage } from '../utils/facilityAggregates';

const BASE = import.meta.env.BASE_URL;
const EMPTY_BENCHMARKS = { state: {}, national: {} };

// One in-flight promise per CMS date, shared across facility-page mounts.
const aggregateCache = new Map();

export function loadFacilityPageAggregates(dataAsOf) {
  const version = dataAsOf ? String(dataAsOf) : '';
  const cached = aggregateCache.get(version);
  if (cached) return cached;

  const query = version ? `?v=${encodeURIComponent(version)}` : '';
  const promise = fetch(`${BASE}data/facility-page-aggregates.json${query}`)
    .then((res) => {
      if (!res.ok) throw new Error(`Failed to load facility aggregates: ${res.status}`);
      return res.json();
    })
    .then((payload) => {
      if (version && !aggregateMatchesVintage(payload, version)) {
        throw new Error(`Facility aggregates do not match state data dated ${version}`);
      }
      if (!payload?.benchmarks?.state || !payload?.benchmarks?.national) {
        throw new Error('Facility aggregates are missing benchmarks');
      }
      return payload;
    })
    .catch((err) => {
      aggregateCache.delete(version);
      throw err;
    });

  aggregateCache.set(version, promise);
  return promise;
}

/**
 * National benchmarks, quality-measure averages, and owner star counts.
 * `dataAsOf` is the facility state file's CMS date. The request uses that
 * date as a cache-buster so a new refresh does not reuse the previous file.
 * status is `loading`, `ready`, or `error`. On error the page must not
 * present same-state figures as national averages.
 */
export function useFacilityPageAggregates(dataAsOf) {
  const [benchmarks, setBenchmarks] = useState(EMPTY_BENCHMARKS);
  const [qmAverages, setQmAverages] = useState(null);
  const [ownerStarDist, setOwnerStarDist] = useState(null);
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    if (!dataAsOf) return undefined;
    let cancelled = false;

    loadFacilityPageAggregates(dataAsOf)
      .then((payload) => {
        if (cancelled) return;
        setBenchmarks(payload.benchmarks);
        setQmAverages(payload.qm_averages && typeof payload.qm_averages === 'object' ? payload.qm_averages : {});
        setOwnerStarDist(payload.owner_star_dist && typeof payload.owner_star_dist === 'object' ? payload.owner_star_dist : {});
        setStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Error loading facility page aggregates:', err);
        setBenchmarks(EMPTY_BENCHMARKS);
        setQmAverages(null);
        setOwnerStarDist(null);
        setStatus('error');
      });

    return () => { cancelled = true; };
  }, [dataAsOf]);

  return { benchmarks, qmAverages, ownerStarDist, status };
}
