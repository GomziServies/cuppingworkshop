import { useCallback, useEffect, useRef, useState } from 'react';
import { SITE, WORKSHOP } from './data.js';

const API = import.meta.env.VITE_BOOKING_API || SITE.api;

const REQUEST_TIMEOUT_MS = 10000;

function describeRequestError(err, timedOut) {
  if (timedOut) return '503 Service Unavailable';
  if (err?.name === 'TypeError' || /failed to fetch|network|load failed/i.test(err?.message || '')) {
    return '503 Service Unavailable';
  }
  if (err?.message) return err.message;
  return '503 Service Unavailable';
}

/** Refresh published schedules on open pages and when visitors return to the tab. */
export function useWorkshopCatalog() {
  const [catalog, setCatalog] = useState(null);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(null);
  const refresh = useCallback(async () => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    let timedOut = false;
    const timeout = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, REQUEST_TIMEOUT_MS);
    setRetrying(true);
    try {
      const response = await fetch(`${API}/availability`, { cache: 'no-store', signal: controller.signal });
      if (!response.ok) {
        const statusLabel = [response.status, response.statusText].filter(Boolean).join(' ');
        throw new Error(`Server error (HTTP ${statusLabel}).`);
      }
      let json;
      try {
        json = await response.json();
      } catch {
        throw new Error('Invalid response received from server.');
      }
      if (!Array.isArray(json.data?.workshops?.[WORKSHOP.slug]?.batches)) {
        throw new Error('Unexpected server response: workshop schedule is unavailable.');
      }
      if (pending.current !== controller) return;
      setCatalog(json.data);
      setError('');
    } catch (err) {
      if (pending.current !== controller || (controller.signal.aborted && !timedOut)) return;
      setError(describeRequestError(err, timedOut));
    } finally {
      window.clearTimeout(timeout);
      if (pending.current === controller) {
        setLoading(false);
        setRetrying(false);
      }
    }
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 30000);
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      pending.current?.abort();
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  return { catalog, loading, retrying, error, refresh };
}
