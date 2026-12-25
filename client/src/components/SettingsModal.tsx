import { useRef, useState, type ChangeEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../api/client";
import { useToast } from "./Toast";
import {
  formatBackupCsv,
  formatBackupJson,
  type BackupPayload,
} from "../lib/exportFormatting";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3001";

interface ImportHabit {
  name: string;
  logs?: (string | { date: string; completed?: boolean })[];
}

interface ImportPayload extends Partial<Omit<BackupPayload, "habits">> {
  habits?: ImportHabit[];
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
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
    return apiFetch<BackupPayload>("/api/export");
  }

  async function handleExportJson() {
    setBusyAction("json");
    try {
      const payload = await fetchFullBackup();
      triggerDownload(
        `blocklog-backup-${todayKey()}.json`,
        formatBackupJson(payload),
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
      triggerDownload(
        `blocklog-export-${todayKey()}.csv`,
        formatBackupCsv(payload),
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
      const parsed = JSON.parse(text) as ImportPayload;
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

      for (const entry of parsed.screenTime ?? []) {
        if (entry?.date && Number.isInteger(entry.minutes)) {
          await apiFetch("/api/metrics/screentime", {
            method: "POST",
            body: JSON.stringify(entry),
          });
        }
      }

      for (const h of parsed.habits) {
        if (!h?.name) continue;
        const createdRes = await apiFetch<{ id: string } | { habit: { id: string } }>("/api/habits", {
          method: "POST",
          body: JSON.stringify({ name: h.name }),
        });
        const created = "habit" in createdRes ? createdRes.habit : createdRes;
        if (created?.id && Array.isArray(h.logs)) {
          for (const log of h.logs) {
            const date = typeof log === "string" ? log : log.completed === false ? null : log.date;
            if (!date) continue;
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