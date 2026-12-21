import { FormEvent, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "./api/client";
import HabitMatrix from "./components/HabitMatrix";
import TaskList from "./components/TaskList";
import TrendChart from "./components/TrendChart";
import SettingsModal from "./components/SettingsModal";

interface User {
  id: string;
  email: string;
  timezone: string;
  weightGoalKg: number | null;
  stepsGoal: number | null;
  apiKeyPrefix: string | null;
}

export default function App() {
  const queryClient = useQueryClient();
  const [demoMode, setDemoMode] = useState(false);
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const { data: user, isLoading } = useQuery<User | null>({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        return await apiFetch<User>("/api/auth/me");
      } catch {
        return null;
      }
    },
    enabled: !demoMode,
  });

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setAuthError("");
    setSubmitting(true);
    try {
      await apiFetch(isRegister ? "/api/auth/register" : "/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      await queryClient.invalidateQueries({ queryKey: ["me"] });
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    if (demoMode) {
      setDemoMode(false);
      return;
    }
    await apiFetch("/api/auth/logout", { method: "POST" });
    queryClient.setQueryData(["me"], null);
  }

  if (isLoading && !demoMode) {
    return <div style={{ padding: "2rem" }}>Loading BlockLog...</div>;
  }

  if (!user && !demoMode) {
    return (
      <main style={{ maxWidth: 400, margin: "12vh auto", padding: "1.5rem" }}>
        <h1 style={{ marginBottom: "0.5rem" }}>BlockLog</h1>
        <p style={{ opacity: 0.7, marginBottom: "1.5rem" }}>
          {isRegister ? "Create an account" : "Sign in to sync your tracker"}
        </p>

        <form onSubmit={handleSubmit} style={{ display: "grid", gap: "0.75rem" }}>
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <input
            type="password"
            placeholder="Password (min 8 chars)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={8}
            required
          />
          {authError && (
            <p style={{ color: "#ef4444", fontSize: "0.875rem" }}>{authError}</p>
          )}
          <button type="submit" disabled={submitting}>
            {submitting ? "Please wait..." : isRegister ? "Register" : "Sign In"}
          </button>
        </form>

        <div style={{ display: "flex", justifyContent: "space-between", marginTop: "1rem" }}>
          <button type="button" onClick={() => setIsRegister((v) => !v)}>
            {isRegister ? "Have an account? Sign in" : "Need an account? Register"}
          </button>
          <button type="button" onClick={() => setDemoMode(true)}>
            Try Demo
          </button>
        </div>
      </main>
    );
  }

  return (
    <main style={{ maxWidth: 960, margin: "0 auto", padding: "1.5rem" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem" }}>
        <div>
          <h1 style={{ margin: 0 }}>BlockLog</h1>
          <small style={{ opacity: 0.7 }}>
            {demoMode ? "Demo Mode (local only)" : user?.email}
          </small>
        </div>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          {!demoMode && (
            <button type="button" onClick={() => setShowSettings(true)}>
              Settings
            </button>
          )}
          <button type="button" onClick={handleLogout}>
            {demoMode ? "Exit Demo" : "Sign Out"}
          </button>
        </div>
      </header>

      <HabitMatrix demoMode={demoMode} />
      <TaskList demoMode={demoMode} />
      <TrendChart demoMode={demoMode} />

      {showSettings && !demoMode && (
        <SettingsModal
          apiKeyPrefix={user?.apiKeyPrefix ?? null}
          onClose={() => setShowSettings(false)}
          onRotated={() => queryClient.invalidateQueries({ queryKey: ["me"] })}
        />
      )}
    </main>
  );
}