import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

interface Loaded<T> {
  key: string | null;
  round: number;
  data: T | null;
  error: unknown;
  loading: boolean;
}

/**
 * Loads data whenever `key` changes. The result of an earlier key is never returned
 * for a new one, unless `keepPrevious` asks for it. Use that only for lists that may
 * stay on screen while a filter changes, never for something the visitor confirms.
 */
export function useLoad<T>(
  key: string | null,
  load: (signal: AbortSignal) => Promise<T>,
  { keepPrevious = false } = {},
) {
  const [state, setState] = useState<Loaded<T>>({
    key,
    round: 0,
    data: null,
    error: null,
    loading: true,
  });
  const [round, setRound] = useState(0);
  const latest = useRef(load);
  useEffect(() => {
    latest.current = load;
  });
  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();
    const run = async () => {
      setState((s) => ({ ...s, loading: true }));
      try {
        const data = await latest.current(controller.signal);
        if (!controller.signal.aborted) setState({ key, round, data, error: null, loading: false });
      } catch (error) {
        if (!controller.signal.aborted)
          setState((s) => ({
            key,
            round,
            data: s.key === key || keepPrevious ? s.data : null,
            error,
            loading: false,
          }));
      }
    };
    void run();
    return () => controller.abort();
  }, [key, round, keepPrevious]);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  const current = state.key === key;
  return {
    data: current || keepPrevious ? state.data : null,
    error: current ? state.error : null,
    // True from the moment reload() is called, so an action cannot use the previous version.
    loading: state.loading || !current || state.round !== round,
    reload,
  };
}

/** One idempotency key per distinct request, so pressing "try again" can never act twice. */
export function useRequestKey() {
  const last = useRef<{ payload: string; key: string } | null>(null);
  return useCallback((payload: unknown) => {
    const text = JSON.stringify(payload);
    if (last.current?.payload !== text) last.current = { payload: text, key: crypto.randomUUID() };
    return last.current.key;
  }, []);
}

const subscribeUrl = (notify: () => void) => {
  window.addEventListener('popstate', notify);
  window.addEventListener('hashchange', notify);
  window.addEventListener('velora:url', notify);
  return () => {
    window.removeEventListener('popstate', notify);
    window.removeEventListener('hashchange', notify);
    window.removeEventListener('velora:url', notify);
  };
};

/** False until React has taken over the server-rendered markup. */
export function useHydrated() {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

/** The address bar is the source of truth for filters and steps, so back and reload work. */
export function useUrl() {
  const href = useSyncExternalStore(
    subscribeUrl,
    () => window.location.href,
    () => '',
  );
  const url = href ? new URL(href) : null;
  return {
    ready: url !== null,
    params: url?.searchParams ?? new URLSearchParams(),
    hash: url?.hash.slice(1) ?? '',
  };
}
export function navigate(
  change: Record<string, string | null>,
  { replace = false, hash = '' }: { replace?: boolean; hash?: string } = {},
) {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(change)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  url.hash = hash;
  window.history[replace ? 'replaceState' : 'pushState'](null, '', url);
  window.dispatchEvent(new Event('velora:url'));
}

export function useMedia(query: string) {
  return useSyncExternalStore(
    (notify) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', notify);
      return () => media.removeEventListener('change', notify);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
