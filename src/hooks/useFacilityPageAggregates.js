import { useEffect, useState } from 'react';

const BASE = import.meta.env.BASE_URL;
const EMPTY_BENCHMARKS = { state: {}, national: {} };

/**
 * One small JSON file instead of every state file.
 * Until it loads, benchmarks stay empty (the page already has numeric
 * fallbacks) and quality-measure / owner charts use the facility's state.
 */
export function useFacilityPageAggregates() {
  const [benchmarks, setBenchmarks] = useState(EMPTY_BENCHMARKS);
  const [qmAverages, setQmAverages] = useState(null);
  const [ownerStarDist, setOwnerStarDist] = useState(null);

  useEffect(() => {
    let cancelled = false;

    fetch(`${BASE}data/facility-page-aggregates.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load facility aggregates: ${res.status}`);
        return res.json();
      })
      .then((payload) => {
        if (cancelled || !payload) return;
        if (payload.benchmarks?.state && payload.benchmarks?.national) {
          setBenchmarks(payload.benchmarks);
        }
        if (payload.qm_averages && typeof payload.qm_averages === 'object') {
          setQmAverages(payload.qm_averages);
        }
        if (payload.owner_star_dist && typeof payload.owner_star_dist === 'object') {
          setOwnerStarDist(payload.owner_star_dist);
        }
      })
      .catch((err) => {
        console.error('Error loading facility page aggregates:', err);
      });

    return () => { cancelled = true; };
  }, []);

  return { benchmarks, qmAverages, ownerStarDist };
}
