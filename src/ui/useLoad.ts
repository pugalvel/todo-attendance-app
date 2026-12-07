import { useCallback, useEffect, useRef, useState } from 'react';

/** Runs an async loader on mount (and on reload()). Ignores results after unmount. */
export function useLoad<T>(loader: () => Promise<T>, deps: unknown[] = []): {
  data: T | null; loading: boolean; error: string | null; reload: () => void;
} {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    loader()
      .then((d) => { if (!cancelled && alive.current) { setData(d); setError(null); } })
      .catch((e) => { if (!cancelled && alive.current) setError(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (!cancelled && alive.current) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, ...deps]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, loading, error, reload };
}
