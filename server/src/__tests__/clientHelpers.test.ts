import { describe, expect, it } from "vitest";
import {
  formatBackupCsv,
  formatBackupJson,
  type BackupPayload,
} from "../../../client/src/lib/exportFormatting";
import { formatRelativeSyncTime, formatSyncStatus } from "../../../client/src/lib/syncHealth";
import { restoreAtIndex } from "../../../client/src/lib/undoState";

const emptyBackup: BackupPayload = {
  version: 1,
  exportedAt: "2026-12-25T12:00:00.000Z",
  user: {
    id: "user_1",
    email: "user@example.test",
    timezone: "UTC",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  goals: { weightGoalKg: null, stepsGoal: null },
  habits: [],
  tasks: [],
  weights: [],
  steps: [],
  screenTime: [],
};

describe("client core helpers", () => {
  it("formats sync age and offline queue state", () => {
    expect(formatRelativeSyncTime(1_000, 241_000)).toBe("4m ago");
    expect(formatSyncStatus({ online: false, queuedCount: 2, lastSyncAt: 1_000 })).toBe(
      "Offline · 2 queued"
    );
    expect(formatSyncStatus({ online: true, queuedCount: 2, lastSyncAt: 1_000 })).toBe(
      "Offline · 2 queued"
    );
    expect(formatSyncStatus({ online: true, queuedCount: 0, lastSyncAt: null })).toBe("Syncing…");
    expect(formatSyncStatus({ online: true, queuedCount: 0, lastSyncAt: 1_000, now: 241_000 })).toBe(
      "Synced · 4m ago"
    );
  });

  it("restores an item at its former position without duplicating it", () => {
    const items = [{ id: "a" }, { id: "c" }];
    expect(restoreAtIndex(items, { id: "b" }, 1, (item) => item.id)).toEqual([
      { id: "a" },
      { id: "b" },
      { id: "c" },
    ]);
    expect(restoreAtIndex(items, { id: "a" }, 1, (item) => item.id)).toBe(items);
  });

  it("exports a UTC date key in JSON and spreadsheet-ready daily CSV including screen time", () => {
    const payload: BackupPayload = {
      ...emptyBackup,
      habits: [{
        id: "habit_1",
        name: 'Read, "daily"',
        sortOrder: 0,
        archived: false,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        logs: [{
          id: "log_1",
          date: "2026-12-24",
          completed: true,
          createdAt: "2026-12-25T01:00:00.000Z",
        }],
      }],
      steps: [{
        id: "step_1",
        date: "2026-12-24",
        steps: 1200,
        source: "macro",
        createdAt: "2026-12-25T01:00:00.000Z",
        updatedAt: "2026-12-25T01:00:00.000Z",
      }],
      screenTime: [{ date: "2026-12-24", minutes: 55 }],
    };
    const json = formatBackupJson(payload);
    expect(JSON.parse(json).habits[0].logs[0].date).toBe("2026-12-24");
    expect(formatBackupCsv(payload)).toContain(
      '"habit: Read, ""daily"""\n2026-12-24,,1200,55,1'
    );
    expect(formatBackupCsv(emptyBackup)).toBe("date,weight_kg,steps,screen_time_minutes");
  });
});
