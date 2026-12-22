import { useRef, useState, type ChangeEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../api/client";
import { useToast } from "./Toast";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3001";

interface BackupHabit {
  id: string;
  name: string;
  sortOrder?: number;
  archived?: boolean;
  logs?: string[];
}

interface BackupTask {
  id: string;
  text: string;
  completed?: boolean;
  sortOrder?: number;
}

interface BackupPayload {
  version: 1;
  exportedAt: string;
  habits: BackupHabit[];
  tasks: BackupTask[];
  weights: { date: string; weightKg: number }[];
  steps: { date: string; steps: number }[];
  goals: {
    weightGoalKg: number | null;
    stepsGoal: number | null;
  };
}

interface HabitsApiResponse {
  habits: BackupHabit[];
  logs?: Record<string, string[]>;
}

interface TasksApiResponse {
  tasks: BackupTask[];
}

interface MetricsApiResponse {
  weights: { date: string; weightKg: number }[];
  steps: { date: string; steps: number }[];
  weightGoalKg: number | null;
  stepsGoal: number | null;
}

function todayKey(): string {
  const d = new Date();
  const p = (n: number) => (n < 10 ? `0${n}` : String(n));
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function escapeCsv(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return "";
  const str = String(val);
  if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export default function SettingsModal({
  apiKeyPrefix,
  onClose,
  onRotated,
}: {
  apiKeyPrefix: string | null;
  onClose: () => void;
  onRotated: () => void;
}) {
  const qc = useQueryClient();
  const { showToast, showError } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [rawKey, setRawKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<"json" | "csv" | "import" | null>(null);

  async function handleGenerate() {
    setLoading(true);
    try {
      const res = await apiFetch<{ apiKey: string }>("/api/auth/api-key", { method: "POST" });
      setRawKey(res.apiKey);
      onRotated();
    } catch {
      showError("Couldn't generate API key");
    } finally {
      setLoading(false);
    }
  }

  async function fetchFullBackup(): Promise<BackupPayload> {
    const end = todayKey();
    const [habitsRes, tasksRes, metricsRes] = await Promise.all([
      apiFetch<HabitsApiResponse | BackupHabit[]>(`/api/habits?from=2020-01-01&to=${end}`),
      apiFetch<TasksApiResponse | BackupTask[]>("/api/tasks"),
      apiFetch<MetricsApiResponse>(`/api/metrics?from=2020-01-01&to=${end}`),
    ]);

    const rawHabits = Array.isArray(habitsRes) ? habitsRes : habitsRes.habits ?? [];
    const logsMap = !Array.isArray(habitsRes) && habitsRes.logs ? habitsRes.logs : null;
    const habits: BackupHabit[] = rawHabits.map((h) => ({
      id: h.id,
      name: h.name,
      sortOrder: h.sortOrder,
      archived: h.archived,
      logs: logsMap ? logsMap[h.id] ?? [] : h.logs ?? [],
    }));

    const tasks = Array.isArray(tasksRes) ? tasksRes : tasksRes.tasks ?? [];

    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      habits,
      tasks,
      weights: (metricsRes.weights ?? []).map((w) => ({
        date: w.date,
        weightKg: Number(w.weightKg),
      })),
      steps: (metricsRes.steps ?? []).map((s) => ({
        date: s.date,
        steps: Number(s.steps),
      })),
      goals: {
        weightGoalKg: metricsRes.weightGoalKg ?? null,
        stepsGoal: metricsRes.stepsGoal ?? null,
      },
    };
  }

  async function handleExportJson() {
    setBusyAction("json");
    try {
      const payload = await fetchFullBackup();
      triggerDownload(
        `blocklog-backup-${todayKey()}.json`,
        JSON.stringify(payload, null, 2),
        "application/json"
      );
      showToast({ message: "JSON backup exported", kind: "info" });
    } catch {
      showError("Couldn't export JSON backup");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleExportCsv() {
    setBusyAction("csv");
    try {
      const payload = await fetchFullBackup();
      const dateSet = new Set<string>();
      const weightByDate = new Map<string, number>();
      const stepsByDate = new Map<string, number>();
      const habitLogsById = new Map<string, Set<string>>();

      for (const w of payload.weights) {
        dateSet.add(w.date);
        weightByDate.set(w.date, w.weightKg);
      }
      for (const s of payload.steps) {
        dateSet.add(s.date);
        stepsByDate.set(s.date, s.steps);
      }
      for (const h of payload.habits) {
        const set = new Set(h.logs ?? []);
        habitLogsById.set(h.id, set);
        set.forEach((d) => dateSet.add(d));
      }

      const sortedDates = Array.from(dateSet).sort((a, b) => a.localeCompare(b));
      const headers = [
        "date",
        "weight_kg",
        "steps",
        ...payload.habits.map((h) => h.name),
      ];

      const rows = [
        headers.map(escapeCsv).join(","),
        ...sortedDates.map((d) =>
          [
            d,
            weightByDate.get(d) ?? "",
            stepsByDate.get(d) ?? "",
            ...payload.habits.map((h) => (habitLogsById.get(h.id)?.has(d) ? 1 : 0)),
          ]
            .map(escapeCsv)
            .join(",")
        ),
      ];

      triggerDownload(
        `blocklog-export-${todayKey()}.csv`,
        rows.join("\n"),
        "text/csv;charset=utf-8"
      );
      showToast({ message: "CSV exported", kind: "info" });
    } catch {
      showError("Couldn't export CSV");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleImportFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setBusyAction("import");
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<BackupPayload>;
      if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.habits)) {
        showError("Invalid backup JSON file");
        return;
      }

      if (parsed.goals) {
        await apiFetch("/api/metrics/goals", {
          method: "PATCH",
          body: JSON.stringify({
            weightGoalKg: parsed.goals.weightGoalKg ?? null,
            stepsGoal: parsed.goals.stepsGoal ?? null,
          }),
        });
      }

      for (const w of parsed.weights ?? []) {
        if (w?.date && typeof w.weightKg === "number") {
          await apiFetch(`/api/metrics/weights/${w.date}`, {
            method: "PUT",
            body: JSON.stringify({ weightKg: w.weightKg }),
          });
        }
      }

      for (const s of parsed.steps ?? []) {
        if (s?.date && typeof s.steps === "number") {
          await apiFetch(`/api/metrics/steps/${s.date}`, {
            method: "PUT",
            body: JSON.stringify({ steps: s.steps }),
          });
        }
      }

      for (const h of parsed.habits) {
        if (!h?.name) continue;
        const createdRes = await apiFetch<BackupHabit | { habit: BackupHabit }>("/api/habits", {
          method: "POST",
          body: JSON.stringify({ name: h.name }),
        });
        const created = "habit" in createdRes ? createdRes.habit : createdRes;
        if (created?.id && Array.isArray(h.logs)) {
          for (const date of h.logs) {
            await apiFetch(`/api/habits/${created.id}/logs/${date}`, {
              method: "PUT",
              body: JSON.stringify({ completed: true }),
            });
          }
        }
      }

      for (const t of parsed.tasks ?? []) {
        if (!t?.text || t.completed) continue;
        await apiFetch("/api/tasks", {
          method: "POST",
          body: JSON.stringify({ text: t.text }),
        });
      }

      await qc.invalidateQueries();
      showToast({ message: "Backup imported", kind: "info" });
    } catch {
      showError("Couldn't import backup");
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="modal-backdrop is-open" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title">MacroDroid Sync Setup</h2>
        <p className="modal-desc">
          Generate a dedicated API key for your phone to push daily steps straight to BlockLog.
        </p>

        <div className="field">
          <label>Current Key Prefix</label>
          <code style={{ fontSize: 12 }}>{apiKeyPrefix ?? "None generated yet"}</code>
        </div>

        {rawKey && (
          <div className="field" style={{ padding: 10, borderRadius: 10, background: "var(--accent-soft)", border: "1px solid var(--accent)" }}>
            <label style={{ color: "var(--accent)" }}>Copy now (shown once)</label>
            <code style={{ wordBreak: "break-all", fontSize: 12 }}>{rawKey}</code>
          </div>
        )}

        <div className="field" style={{ fontSize: 12, color: "var(--text-secondary)", gap: 4 }}>
          <div><strong>Endpoint:</strong> <code>POST {API_URL}/api/ingest/steps</code></div>
          <div><strong>Header:</strong> <code>x-api-key: &lt;your-raw-key&gt;</code></div>
          <div><strong>Body:</strong> <code>{`{"steps": "{v=daily_steps}"}`}</code></div>
        </div>

        <div className="field" style={{ paddingTop: 12, borderTop: "1px solid var(--border)", gap: 8 }}>
          <label>Data Backup &amp; Export</label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button
              className="btn"
              type="button"
              disabled={busyAction !== null}
              onClick={handleExportJson}
            >
              {busyAction === "json" ? "Exporting..." : "Export JSON"}
            </button>
            <button
              className="btn"
              type="button"
              disabled={busyAction !== null}
              onClick={handleExportCsv}
            >
              {busyAction === "csv" ? "Exporting..." : "Export CSV"}
            </button>
            <button
              className="btn"
              type="button"
              disabled={busyAction !== null}
              onClick={() => fileInputRef.current?.click()}
            >
              {busyAction === "import" ? "Importing..." : "Import JSON"}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={handleImportFile}
            />
          </div>
        </div>

        <div className="modal-actions">
          <button className="btn" type="button" onClick={onClose}>Close</button>
          <button className="btn btn-primary" type="button" onClick={handleGenerate} disabled={loading}>
            {loading ? "Generating..." : apiKeyPrefix ? "Rotate API Key" : "Generate API Key"}
          </button>
        </div>
      </div>
    </div>
  );
}