import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ccnLookupKeys,
  extractFacilities,
  lookupStateForCcn,
  normalizeCcn,
} from '../utils/watchlistFacilities';
import { applySffToFacility } from '../utils/sffStatus';

const BASE = import.meta.env.BASE_URL;

// Shared cache so multiple components don't re-fetch the same data
const stateCache = {};
let ccnIndex = null;
let indexData = null;
let sffPosting = null;
let sffPostingPromise = null;

async function loadSffPosting() {
  if (sffPosting) return sffPosting;
  if (!sffPostingPromise) {
    sffPostingPromise = fetch(`${BASE}data/sff_posting.json`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        sffPosting = data;
        return data;
      })
      .catch((err) => {
        console.error('Error loading SFF posting:', err);
        return null;
      });
  }
  return sffPostingPromise;
}

function withSffStatus(stateData, posting) {
  if (!stateData?.facilities || !posting?.by_ccn) return stateData;
  return {
    ...stateData,
    facilities: stateData.facilities.map((facility) => applySffToFacility(facility, posting)),
  };
}

/**
 * Load the lightweight index (state_summary + national stats, ~5KB)
 */
async function loadIndex() {
  if (indexData) return indexData;
  const res = await fetch(`${BASE}data/index.json`);
  if (!res.ok) throw new Error(`Failed to load index: ${res.status}`);
  indexData = await res.json();
  return indexData;
}

/**
 * Load the CCN-to-state mapping (~201KB)
 */
export async function loadCcnIndex() {
  if (ccnIndex) return ccnIndex;
  const res = await fetch(`${BASE}data/ccn-index.json`);
  if (!res.ok) throw new Error(`Failed to load CCN index: ${res.status}`);
  ccnIndex = await res.json();
  return ccnIndex;
}

/**
 * Load a single state's facility data (0.1–5MB depending on state)
 */
export async function loadStateData(stateCode) {
  if (!stateCode) throw new Error('Missing state code');
  const code = String(stateCode).toUpperCase();
  if (stateCache[code]) return stateCache[code];
  const [res, posting] = await Promise.all([
    fetch(`${BASE}data/states/${code}.json`),
    loadSffPosting(),
  ]);
  if (!res.ok) throw new Error(`Failed to load state ${code}: ${res.status}`);
  stateCache[code] = withSffStatus(await res.json(), posting);
  return stateCache[code];
}

// ═══════════════════════════════════════════════════════════
// Hook 1: useFacilityData — full dataset for search, map, etc.
// Loads per-state files under /data/states/. The old public monolith
// is not deployed.
// ═══════════════════════════════════════════════════════════
export function useFacilityData() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      try {
        setLoading(true);
        // Load index first to get list of states
        const idx = await loadIndex();
        const stateCodes = Object.keys(idx.state_summary);

        // Load all state files in parallel (many small files vs one huge one)
        const stateEntries = await Promise.all(
          stateCodes.map(async (code) => {
            const stateData = await loadStateData(code);
            return [code, stateData];
          })
        );

        if (cancelled) return;

        // Reconstruct the same data shape the rest of the app expects
        const states = Object.fromEntries(stateEntries);
        setData({
          states,
          state_summary: idx.state_summary,
          national: idx.national,
        });
        setError(null);
      } catch (err) {
        if (!cancelled) {
          console.error('Error loading facility data:', err);
          setError(err.message);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadData();
    return () => { cancelled = true; };
  }, []);

  // Get state data by state code
  const getState = useMemo(() => {
    return (stateCode) => {
      if (!data || !data.states) return null;
      return data.states[stateCode.toUpperCase()];
    };
  }, [data]);

  // Build a CCN-to-facility Map for O(1) lookups
  const ccnMap = useMemo(() => {
    if (!data || !data.states) return new Map();
    const map = new Map();
    for (const stateData of Object.values(data.states)) {
      if (stateData.facilities) {
        for (const f of stateData.facilities) {
          if (f.ccn) map.set(f.ccn, f);
        }
      }
    }
    return map;
  }, [data]);

  // Get facility by CCN — O(1) lookup
  const getFacility = useMemo(() => {
    return (ccn) => ccnMap.get(ccn) || null;
  }, [ccnMap]);

  // Search facilities by name, city, state, ZIP, or CCN
  // Supports multi-token queries like "oakland, ca" or "sunrise FL"
  const searchFacilities = useMemo(() => {
    const stateNames = {
      'AL': 'alabama', 'AK': 'alaska', 'AZ': 'arizona', 'AR': 'arkansas',
      'CA': 'california', 'CO': 'colorado', 'CT': 'connecticut', 'DE': 'delaware',
      'FL': 'florida', 'GA': 'georgia', 'HI': 'hawaii', 'ID': 'idaho',
      'IL': 'illinois', 'IN': 'indiana', 'IA': 'iowa', 'KS': 'kansas',
      'KY': 'kentucky', 'LA': 'louisiana', 'ME': 'maine', 'MD': 'maryland',
      'MA': 'massachusetts', 'MI': 'michigan', 'MN': 'minnesota', 'MS': 'mississippi',
      'MO': 'missouri', 'MT': 'montana', 'NE': 'nebraska', 'NV': 'nevada',
      'NH': 'new hampshire', 'NJ': 'new jersey', 'NM': 'new mexico', 'NY': 'new york',
      'NC': 'north carolina', 'ND': 'north dakota', 'OH': 'ohio', 'OK': 'oklahoma',
      'OR': 'oregon', 'PA': 'pennsylvania', 'RI': 'rhode island', 'SC': 'south carolina',
      'SD': 'south dakota', 'TN': 'tennessee', 'TX': 'texas', 'UT': 'utah',
      'VT': 'vermont', 'VA': 'virginia', 'WA': 'washington', 'WV': 'west virginia',
      'WI': 'wisconsin', 'WY': 'wyoming', 'DC': 'district of columbia',
      'GU': 'guam', 'PR': 'puerto rico', 'VI': 'virgin islands',
    };

    return (query) => {
      if (!data || !data.states || !query || query.trim().length < 2) return [];

      // Split on commas first, then whitespace within each part
      const tokens = query.toLowerCase().split(',')
        .flatMap(part => part.trim().split(/\s+/))
        .filter(t => t.length >= 2);

      if (tokens.length === 0) return [];

      const results = [];

      for (const [stateCode, stateData] of Object.entries(data.states)) {
        if (!stateData.facilities) continue;
        const stateNameLower = stateNames[stateCode] || '';
        const stateCodeLower = stateCode.toLowerCase();

        for (const facility of stateData.facilities) {
          const nameLower = facility.name?.toLowerCase() || '';
          const formerLower = (facility.former_names || []).join(' ').toLowerCase();
          const cityLower = facility.city?.toLowerCase() || '';
          const ccn = facility.ccn || '';
          const zip = facility.zip || '';

          // Every token must match at least one field (AND logic)
          const allMatch = tokens.every(token => {
            return nameLower.includes(token) ||
                   formerLower.includes(token) ||
                   cityLower.includes(token) ||
                   stateCodeLower === token ||
                   stateNameLower.includes(token) ||
                   ccn.includes(token) ||
                   zip.startsWith(token);
          });

          if (allMatch) {
            results.push(facility);
          }
          if (results.length >= 50) return results;
        }
      }

      return results.sort((a, b) => (b.composite || 0) - (a.composite || 0));
    };
  }, [data]);

  // Get all facilities as a flat array
  const getAllFacilities = useMemo(() => {
    if (!data || !data.states) return [];
    const facilities = [];
    for (const stateData of Object.values(data.states)) {
      if (stateData.facilities) {
        facilities.push(...stateData.facilities);
      }
    }
    return facilities;
  }, [data]);

  // Get high-risk facilities (composite >= 60)
  const getHighRiskFacilities = useMemo(() => {
    const all = getAllFacilities;
    return all.filter(f => (f.composite || 0) >= 60)
      .sort((a, b) => (b.composite || 0) - (a.composite || 0));
  }, [getAllFacilities]);

  return {
    data,
    loading,
    error,
    getState,
    getFacility,
    searchFacilities,
    getAllFacilities,
    getHighRiskFacilities,
  };
}


// ═══════════════════════════════════════════════════════════
// Hook 2: useSingleFacility — fast load for facility detail page
// Only loads CCN index (201KB) + one state file (1-5MB)
// This is the hook that fixes the Google Soft 404 problem
// ═══════════════════════════════════════════════════════════
export function useSingleFacility(ccn) {
  const [facility, setFacility] = useState(null);
  const [stateData, setStateData] = useState(null);
  const [allStateFacilities, setAllStateFacilities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // notFound means the data loaded successfully and this CCN is genuinely
  // absent. It must stay distinct from error (a failed fetch): crawlers that
  // hit a transient load failure must never be served the noindex 404 page.
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        setLoading(true);
        setNotFound(false);

        // Step 1: Load CCN index (~201KB) to find which state this facility is in
        const index = await loadCcnIndex();
        const stateCode = index[ccn];

        if (!stateCode) {
          if (!cancelled) {
            setFacility(null);
            setError(null);
            setNotFound(true);
          }
          return;
        }

        // Step 2: Load just that state's data (~1-5MB)
        const state = await loadStateData(stateCode);

        if (cancelled) return;

        const fac = state.facilities?.find(f => f.ccn === ccn) || null;
        setFacility(fac);
        setStateData(state);
        setAllStateFacilities(state.facilities || []);
        setError(null);
        setNotFound(!fac);
      } catch (err) {
        if (!cancelled) {
          console.error('Error loading facility:', err);
          setError(err.message);
          setNotFound(false);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    if (ccn) load();
    return () => { cancelled = true; };
  }, [ccn]);

  return { facility, stateData, allStateFacilities, loading, error, notFound };
}


// ═══════════════════════════════════════════════════════════
// Hook 3: useStateData — load a single state for state pages
// ═══════════════════════════════════════════════════════════
export function useStateData(stateCode) {
  const [stateData, setStateData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        setLoading(true);
        const data = await loadStateData(stateCode);
        if (!cancelled) {
          setStateData(data);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          console.error(`Error loading state ${stateCode}:`, err);
          setError(err.message);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    if (stateCode) load();
    return () => { cancelled = true; };
  }, [stateCode]);

  return { stateData, loading, error };
}


// ═══════════════════════════════════════════════════════════
// Hook 4: useWatchlistFacilities — load only the states needed
// for a short CCN list. Used by Favorites/compare so first
// navigation never pulls the full national dataset.
// ═══════════════════════════════════════════════════════════
export function useWatchlistFacilities(ccns) {
  const wantedKey = Array.isArray(ccns) ? ccns.filter(Boolean).join(',') : String(ccns || '');
  const wanted = useMemo(
    () => wantedKey.split(',').map((ccn) => normalizeCcn(ccn)).filter(Boolean),
    [wantedKey]
  );
  const [byCcn, setByCcn] = useState(() => new Map());
  const [stateFacilities, setStateFacilities] = useState([]);
  const [loading, setLoading] = useState(wanted.length > 0);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;

    if (wanted.length === 0) {
      setByCcn(new Map());
      setLoading(false);
      setError(null);
      return undefined;
    }

    async function load() {
      setLoading(true);
      try {
        const index = await loadCcnIndex();
        const statesNeeded = new Set();
        for (const ccn of wanted) {
          const state = lookupStateForCcn(index, ccn);
          if (state) statesNeeded.add(state);
        }

        const loaded = await Promise.all(
          [...statesNeeded].map((code) => loadStateData(code).catch(() => null))
        );
        if (cancelled) return;

        setStateFacilities(loaded.flatMap((stateData) => extractFacilities(stateData)));
        const map = new Map();
        for (const stateData of loaded) {
          for (const facility of extractFacilities(stateData)) {
            const ccn = normalizeCcn(facility?.ccn);
            if (!ccn) continue;
            for (const key of ccnLookupKeys(ccn)) {
              map.set(key, facility);
            }
          }
        }
        setByCcn(map);
        setError(null);
      } catch (err) {
        if (!cancelled) {
          console.error('Error loading watchlist facilities:', err);
          setError(err.message || 'Unable to load favorites');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [wantedKey, wanted]);

  const getFacility = useCallback((ccn) => {
    if (!ccn) return null;
    for (const key of ccnLookupKeys(ccn)) {
      const found = byCcn.get(key);
      if (found) return found;
    }
    return null;
  }, [byCcn]);

  return { getFacility, stateFacilities, loading, error };
}
