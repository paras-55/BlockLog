import {
  enqueueRequest,
  flushOfflineQueue,
  isLikelyOfflineError,
} from "../lib/offlineQueue";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3001";

async function rawFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `Request failed (${res.status})`);
  }

  return res.status === 204 ? (undefined as T) : res.json();
}

function canQueueOffline(path: string, method: string): boolean {
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return false;
  if (path.startsWith("/api/auth/")) return false;
  return true;
}

function getDedupeKey(path: string, method: string): string | undefined {
  if (method === "PUT" || method === "PATCH" || method === "DELETE") {
    return `${method}:${path}`;
  }
  return undefined;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();

  try {
    return await rawFetch<T>(path, options);
  } catch (err) {
    if (canQueueOffline(path, method) && isLikelyOfflineError(err)) {
      enqueueRequest({
        path,
        method: method as "POST" | "PUT" | "PATCH" | "DELETE",
        body: typeof options.body === "string" ? options.body : undefined,
        dedupeKey: getDedupeKey(path, method),
      });
      return { queued: true } as unknown as T;
    }
    throw err;
  }
}

export function syncOfflineQueue(): Promise<{ synced: number; remaining: number }> {
  return flushOfflineQueue((path, init) => rawFetch(path, init));
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    void syncOfflineQueue();
  });
}