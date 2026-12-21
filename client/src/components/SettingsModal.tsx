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
      const res = await apiFetch<{ apiKey: string }>("/api/auth/api-key", {
        method: "POST",
      });
      setRawKey(res.apiKey);
      onRotated();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.6)",
        display: "grid",
        placeItems: "center",
        zIndex: 50,
        padding: "1rem",
      }}
      onClick={onClose}
    >
      <div
        className="card"
        style={{ width: "100%", maxWidth: 480, padding: "1.5rem", borderRadius: 12, background: "#14171f" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
          <h2 style={{ margin: 0, fontSize: "1.05rem" }}>MacroDroid Sync Settings</h2>
          <button type="button" onClick={onClose}>Close</button>
        </div>

        <p style={{ fontSize: "0.85rem", opacity: 0.75, marginBottom: "0.75rem" }}>
          Current key prefix: <code>{apiKeyPrefix ?? "None generated"}</code>
        </p>

        <button type="button" onClick={handleGenerate} disabled={loading}>
          {loading ? "Generating..." : apiKeyPrefix ? "Rotate API Key" : "Generate API Key"}
        </button>

        {rawKey && (
          <div style={{ marginTop: "1rem", padding: "0.75rem", borderRadius: 8, background: "rgba(34,197,94,0.12)" }}>
            <div style={{ fontSize: "0.8rem", marginBottom: "0.35rem" }}>Copy now (shown once):</div>
            <code style={{ wordBreak: "break-all", fontSize: "0.8rem" }}>{rawKey}</code>
          </div>
        )}

        <div style={{ marginTop: "1.25rem", fontSize: "0.8rem", opacity: 0.8, display: "grid", gap: "0.35rem" }}>
          <div><strong>Endpoint:</strong> <code>POST {API_URL}/api/ingest/steps</code></div>
          <div><strong>Header:</strong> <code>x-api-key: &lt;your-raw-key&gt;</code></div>
          <div><strong>Body:</strong> <code>{`{"steps": "{v=daily_steps}"}`}</code></div>
        </div>
      </div>
    </div>
  );
}