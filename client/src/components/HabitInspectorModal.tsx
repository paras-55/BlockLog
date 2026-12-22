import { useMemo } from "react";
import { computeHabitAnalytics, toDateKey } from "../lib/habitAnalytics";
import { getMilestoneBadge } from "./TodayStrip";

interface HabitSummary {
  id: string;
  name: string;
  archived?: boolean;
}

export default function HabitInspectorModal({
  habit,
  allHabits,
  logsMap,
  onClose,
}: {
  habit: HabitSummary;
  allHabits: HabitSummary[];
  logsMap: Record<string, string[]>;
  onClose: () => void;
}) {
  const today = useMemo(() => new Date(), []);
  const doneSet = useMemo(() => new Set(logsMap[habit.id] ?? []), [logsMap, habit.id]);

  const analytics = useMemo(
    () => computeHabitAnalytics(habit.id, allHabits, logsMap, today),
    [habit.id, allHabits, logsMap, today]
  );

  // Build 12-week (84-day) heatmap grid
  const heatmapDays = useMemo(() => {
    const out: { key: string; done: boolean; isToday: boolean }[] = [];
    const todayKey = toDateKey(today);
    for (let offset = -83; offset <= 0; offset++) {
      const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      dt.setDate(dt.getDate() + offset);
      const key = toDateKey(dt);
      out.push({ key, done: doneSet.has(key), isToday: key === todayKey });
    }
    return out;
  }, [doneSet, today]);

  const milestone = getMilestoneBadge(analytics.currentStreak);

  return (
    <div
      className="modal-backdrop is-open"
      role="dialog"
      aria-modal="true"
      aria-label={`${habit.name} analytics`}
      onClick={onClose}
    >
      <div className="modal inspector-modal" onClick={(e) => e.stopPropagation()}>
        <div className="inspector-head">
          <div>
            <h2 className="modal-title" style={{ marginBottom: 2 }}>
              {habit.name}
              {milestone && <span className="milestone-badge">{milestone}</span>}
            </h2>
            <p className="modal-desc" style={{ marginBottom: 0 }}>
              90-day behavioral analytics &amp; ML miss-risk forecast
            </p>
          </div>
          <span className={`risk-pill risk-${analytics.riskLabel.toLowerCase()}`}>
            {doneSet.has(toDateKey(today))
              ? "Done today"
              : `${analytics.riskLabel} miss risk · ${analytics.missRiskPct}%`}
          </span>
        </div>

        <div className="inspector-stats">
          <div className="inspector-stat">
            <span className="inspector-stat-label">Current Streak</span>
            <strong className="tabular">{analytics.currentStreak}d</strong>
          </div>
          <div className="inspector-stat">
            <span className="inspector-stat-label">Best (90d)</span>
            <strong className="tabular">{analytics.bestStreak}d</strong>
          </div>
          <div className="inspector-stat">
            <span className="inspector-stat-label">30d Rate</span>
            <strong className="tabular">{analytics.rate30d}%</strong>
          </div>
          <div className="inspector-stat">
            <span className="inspector-stat-label">Recovery</span>
            <strong className="tabular">{analytics.recoveryRatePct}%</strong>
          </div>
        </div>

        <div className="inspector-section">
          <div className="inspector-section-title">12-Week Heatmap</div>
          <div className="inspector-heatmap" role="img" aria-label="12-week completion heatmap">
            {heatmapDays.map((d) => (
              <span
                key={d.key}
                title={`${d.key}: ${d.done ? "Completed" : "Missed"}`}
                className={`hm-cell${d.done ? " is-done" : ""}${d.isToday ? " is-today" : ""}`}
              />
            ))}
          </div>
        </div>

        <div className="inspector-section">
          <div className="inspector-section-title">Day-of-Week Breakdown</div>
          <div className="inspector-dow">
            {analytics.byDow.map((d) => (
              <div key={d.dow} className="dow-bar-col">
                <div className="dow-bar-track">
                  <span
                    className="dow-bar-fill"
                    style={{ height: `${Math.max(4, d.rate)}%` }}
                    title={`${d.label}: ${d.rate}% (${d.done}/${d.total})`}
                  />
                </div>
                <span className="dow-bar-label">{d.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="inspector-section">
          <div className="inspector-section-title">AI / ML Insights</div>
          <ul className="inspector-insights">
            {analytics.insights.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>

        <div className="modal-actions">
          <button className="btn btn-primary" type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}