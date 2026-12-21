import { useState } from "react";
import { apiFetch } from "../api/client";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3001";

export default function SettingsModal({
  apiKeyPrefix,
  onClose,
  onRotated,
}: {
  apiKeyPrefix: string | null;
  onClose: () => void;
  onRotated: () => void;
}) {
  const [rawKey, setRawKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleGenerate() {
    setLoading(true);
    try {
      const res = await apiFetch<{ apiKey: string }>("/api/auth/api-key", { method: "POST" });
      setRawKey(res.apiKey);
      onRotated();
    } finally {
      setLoading(false);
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