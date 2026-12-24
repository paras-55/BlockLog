import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../api/client";

interface WeeklyInsights {
  asOfDate: string;
  hasEnoughData: boolean;
  consistency: Array<{
    days: 7 | 30 | 90;
    consistencyRate: number | null;
    averageScreenTimeMinutes: number | null;
    averageSteps: number | null;
  }>;
  anomalies: Array<{
    metric: "screenTime" | "steps";
    date: string;
    value: number;
    baselineAverage: number;
    deviationPercent: number;
    direction: "spike" | "drop";
  }>;
  atRiskHabits: Array<{
    habitId: string;
    habitName: string;
    riskScore: number;
    currentStreak: number;
  }>;
  correlations: Array<{
    metric: "screenTime" | "steps";
    coefficient: number;
    sampleSize: number;
    summary: string;
  }>;
}

function formatMinutes(minutes: number | null): string {
  if (minutes === null || !Number.isFinite(minutes)) return "—";
  const rounded = Math.round(minutes);
  const hours = Math.floor(rounded / 60);
  const remaining = rounded % 60;
  if (hours === 0) return `${remaining}m`;
  return remaining === 0 ? `${hours}h` : `${hours}h ${remaining}m`;
}

export default function InsightsPanel({ demoMode }: { demoMode: boolean }) {
  const { data, isPending, isError } = useQuery<WeeklyInsights>({
    queryKey: ["insights", "weekly"],
    queryFn: () => apiFetch<WeeklyInsights>("/api/insights/weekly"),
    enabled: !demoMode,
  });

  const periods = data?.consistency ?? [];
  const correlations = data?.correlations ?? [];
  const anomalies = data?.anomalies ?? [];
  const atRiskHabits = (data?.atRiskHabits ?? []).filter((habit) => habit.riskScore >= 35).slice(0, 3);
  const hasDiscoveries = correlations.length > 0 || anomalies.length > 0 || atRiskHabits.length > 0;

  return (
    <section className="card insights-card" aria-labelledby="insights-title">
      <div className="chart-header">
        <div>
          <h2 className="chart-title" id="insights-title">Insights</h2>
          <p className="insights-description">Patterns from your habits, screen time, and steps</p>
        </div>
        {data?.asOfDate && <span className="insights-as-of">Through {data.asOfDate}</span>}
      </div>

      {demoMode ? (
        <p className="insights-empty">Insights are generated from your synced account data.</p>
      ) : isPending ? (
        <p className="insights-empty">Loading your insights...</p>
      ) : isError ? (
        <p className="insights-empty">Insights couldn’t be refreshed. Your existing dashboard data is unchanged.</p>
      ) : !data?.hasEnoughData ? (
        <p className="insights-empty">Log a habit, screen-time entry, or steps to start building insights.</p>
      ) : (
        <>
          <div className="insights-consistency">
            {periods.map((period) => (
              <div className="insight-period" key={period.days}>
                <strong>{period.consistencyRate === null ? "—" : `${period.consistencyRate}%`}</strong>
                <span>{period.days}-day consistency</span>
                <small>
                  Screen {formatMinutes(period.averageScreenTimeMinutes)} · Steps{" "}
                  {period.averageSteps === null || !Number.isFinite(period.averageSteps)
                    ? "—"
                    : Math.round(period.averageSteps).toLocaleString()}
                </small>
              </div>
            ))}
          </div>

          <div className="insights-discoveries">
            <div className="insight-group">
              <h3>Patterns</h3>
              {correlations.length ? (
                correlations.slice(0, 2).map((item) => (
                  <p className="insight-item" key={item.metric}>
                    {item.summary} <span>r={item.coefficient.toFixed(2)}</span>
                  </p>
                ))
              ) : (
                <p className="insight-muted">More paired days are needed to find correlations.</p>
              )}
            </div>

            <div className="insight-group">
              <h3>Changes</h3>
              {anomalies.length ? (
                anomalies.slice(0, 2).map((item) => (
                  <p className="insight-item" key={`${item.metric}-${item.date}`}>
                    <span className={`insight-anomaly ${item.direction}`}>
                      {item.direction}
                    </span>{" "}
                    {item.metric === "screenTime" ? "Screen time" : "Steps"} is{" "}
                    {Math.abs(item.deviationPercent)}% {item.direction === "spike" ? "above" : "below"} its 14-day baseline.
                  </p>
                ))
              ) : (
                <p className="insight-muted">No unusual changes against your 14-day baseline.</p>
              )}
            </div>

            <div className="insight-group">
              <h3>Habit risk</h3>
              {atRiskHabits.length ? (
                atRiskHabits.map((habit) => (
                  <p className="insight-item insight-risk-row" key={habit.habitId}>
                    <span>{habit.habitName}</span>
                    <span className={`risk-badge ${habit.riskScore >= 70 ? "high" : "medium"}`}>
                      {habit.riskScore} risk
                    </span>
                  </p>
                ))
              ) : (
                <p className="insight-muted">No habits are currently flagged as at risk.</p>
              )}
            </div>
          </div>

          {!hasDiscoveries && (
            <p className="insights-empty">Keep logging to reveal patterns and habit risks.</p>
          )}
        </>
      )}
    </section>
  );
}
