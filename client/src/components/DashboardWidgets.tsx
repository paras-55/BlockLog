import { useEffect, useState, type ChangeEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../api/client";
import {
  DASHBOARD_WIDGET_IDS,
  moveDashboardWidget,
  type DashboardWidgetId,
  updateWidgetSelection,
} from "../lib/dashboardWidgets";
import HabitMatrix, { type HabitStats } from "./HabitMatrix";
import ScreenTimeTrend from "./ScreenTimeTrend";
import TaskList from "./TaskList";
import TrendChart from "./TrendChart";
import "./DashboardWidgets.css";

interface WidgetPreferences {
  widgets: DashboardWidgetId[];
}

interface WidgetOption {
  id: DashboardWidgetId;
  title: string;
  description: string;
}

const WIDGET_OPTIONS: WidgetOption[] = [
  {
    id: "habits",
    title: "Habits Tracker Chart",
    description: "Daily habit consistency and completion",
  },
  {
    id: "steps",
    title: "Steps Graph",
    description: "Daily step counts and historical trends",
  },
  {
    id: "weight",
    title: "Weight Graph",
    description: "Weight history and changes over time",
  },
  {
    id: "screenTime",
    title: "Screen Time Graph",
    description: "Daily screen-time usage in hours and minutes",
  },
  {
    id: "tasks",
    title: "Task List",
    description: "Open tasks and completion controls",
  },
];

const DEFAULT_WIDGETS: DashboardWidgetId[] = [...DASHBOARD_WIDGET_IDS];
const EMPTY_WIDGETS: DashboardWidgetId[] = [];
const DEMO_WIDGETS_KEY = "blocklog_demo_dashboard_widgets_v1";

function isDashboardWidgetId(value: unknown): value is DashboardWidgetId {
  return DASHBOARD_WIDGET_IDS.some((id) => id === value);
}

function readDemoWidgets(): DashboardWidgetId[] {
  try {
    const raw = window.localStorage.getItem(DEMO_WIDGETS_KEY);
    if (!raw) return [...DEFAULT_WIDGETS];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_WIDGETS];
    const seen = new Set<DashboardWidgetId>();
    return parsed.filter((value): value is DashboardWidgetId => {
      if (!isDashboardWidgetId(value) || seen.has(value)) return false;
      seen.add(value);
      return true;
    });
  } catch {
    return [...DEFAULT_WIDGETS];
  }
}

function parseWidgetPreferences(value: unknown): WidgetPreferences {
  if (typeof value !== "object" || value === null || !("widgets" in value)) {
    throw new Error("Invalid widget preferences response.");
  }

  const rawWidgets = value.widgets;
  if (!Array.isArray(rawWidgets)) {
    throw new Error("Invalid widget preferences response.");
  }

  const widgets = rawWidgets.filter(isDashboardWidgetId);
  if (
    widgets.length !== rawWidgets.length ||
    new Set(widgets).size !== widgets.length
  ) {
    throw new Error("Invalid widget preferences response.");
  }
  return { widgets };
}

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function currentMonthRange(now: Date): { from: string; to: string } {
  const from = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-01`;
  const to = toDateKey(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  return { from, to };
}

export function WidgetCustomizationDialog({
  selected,
  onToggle,
  onMove,
  onSave,
  onClose,
  isSaving,
  error,
}: {
  selected: DashboardWidgetId[];
  onToggle: (id: DashboardWidgetId, checked: boolean) => void;
  onMove: (id: DashboardWidgetId, offset: number) => void;
  onSave: () => void;
  onClose: () => void;
  isSaving: boolean;
  error: string;
}) {
  const selectedSet = new Set(selected);

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section
        className="modal dashboard-customizer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dashboard-customizer-title"
      >
        <div className="dashboard-customizer-heading">
          <div>
            <h2 className="modal-title" id="dashboard-customizer-title">Customize home screen</h2>
            <p className="modal-desc">Choose widgets and arrange their order.</p>
          </div>
          <button
            className="btn btn-icon"
            type="button"
            aria-label="Close"
            onClick={onClose}
            disabled={isSaving}
          >
            &times;
          </button>
        </div>

        <div className="widget-options">
          {WIDGET_OPTIONS.map((option) => {
            const checked = selectedSet.has(option.id);
            const order = selected.indexOf(option.id);
            return (
              <div
                className={`widget-option${checked ? " is-selected" : ""}`}
                key={option.id}
              >
                <label className="widget-option-label">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={isSaving}
                    onChange={(event: ChangeEvent<HTMLInputElement>) =>
                      onToggle(option.id, event.target.checked)
                    }
                  />
                  <span className="widget-option-copy">
                    <strong>{option.title}</strong>
                    <small>{option.description}</small>
                  </span>
                </label>
                {checked && (
                  <div
                    className="widget-order-controls"
                    role="group"
                    aria-label={`Reorder ${option.title}`}
                  >
                    <button
                      className="btn btn-icon"
                      type="button"
                      aria-label={`Move ${option.title} up`}
                      disabled={isSaving || order === 0}
                      onClick={() => onMove(option.id, -1)}
                    >
                      <span aria-hidden="true">&uarr;</span>
                    </button>
                    <button
                      className="btn btn-icon"
                      type="button"
                      aria-label={`Move ${option.title} down`}
                      disabled={isSaving || order === selected.length - 1}
                      onClick={() => onMove(option.id, 1)}
                    >
                      <span aria-hidden="true">&darr;</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {error && <p className="widget-save-error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button className="btn btn-ghost" type="button" onClick={onClose} disabled={isSaving}>
            Cancel
          </button>
          <button className="btn btn-primary" type="button" onClick={onSave} disabled={isSaving}>
            {isSaving ? "Saving..." : "Save widgets"}
          </button>
        </div>
      </section>
    </div>
  );
}

function WidgetQueryState({
  title,
  loading,
  error,
  onRetry,
  children,
}: {
  title: string;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  children: React.ReactNode;
}) {
  if (loading) {
    return (
      <div className="widget-data-state" role="status">
        <strong>{title}</strong>
        <span>Loading data...</span>
      </div>
    );
  }
  if (error) {
    return (
      <div className="widget-data-state is-error" role="alert">
        <strong>{title}</strong>
        <span>{error instanceof Error ? error.message : "Couldn't load this widget."}</span>
        <button className="btn btn-ghost" type="button" onClick={onRetry}>Retry</button>
      </div>
    );
  }
  return <>{children}</>;
}

export default function DashboardWidgets({
  demoMode,
  userId,
  onStatsChange,
  onWidgetsChange,
}: {
  demoMode: boolean;
  userId: string | undefined;
  onStatsChange: (stats: HabitStats) => void;
  onWidgetsChange?: (hasHabitsWidget: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [demoWidgets, setDemoWidgets] = useState<DashboardWidgetId[]>(readDemoWidgets);
  const [isCustomizerOpen, setIsCustomizerOpen] = useState(false);
  const [draft, setDraft] = useState<DashboardWidgetId[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [dashboardError, setDashboardError] = useState("");
  const preferencesKey = ["dashboard-widgets", userId] as const;

  const preferencesQuery = useQuery<WidgetPreferences>({
    queryKey: preferencesKey,
    queryFn: async () =>
      parseWidgetPreferences(await apiFetch<unknown>("/api/dashboard/widgets")),
    enabled: !demoMode && Boolean(userId),
  });

  const selectedWidgets = demoMode
    ? demoWidgets
    : preferencesQuery.data?.widgets ?? EMPTY_WIDGETS;
  const hasHabitsWidget = selectedWidgets.includes("habits");
  const canRenderDashboard = demoMode || preferencesQuery.isSuccess;

  useEffect(() => {
    onWidgetsChange?.(hasHabitsWidget);
  }, [hasHabitsWidget, onWidgetsChange]);

  const now = new Date();
  const { from, to } = currentMonthRange(now);
  const todayKey = toDateKey(now);
  const needsHabits = hasHabitsWidget;
  const needsMetrics =
    selectedWidgets.includes("steps") || selectedWidgets.includes("weight");

  const habitsQuery = useQuery({
    queryKey: ["habits", from, to],
    queryFn: () => apiFetch<unknown>(`/api/habits?from=${from}&to=${to}`),
    enabled: !demoMode && needsHabits,
  });
  const metricsQuery = useQuery({
    queryKey: ["metrics"],
    queryFn: () =>
      apiFetch<unknown>(`/api/metrics?from=2020-01-01&to=${todayKey}`),
    enabled: !demoMode && needsMetrics,
  });
  const screenTimeQuery = useQuery({
    queryKey: ["screentime"],
    queryFn: () => apiFetch<unknown>("/api/metrics/screentime"),
    enabled: !demoMode && selectedWidgets.includes("screenTime"),
  });
  const tasksQuery = useQuery({
    queryKey: ["tasks"],
    queryFn: () => apiFetch<unknown>("/api/tasks"),
    enabled: !demoMode && selectedWidgets.includes("tasks"),
  });

  async function saveWidgets(widgets: DashboardWidgetId[]) {
    setIsSaving(true);
    setSaveError("");
    setDashboardError("");
    try {
      if (demoMode) {
        window.localStorage.setItem(DEMO_WIDGETS_KEY, JSON.stringify(widgets));
        setDemoWidgets(widgets);
      } else {
        const saved = parseWidgetPreferences(
          await apiFetch<unknown>("/api/dashboard/widgets", {
            method: "PUT",
            body: JSON.stringify({ widgets }),
          })
        );
        queryClient.setQueryData(preferencesKey, saved);
      }
      setIsCustomizerOpen(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Couldn't save widget preferences.";
      setSaveError(message);
      setDashboardError(message);
    } finally {
      setIsSaving(false);
    }
  }

  function openCustomizer() {
    setDraft([...selectedWidgets]);
    setSaveError("");
    setDashboardError("");
    setIsCustomizerOpen(true);
  }

  function toggleDraft(id: DashboardWidgetId, checked: boolean) {
    setDraft((current) => updateWidgetSelection(current, id, checked));
  }

  function renderWidget(id: DashboardWidgetId) {
    const title = WIDGET_OPTIONS.find((option) => option.id === id)?.title ?? "Widget";
    const widget = (() => {
      switch (id) {
        case "habits":
          return (
            <WidgetQueryState
              title={title}
              loading={!demoMode && habitsQuery.isLoading}
              error={!demoMode && habitsQuery.isError ? habitsQuery.error : null}
              onRetry={() => void habitsQuery.refetch()}
            >
              <HabitMatrix demoMode={demoMode} onStatsChange={onStatsChange} />
            </WidgetQueryState>
          );
        case "steps":
        case "weight": {
          const query = metricsQuery;
          return (
            <WidgetQueryState
              title={title}
              loading={!demoMode && query.isLoading}
              error={!demoMode && query.isError ? query.error : null}
              onRetry={() => void query.refetch()}
            >
              <TrendChart demoMode={demoMode} metric={id} />
            </WidgetQueryState>
          );
        }
        case "screenTime":
          return (
            <WidgetQueryState
              title={title}
              loading={!demoMode && screenTimeQuery.isLoading}
              error={!demoMode && screenTimeQuery.isError ? screenTimeQuery.error : null}
              onRetry={() => void screenTimeQuery.refetch()}
            >
              <ScreenTimeTrend demoMode={demoMode} />
            </WidgetQueryState>
          );
        case "tasks":
          return (
            <WidgetQueryState
              title={title}
              loading={!demoMode && tasksQuery.isLoading}
              error={!demoMode && tasksQuery.isError ? tasksQuery.error : null}
              onRetry={() => void tasksQuery.refetch()}
            >
              <TaskList demoMode={demoMode} widgetMode />
            </WidgetQueryState>
          );
      }
    })();

    return (
      <section className="widget-slot" data-widget={id} key={id}>
        <div className="widget-slot-actions">
          <button
            className="btn btn-ghost widget-remove-button"
            type="button"
            aria-label={`Remove ${WIDGET_OPTIONS.find((option) => option.id === id)?.title ?? "widget"}`}
            disabled={isSaving}
            onClick={() => void saveWidgets(selectedWidgets.filter((widgetId) => widgetId !== id))}
          >
            Remove
          </button>
        </div>
        {widget}
      </section>
    );
  }

  return (
    <section className="dashboard-section" aria-labelledby="home-screen-title">
      <div className="dashboard-heading">
        <div>
          <h2 id="home-screen-title">Home Screen</h2>
          <p>Keep the trackers that matter most in view.</p>
        </div>
        <button
          className="btn"
          type="button"
          onClick={openCustomizer}
          disabled={!canRenderDashboard || isSaving}
        >
          Customize widgets
        </button>
      </div>

      {dashboardError && <p className="widget-save-error" role="alert">{dashboardError}</p>}
      {!canRenderDashboard && preferencesQuery.isLoading && (
        <div className="widget-data-state" role="status">Loading widget preferences...</div>
      )}
      {!canRenderDashboard && preferencesQuery.isError && (
        <div className="widget-data-state is-error" role="alert">
          <span>
            {preferencesQuery.error instanceof Error
              ? preferencesQuery.error.message
              : "Couldn't load widget preferences."}
          </span>
          <button
            className="btn btn-ghost"
            type="button"
            onClick={() => void preferencesQuery.refetch()}
          >
            Retry
          </button>
        </div>
      )}
      {canRenderDashboard && selectedWidgets.length === 0 && (
        <div className="dashboard-empty">
          <strong>Your home screen is clear.</strong>
          <span>Select one or more widgets to add them here.</span>
          <button className="btn btn-primary" type="button" onClick={openCustomizer}>
            Choose widgets
          </button>
        </div>
      )}
      {canRenderDashboard && selectedWidgets.length > 0 && (
        <div className="dashboard-grid">{selectedWidgets.map(renderWidget)}</div>
      )}

      {isCustomizerOpen && (
        <WidgetCustomizationDialog
          selected={draft}
          onToggle={toggleDraft}
          onMove={(id, offset) =>
            setDraft((current) => moveDashboardWidget(current, id, offset))
          }
          onSave={() => void saveWidgets(draft)}
          onClose={() => setIsCustomizerOpen(false)}
          isSaving={isSaving}
          error={saveError}
        />
      )}
    </section>
  );
}
