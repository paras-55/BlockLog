export interface QueuedRequest {
  id: string;
  path: string;
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  body?: string;
  dedupeKey?: string;
  createdAt: number;
}

const QUEUE_KEY = "blocklog_offline_queue_v1";
const listeners = new Set<(count: number) => void>();

function notify(count: number) {
  listeners.forEach((cb) => cb(count));
}

export function getOfflineQueue(): QueuedRequest[] {
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as QueuedRequest[]) : [];
  } catch {
    return [];
  }
}

function saveQueue(queue: QueuedRequest[]) {
  try {
    if (queue.length === 0) {
      window.localStorage.removeItem(QUEUE_KEY);
    } else {
      window.localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
    }
  } catch {
    // ignore quota errors
  }
  notify(queue.length);
}

export function enqueueRequest(
  req: Omit<QueuedRequest, "id" | "createdAt">
): void {
  const queue = getOfflineQueue();
  const next: QueuedRequest = {
    ...req,
    id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: Date.now(),
  };

  // Replace earlier queued write targeting the exact same resource (e.g. toggling the same cell twice)
  const filtered = req.dedupeKey
    ? queue.filter((item) => item.dedupeKey !== req.dedupeKey)
    : queue;

  saveQueue([...filtered, next]);
}

export function subscribeOfflineQueue(cb: (count: number) => void): () => void {
  listeners.add(cb);
  cb(getOfflineQueue().length);
  return () => {
    listeners.delete(cb);
  };
}

let isFlushing = false;

export async function flushOfflineQueue(
  send: (path: string, init: RequestInit) => Promise<unknown>
): Promise<{ synced: number; remaining: number }> {
  if (isFlushing) return { synced: 0, remaining: getOfflineQueue().length };
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { synced: 0, remaining: getOfflineQueue().length };
  }

  const queue = getOfflineQueue();
  if (queue.length === 0) return { synced: 0, remaining: 0 };

  isFlushing = true;
  let synced = 0;
  const remaining: QueuedRequest[] = [];

  try {
    for (let i = 0; i < queue.length; i++) {
      const item = queue[i]!;
      try {
        await send(item.path, {
          method: item.method,
          body: item.body,
        });
        synced += 1;
      } catch (err) {
        // Stop on network error and keep the rest queued in order
        const isNetworkError =
          err instanceof TypeError ||
          (typeof navigator !== "undefined" && !navigator.onLine);
        if (isNetworkError) {
          remaining.push(...queue.slice(i));
          break;
        }
        // Drop permanent 4xx validation errors so they don't block the queue forever
      }
    }
    saveQueue(remaining);
  } finally {
    isFlushing = false;
  }

  return { synced, remaining: remaining.length };
}

export function isLikelyOfflineError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  return err instanceof TypeError;
}