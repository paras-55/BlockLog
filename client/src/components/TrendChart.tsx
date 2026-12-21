import { FormEvent, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../api/client";

interface WeightEntry {
  date: string;
  weightKg: number;
}

interface StepEntry {
  date: string;
  steps: number;
}

interface MetricsResponse {
  weights: WeightEntry[];
  steps: StepEntry[];
  weightGoalKg: number | null;
  stepsGoal: number | null;
}

function getDateRange(days: number): { from: string; to: string } {
  const to = new Date();
  const from = new Date();
  from.setDate(to.getDate() - (days - 1));
  return {
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
  };
}

function Sparkline({
  values,
  goal,
  color,
}: {
  values: { date: string; value: number }[];
  goal: number | null;
  color: string;
}) {
  if (values.length === 0) {
    return <p style={{ opacity: 0.55, fontSize: "0.85rem" }}>No data in this range.</p>;
  }

  const w = 360;
  const h = 110;
  const pad = 12;
  const all = goal != null ? [...values.map((v) => v.value), goal] : values.map((v) => v.value);
  const min = Math.min(...all);
  const max = Math.max(...all);
  const span = max - min || 1;

  const toX = (i: number) =>
    values.length === 1 ? w / 2 : pad + (i / (values.length - 1)) * (w - pad * 2);
  const toY = (val: number) => h - pad - ((val - min) / span) * (h - pad * 2);

  const path = values
    .map((v, i) => `${i === 0 ? "M" : "L"}${toX(i).toFixed(1)},${toY(v.value).toFixed(1)}`)
    .join(" ");

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: "100%", height: 110, display: "block" }}>
      {goal != null && (
        <line
          x1={pad}
          y1={toY(goal)}
          x2={w - pad}
          y2={toY(goal)}
          stroke="rgba(148,163,184,0.45)"
          strokeDasharray="4 4"
        />
      )}
      <path d={path} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" />
      {values.map((v, i) => (
        <circle key={v.date} cx={toX(i)} cy={toY(v.value)} r={3} fill={color}>
          <title>{`${v.date}: ${v.value}`}</title>
        </circle>
      ))}
    </svg>
  );
}

export default function TrendChart({ demoMode }: { demoMode: boolean }) {
  const qc = useQueryClient();
  const [range, setRange] = useState<7 | 14 | 30>(14);
  const [exclToday, setExclToday] = useState(false);
  const [weightInput, setWeightInput] = useState("");
  const [stepsInput, setStepsInput] = useState("");

  const { from, to } = getDateRange(range);
  const todayStr = new Date().toISOString().slice(0, 10);

  const [demoWeights, setDemoWeights] = useState<WeightEntry[]>([
    { date: from, weightKg: 74.2 },
    { date: todayStr, weightKg: 73.6 },
  ]);
  const [demoSteps, setDemoSteps] = useState<StepEntry[]>([
    { date: from, steps: 8400 },
    { date: todayStr, steps: 10320 },
  ]);

  const { data } = useQuery<MetricsResponse>({
    queryKey: ["metrics", from, to],
    queryFn: () => apiFetch(`/api/metrics?from=${from}&to=${to}`),
    enabled: !demoMode,
  });

  const weights = (demoMode ? demoWeights : data?.weights ?? [])
    .filter((w) => !exclToday || w.date !== todayStr)
    .map((w) => ({ date: w.date, value: Number(w.weightKg) }));

  const steps = (demoMode ? demoSteps : data?.steps ?? [])
    .filter((s) => !exclToday || s.date !== todayStr)
    .map((s) => ({ date: s.date, value: Number(s.steps) }));

  const logWeight = useMutation({
    mutationFn: (weightKg: number) =>
      apiFetch(`/api/metrics/weights/${todayStr}`, {
        method: "PUT",
        body: JSON.stringify({ weightKg }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["metrics"] }),
  });

  const logSteps = useMutation({
    mutationFn: (count: number) =>
      apiFetch(`/api/metrics/steps/${todayStr}`, {
        method: "PUT",
        body: JSON.stringify({ steps: count }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["metrics"] }),
  });

  function handleWeightSubmit(e: FormEvent) {
    e.preventDefault();
    const val = parseFloat(weightInput);
    if (Number.isNaN(val) || val < 20 || val > 300) return;
    if (demoMode) {
      setDemoWeights((p) => [...p.filter((x) => x.date !== todayStr), { date: todayStr, weightKg: val }]);
    } else {
      logWeight.mutate(val);
    }
    setWeightInput("");
  }

  function handleStepsSubmit(e: FormEvent) {
    e.preventDefault();
    const val = parseInt(stepsInput, 10);
    if (Number.isNaN(val) || val < 0 || val > 200000) return;
    if (demoMode) {
      setDemoSteps((p) => [...p.filter((x) => x.date !== todayStr), { date: todayStr, steps: val }]);
    } else {
      logSteps.mutate(val);
    }
    setStepsInput("");
  }

  return (
    <section className="card" style={{ padding: "1.25rem", borderRadius: 12, marginTop: "1.25rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem", marginBottom: "1rem" }}>
        <h2 style={{ fontSize: "1rem", margin: 0 }}>Trends</h2>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          {([7, 14, 30] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setRange(d)}
              style={{ opacity: range === d ? 1 : 0.55 }}
            >
              {d}D
            </button>
          ))}
          <label style={{ fontSize: "0.8rem", display: "flex", alignItems: "center", gap: "0.3rem", opacity: 0.8 }}>
            <input type="checkbox" checked={exclToday} onChange={(e) => setExclToday(e.target.checked)} />
            Excl. today
          </label>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "1.25rem" }}>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.4rem" }}>
            <strong style={{ fontSize: "0.85rem" }}>Weight (kg)</strong>
            <form onSubmit={handleWeightSubmit} style={{ display: "flex", gap: "0.35rem" }}>
              <input
                type="number"
                step="0.1"
                placeholder="Today"
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                style={{ width: 72, padding: "0.2rem 0.4rem", borderRadius: 6 }}
              />
              <button type="submit">Log</button>
            </form>
          </div>
          <Sparkline values={weights} goal={demoMode ? 72 : data?.weightGoalKg ?? null} color="#60a5fa" />
        </div>

        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.4rem" }}>
            <strong style={{ fontSize: "0.85rem" }}>Steps</strong>
            <form onSubmit={handleStepsSubmit} style={{ display: "flex", gap: "0.35rem" }}>
              <input
                type="number"
                placeholder="Today"
                value={stepsInput}
                onChange={(e) => setStepsInput(e.target.value)}
                style={{ width: 78, padding: "0.2rem 0.4rem", borderRadius: 6 }}
              />
              <button type="submit">Log</button>
            </form>
          </div>
          <Sparkline values={steps} goal={demoMode ? 10000 : data?.stepsGoal ?? null} color="#22c55e" />
        </div>
      </div>
    </section>
  );
}