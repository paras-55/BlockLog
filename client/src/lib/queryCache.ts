import type { QueryClient } from "@tanstack/react-query";

const CACHE_KEY = "blocklog_query_cache_v1";
const MAX_AGE_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

interface PersistedEntry {
  queryKey: readonly unknown[];
  data: unknown;
}

interface PersistedCache {
  savedAt: number;
  entries: PersistedEntry[];
}

// Only persist core dashboard queries so we don't bloat localStorage
function shouldPersist(queryKey: readonly unknown[]): boolean {
  const root = queryKey[0];
  return (
    root === "me" ||
    root === "tasks" ||
    root === "habits" ||
    root === "metrics" ||
    root === "trends" ||
    root === "entries"
  );
}

export function hydrateQueryCache(queryClient: QueryClient): void {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as PersistedCache;
    if (!parsed || !Array.isArray(parsed.entries)) return;
    if (Date.now() - parsed.savedAt > MAX_AGE_MS) {
      window.localStorage.removeItem(CACHE_KEY);
      return;
    }

    for (const entry of parsed.entries) {
      if (entry && Array.isArray(entry.queryKey) && entry.data !== undefined) {
        queryClient.setQueryData(entry.queryKey, entry.data);
      }
    }
  } catch {
    // Ignore corrupted cache
  }
}

export function persistQueryCache(queryClient: QueryClient): () => void {
  let saveTimer: number | null = null;

  const saveNow = () => {
    try {
      const queries = queryClient.getQueryCache().getAll();
      const entries: PersistedEntry[] = [];

      for (const q of queries) {
        if (q.state.status !== "success" || q.state.data === undefined) continue;
        if (!shouldPersist(q.queryKey)) continue;
        entries.push({ queryKey: q.queryKey, data: q.state.data });
      }

      const payload: PersistedCache = { savedAt: Date.now(), entries };
      window.localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  };

  const unsubscribe = queryClient.getQueryCache().subscribe(() => {
    if (saveTimer !== null) window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(saveNow, 400);
  });

  window.addEventListener("pagehide", saveNow);

  return () => {
    unsubscribe();
    window.removeEventListener("pagehide", saveNow);
    if (saveTimer !== null) window.clearTimeout(saveTimer);
  };
}

export function clearQueryCache(): void {
  try {
    window.localStorage.removeItem(CACHE_KEY);
  } catch {
    // ignore
  }
}

export function clearUserQueryCache(queryClient: QueryClient): void {
  queryClient.removeQueries({
    predicate: (query) => query.queryKey[0] !== "me",
  });
  clearQueryCache();
}