import { useCallback, useEffect, useState, type FormEvent, type MouseEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "./api/client";
import { clearUserQueryCache } from "./lib/queryCache";
import HabitMatrix, { type HabitStats } from "./components/HabitMatrix";
import TaskList from "./components/TaskList";
import TrendChart from "./components/TrendChart";
import ScreenTimeTrend from "./components/ScreenTimeTrend";
import InsightsPanel from "./components/InsightsPanel";
import AIAssistantView from "./components/AIAssistantView";
import PrimaryNavigation from "./components/PrimaryNavigation";
import SettingsModal from "./components/SettingsModal";
import SplashOverlay from "./components/SplashOverlay";
import LoginBackground from "./components/LoginBackground";
import { parseAppView, type AppView } from "./lib/appNavigation";

interface User {
  id: string;
  email: string;
  timezone: string;
  weightGoalKg: number | null;
  stepsGoal: number | null;
  apiKeyPrefix: string | null;
}

const STORAGE_THEME_KEY = "blocklog_theme";

export default function App() {
  const queryClient = useQueryClient();
  const [showSplash, setShowSplash] = useState(true);
  const [demoMode, setDemoMode] = useState(false);
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [stats, setStats] = useState<HabitStats>({ todayPct: 0, streak: 0, monthPct: 0 });
  const [activeView, setActiveView] = useState<AppView>(
    () => parseAppView(window.location.hash) ?? "dashboard"
  );
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light"
  );

  const handleStatsChange = useCallback((next: HabitStats) => setStats(next), []);
  const handleSplashDone = useCallback(() => setShowSplash(false), []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      window.localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // ignore
    }
    const meta = document.getElementById("meta-theme-color");
    if (meta) meta.setAttribute("content", theme === "dark" ? "#08090a" : "#f6f7f9");
  }, [theme]);

  useEffect(() => {
    const syncViewFromHash = () => {
      const nextView = parseAppView(window.location.hash);
      if (nextView) {
        setActiveView(nextView);
      } else {
        window.history.replaceState(null, "", "#/dashboard");
        setActiveView("dashboard");
      }
    };

    window.addEventListener("hashchange", syncViewFromHash);
    syncViewFromHash();
    return () => window.removeEventListener("hashchange", syncViewFromHash);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [activeView]);

  useEffect(() => {
    let intervalId: number | null = null;
    const dashboardQueryKeys = new Set(["habits", "tasks", "metrics", "screentime", "insights"]);
    const refetchVisibleQueries = () => {
      if (document.visibilityState === "visible") {
        void queryClient.invalidateQueries({
          refetchType: "active",
          predicate: (query) => dashboardQueryKeys.has(String(query.queryKey[0])),
        });
      }
    };
    const stopPolling = () => {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
    };
    const startPolling = () => {
      if (document.visibilityState !== "visible" || intervalId !== null) return;
      intervalId = window.setInterval(refetchVisibleQueries, 15_000);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        startPolling();
        refetchVisibleQueries();
      } else {
        stopPolling();
      }
    };

    window.addEventListener("focus", refetchVisibleQueries);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    startPolling();
    return () => {
      window.removeEventListener("focus", refetchVisibleQueries);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      stopPolling();
    };
  }, [queryClient]);

  function toggleTheme(e: MouseEvent<HTMLButtonElement>) {
    const nextTheme = theme === "dark" ? "light" : "dark";
    const x = e.clientX || window.innerWidth / 2;
    const y = e.clientY || 32;
    const maxRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void> };
    };

    if (doc.startViewTransition && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const transition = doc.startViewTransition(() => {
        document.documentElement.setAttribute("data-theme", nextTheme);
        setTheme(nextTheme);
      });
      transition.ready
        .then(() => {
          document.documentElement.animate(
            {
              clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${maxRadius}px at ${x}px ${y}px)`],
            },
            {
              duration: 600,
              easing: "cubic-bezier(0.22, 1, 0.36, 1)",
              pseudoElement: "::view-transition-new(root)",
            }
          );
        })
        .catch(() => {});
      return;
    }
    setTheme(nextTheme);
  }

  const { data: user, isLoading } = useQuery<User | null>({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        const res = await apiFetch<User | { user: User }>("/api/auth/me");
        return "user" in res ? res.user : res;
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
      clearUserQueryCache(queryClient);
      await queryClient.invalidateQueries({ queryKey: ["me"] });
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    if (demoMode) {
      clearUserQueryCache(queryClient);
      setDemoMode(false);
      return;
    }
    await apiFetch("/api/auth/logout", { method: "POST" });
    clearUserQueryCache(queryClient);
    queryClient.removeQueries({ queryKey: ["me"] });
  }

  let content;

  if (isLoading && !demoMode) {
    content = (
      <div
        style={{
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          color: "var(--text-muted)",
          background: "var(--bg, #08090a)",
        }}
      >
        Loading BlockLog...
      </div>
    );
  } else if (!user && !demoMode) {
    content = (
      <div
        style={{
          position: "relative",
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          padding: 16,
        }}
      >
        <LoginBackground />
        <main className="modal login-card" style={{ maxWidth: 380, width: "100%" }}>
          <div className="brand" style={{ marginBottom: 4 }}>
            <img src="/icon.png" alt="BlockLog logo" className="brand-logo" width={28} height={28} />
            <h1 className="brand-title">BlockLog</h1>
          </div>
          <p className="modal-desc">
            {isRegister ? "Create your account" : "Sign in to sync your tracker"}
          </p>

          <form onSubmit={handleSubmit} style={{ display: "grid", gap: 10 }}>
            <input
              className="input"
              type="email"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <input
              className="input"
              type="password"
              placeholder="Password (min 8 chars)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />
            {authError && (
              <p style={{ color: "var(--danger)", fontSize: 12, margin: 0 }}>{authError}</p>
            )}
            <button className="btn btn-primary" type="submit" disabled={submitting}>
              {submitting ? "Please wait..." : isRegister ? "Register" : "Sign In"}
            </button>
          </form>

          <div className="modal-actions">
            <button className="btn btn-ghost" type="button" onClick={() => setIsRegister((v) => !v)}>
              {isRegister ? "Have an account? Sign in" : "Need an account? Register"}
            </button>
            <button className="btn" type="button" onClick={() => setDemoMode(true)}>
              Try Demo
            </button>
          </div>
        </main>
      </div>
    );
  } else {
    content = (
      <div className="app-shell">
        <header className="topbar">
          <div className="brand">
            <img src="/icon.png" alt="BlockLog logo" className="brand-logo" width={28} height={28} />
            <h1 className="brand-title">BlockLog</h1>
          </div>

          <PrimaryNavigation activeView={activeView} className="primary-nav-desktop" />

          <div className="topbar-right">
            {activeView === "dashboard" && (
              <div className="stat-group tabular" aria-label="Habit summary">
                <span className="stat-item">Today <strong>{stats.todayPct}%</strong></span>
                <span className="stat-item">Streak <strong>{stats.streak}d</strong></span>
                <span className="stat-item">Month <strong className="is-accent">{stats.monthPct}%</strong></span>
              </div>
            )}

            <button
              className="theme-toggle"
              type="button"
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              aria-pressed={theme === "dark"}
              title="Toggle light / dark theme"
              onClick={toggleTheme}
            >
              <svg className="icon-moon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79Z" />
              </svg>
              <svg className="icon-sun" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
              </svg>
            </button>
          </div>
        </header>

        <main className="view-content">
          {activeView === "dashboard" && (
            <>
              <HabitMatrix demoMode={demoMode} onStatsChange={handleStatsChange} />
              <TaskList demoMode={demoMode} />
              <div className="trends-grid">
                <TrendChart demoMode={demoMode} />
                <ScreenTimeTrend demoMode={demoMode} />
              </div>
            </>
          )}
          {activeView === "insights" && <InsightsPanel demoMode={demoMode} />}
          {activeView === "assistant" && <AIAssistantView />}
        </main>

        <footer className="footer">
          <div className="sync-status">
            <span className={`status-dot${demoMode ? "" : " is-ok"}`} />
            <span>{demoMode ? "Demo mode (local only)" : `Synced · ${user?.email}`}</span>
          </div>
          <div className="footer-actions">
            <button className="btn btn-ghost" type="button" onClick={() => queryClient.invalidateQueries()}>
              Refresh
            </button>
            {!demoMode && (
              <button className="btn btn-ghost" type="button" onClick={() => setShowSettings(true)}>
                Sync Setup
              </button>
            )}
            <button className="btn btn-ghost" type="button" onClick={handleLogout}>
              {demoMode ? "Exit Demo" : "Sign Out"}
            </button>
          </div>
        </footer>

        <PrimaryNavigation activeView={activeView} className="primary-nav-mobile" />

        {showSettings && !demoMode && (
          <SettingsModal
            apiKeyPrefix={user?.apiKeyPrefix ?? null}
            onClose={() => setShowSettings(false)}
            onRotated={() => queryClient.invalidateQueries({ queryKey: ["me"] })}
          />
        )}
      </div>
    );
  }

  return (
    <>
      {showSplash && <SplashOverlay onDone={handleSplashDone} />}
      {content}
    </>
  );
}