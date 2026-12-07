import { useState, useEffect, useContext, createContext, useCallback, useMemo } from 'react';
import { track, trackFunnel } from '../utils/analytics';

const WATCHLIST_KEY = 'oversight_report_watchlist';

const WatchlistContext = createContext(null);

/**
 * Provider that holds watchlist state in a single place.
 * Wrap your app with <WatchlistProvider> so all components share one list.
 */
export function WatchlistProvider({ children }) {
  const [watchlist, setWatchlist] = useState(() => {
    try {
      const stored = localStorage.getItem(WATCHLIST_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch (err) {
      console.error('Error loading watchlist:', err);
    }
    return [];
  });

  // Save to localStorage whenever watchlist changes
  useEffect(() => {
    try {
      localStorage.setItem(WATCHLIST_KEY, JSON.stringify(watchlist));
    } catch (err) {
      console.error('Error saving watchlist:', err);
    }
  }, [watchlist]);

  const [lastAdded, setLastAdded] = useState(null);

  const persist = (next) => {
    try {
      localStorage.setItem(WATCHLIST_KEY, JSON.stringify(next));
    } catch (err) {
      console.error('Error saving watchlist:', err);
    }
  };

  const addFacility = useCallback((ccn, name) => {
    if (!ccn) return;
    setWatchlist(prev => {
      if (prev.some(item => item.ccn === ccn)) return prev;
      const next = [...prev, { ccn, addedAt: new Date().toISOString() }];
      persist(next);
      return next;
    });
    setLastAdded({ ccn, name, timestamp: Date.now() });
    track('watchlist_added', { ccn, facility_name: name });
    trackFunnel('WatchlistAdd', { ccn, facility_name: name });
  }, []);

  const clearLastAdded = useCallback(() => {
    setLastAdded(null);
  }, []);

  const removeFacility = useCallback((ccn) => {
    setWatchlist(prev => {
      const next = prev.filter(item => item.ccn !== ccn);
      persist(next);
      return next;
    });
  }, []);

  const watchedSet = useMemo(() => new Set(watchlist.map(item => item.ccn)), [watchlist]);

  const isWatched = useCallback((ccn) => {
    return watchedSet.has(ccn);
  }, [watchedSet]);

  const clearWatchlist = useCallback(() => {
    persist([]);
    setWatchlist([]);
  }, []);

  return (
    <WatchlistContext.Provider value={{ watchlist, addFacility, removeFacility, isWatched, clearWatchlist, lastAdded, clearLastAdded }}>
      {children}
    </WatchlistContext.Provider>
  );
}

/**
 * Hook to access the shared watchlist.
 * Must be used inside <WatchlistProvider>.
 */
export function useWatchlist() {
  const context = useContext(WatchlistContext);
  if (!context) {
    throw new Error('useWatchlist must be used within a WatchlistProvider');
  }
  return context;
}
