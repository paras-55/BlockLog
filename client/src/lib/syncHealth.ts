export interface SyncHealthInput {
  online: boolean;
  queuedCount: number;
  lastSyncAt: number | null;
  now?: number;
}

export function formatRelativeSyncTime(timestamp: number, now = Date.now()): string {
  const elapsedMs = Math.max(0, now - timestamp);
  const elapsedMinutes = Math.floor(elapsedMs / 60_000);
  if (elapsedMinutes < 1) return "just now";
  if (elapsedMinutes < 60) return `${elapsedMinutes}m ago`;

  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 24) return `${elapsedHours}h ago`;

  return `${Math.floor(elapsedHours / 24)}d ago`;
}

export function formatSyncStatus({
  online,
  queuedCount,
  lastSyncAt,
  now = Date.now(),
}: SyncHealthInput): string {
  if (!online || queuedCount > 0) {
    return queuedCount > 0 ? `Offline · ${queuedCount} queued` : "Offline";
  }
  if (lastSyncAt === null) return "Syncing…";
  return `Synced · ${formatRelativeSyncTime(lastSyncAt, now)}`;
}
