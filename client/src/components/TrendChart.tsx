import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../api/client";
import { useToast } from "./Toast";
import { restoreAtIndex } from "../lib/undoState";

interface Point {
  date: string;
  value: number;
}

interface MetricsResponse {
  weights: { date: string; weightKg: number }[];
  steps: { date: string; steps: number }[];
  weightGoalKg: number | null;
  stepsGoal: number | null;
}

type RangeKey = "30" | "90" | "all";
const WEIGHT_UNDO_MS = 4500;

interface PendingWeightDelete {
  entry: { date: string; weightKg: number };
  index: number;
  timerId: number;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseDateKey(dateKey: string): number {
  const parts = dateKey.split("-").map(Number);
  return Date.UTC(parts[0] ?? 1970, (parts[1] ?? 1) - 1, parts[2] ?? 1);
}

function shortDate(dateKey: string): string {
  return dateKey.slice(5);
}

function computeRollingAverage(allSorted: Point[], windowDays = 7): Point[] {
  const windowMs = (windowDays - 1) * 86_400_000;
  return allSorted.map((pt, i) => {
    const ptMs = parseDateKey(pt.date);
    let sum = 0;
    let count = 0;
    for (let j = i; j >= 0; j--) {
      const cand = allSorted[j];
      if (!cand) break;
      if (ptMs - parseDateKey(cand.date) > windowMs) break;
      sum += cand.value;
      count += 1;
    }
    return { date: pt.date, value: Number((sum / (count || 1)).toFixed(2)) };
  });
}

function niceNum(range: number, round: boolean): number {
  const exp = Math.floor(Math.log10(range || 1));
  const frac = range / Math.pow(10, exp);
  let nf: number;
  if (round) {
    if (frac < 1.5) nf = 1;
    else if (frac < 3) nf = 2;
    else if (frac < 7) nf = 5;
    else nf = 10;
  } else {
    if (frac <= 1) nf = 1;
    else if (frac <= 2) nf = 2;
    else if (frac <= 5) nf = 5;
    else nf = 10;
  }
  return nf * Math.pow(10, exp);
}

function computeScale(minVal: number, maxVal: number, forceZero: boolean, maxTicks = 4) {
  let lo = forceZero ? 0 : minVal;
  let hi = maxVal;
  if (lo === hi) {
    lo = forceZero ? 0 : lo - 1;
    hi = hi + 1;
  }
  const pad = (hi - lo) * 0.12;
  if (!forceZero) lo -= pad;
  hi += pad;
  const range = niceNum(hi - lo, false);
  const step = niceNum(range / (maxTicks - 1), true);
  const niceMin = forceZero ? 0 : Math.floor(lo / step) * step;
  const niceMax = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let v = niceMin; v <= niceMax + step * 0.001; v += step) {
    ticks.push(Number(v.toFixed(4)));
  }
  return { min: niceMin, max: niceMax, ticks };
}

function SvgChart({
  kind,
  data,
  overlay,
  goal,
  forceZero,
  dashToday,
  todayKey,
  selectedDate,
  tickFmt,
  valueFmt,
  goalLabel,
  onSelect,
}: {
  kind: "weight" | "steps";
  data: Point[];
  overlay?: Point[];
  goal: number | null;
  forceZero: boolean;
  dashToday: boolean;
  todayKey: string;
  selectedDate: string | null;
  tickFmt: (v: number) => string;
  valueFmt: (v: number) => string;
  goalLabel: string;
  onSelect: (date: string) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 320, h: 170 });
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);

  useEffect(() => {
    const el = boxRef.current;
    if (!el || !window.ResizeObserver) return;
    const ro = new ResizeObserver(() => {
      setSize({
        w: Math.max(200, Math.round(el.clientWidth || 300)),
        h: Math.max(120, Math.round(el.clientHeight || 168)),
      });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (
    !data.length ||
    data.some((point) => !Number.isFinite(point.value)) ||
    overlay?.some((point) => !Number.isFinite(point.value))
  ) {
    return (
      <div className="chart-canvas" ref={boxRef}>
        <div className="chart-empty">No entries in this range</div>
      </div>
    );
  }

  const { w: width, h: height } = size;
  const padL = 38;
  const padR = 14;
  const padT = 18;
  const padB = 24;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const vals = data.map((p) => p.value).filter(Number.isFinite);
  if (overlay) {
    for (const p of overlay) {
      if (Number.isFinite(p.value)) vals.push(p.value);
    }
  }
  const safeGoal = goal !== null && Number.isFinite(goal) ? goal : null;
  if (safeGoal !== null) vals.push(safeGoal);
  const scale = computeScale(Math.min(...vals), Math.max(...vals), forceZero, 4);

  const yPos = (v: number) => padT + plotH - ((v - scale.min) / (scale.max - scale.min || 1)) * plotH;
  const xPos = (i: number) => (data.length === 1 ? padL + plotW / 2 : padL + (i / (data.length - 1)) * plotW);

  const lastIdx = data.length - 1;
  const lastPt = data[lastIdx];
  const prevPt = data[lastIdx - 1];
  const splitToday = Boolean(dashToday && lastPt && lastPt.date === todayKey && data.length >= 2);
  const solidCount = splitToday ? data.length - 1 : data.length;
  const solidSlice = data.slice(0, solidCount);
  const gradId = `grad_${kind}`;
  const baseY = padT + plotH;

  const labelIndices =
    data.length <= 4
      ? data.map((_, i) => i)
      : [0, Math.round((data.length - 1) / 3), Math.round(((data.length - 1) * 2) / 3), data.length - 1];

  const solidPtsStr = solidSlice.map((p, i) => `${xPos(i)},${yPos(p.value)}`).join(" ");
  const overlayMap = overlay ? new Map(overlay.map((p) => [p.date, p.value])) : null;
  const overlayPtsStr =
    overlay && overlayMap
      ? data
          .map((p, i) => {
            const v = overlayMap.get(p.date);
            return v !== undefined ? `${xPos(i)},${yPos(v)}` : null;
          })
          .filter((s): s is string => s !== null)
          .join(" ")
      : "";

  return (
    <div className="chart-canvas" ref={boxRef}>
      <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label={`${kind} trend chart`}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {scale.ticks.map((t) => {
          const y = yPos(t);
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="var(--border)" strokeDasharray="2 3" />
              <text x={padL - 6} y={y + 3.5} textAnchor="end" fill="var(--text-muted)" fontSize="10">
                {tickFmt(t)}
              </text>
            </g>
          );
        })}

        {safeGoal !== null && (
          <g>
            <line x1={padL} y1={yPos(safeGoal)} x2={width - padR} y2={yPos(safeGoal)} stroke="var(--warn)" strokeWidth="1.3" strokeDasharray="4 3" />
            <text x={width - padR} y={Math.max(11, yPos(safeGoal) - 5)} textAnchor="end" fill="var(--warn)" fontSize="9.5" fontWeight="600">
              {goalLabel}
            </text>
          </g>
        )}

        {solidCount >= 2 && (
          <>
            <polygon points={`${xPos(0)},${baseY} ${solidPtsStr} ${xPos(solidCount - 1)},${baseY}`} fill={`url(#${gradId})`} />
            <polyline points={solidPtsStr} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          </>
        )}

        {overlay && data.length >= 2 && overlayPtsStr && (
          <polyline
            points={overlayPtsStr}
            fill="none"
            stroke="var(--text-muted)"
            strokeOpacity="0.85"
            strokeWidth="1.6"
            strokeDasharray="5 3"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}

        {splitToday && prevPt && lastPt && (
          <line
            x1={xPos(lastIdx - 1)}
            y1={yPos(prevPt.value)}
            x2={xPos(lastIdx)}
            y2={yPos(lastPt.value)}
            stroke="var(--accent)"
            strokeWidth="1.8"
            strokeDasharray="4 4"
          />
        )}

        {labelIndices.map((idx) => {
          const pt = data[idx];
          if (!pt) return null;
          return (
            <text key={idx} x={xPos(idx)} y={height - 8} textAnchor="middle" fill="var(--text-muted)" fontSize="10">
              {shortDate(pt.date)}
            </text>
          );
        })}

        {data.map((p, i) => {
          const cx = xPos(i);
          const cy = yPos(p.value);
          const isHollow = dashToday && p.date === todayKey;
          const isSelected = selectedDate === p.date;
          const avgVal = overlayMap?.get(p.date);
          const tipText =
            avgVal !== undefined
              ? `${shortDate(p.date)}: ${valueFmt(p.value)} (7d avg ${valueFmt(avgVal)})`
              : `${shortDate(p.date)}: ${valueFmt(p.value)}`;

          return (
            <g key={p.date}>
              <circle
                cx={cx}
                cy={cy}
                r={isSelected ? 5 : 3.6}
                fill={isHollow ? "var(--surface)" : "var(--accent)"}
                stroke={isSelected ? "var(--text)" : "var(--accent)"}
                strokeWidth={isHollow || isSelected ? 2 : 0}
              />
              <circle
                cx={cx}
                cy={cy}
                r={12}
                fill="transparent"
                style={{ cursor: "pointer" }}
                onPointerEnter={() => setTip({ x: cx, y: cy, text: tipText })}
                onPointerLeave={() => setTip(null)}
                onClick={() => onSelect(p.date)}
              />
            </g>
          );
        })}
      </svg>

      <div
        className={`chart-tooltip${tip ? " is-visible" : ""}`}
        style={tip ? { left: tip.x, top: tip.y } : undefined}
      >
        {tip?.text}
      </div>
    </div>
  );
}

export default function TrendChart({ demoMode }: { demoMode: boolean }) {
  const qc = useQueryClient();
  const { showError, showToast } = useToast();
  const pendingWeightDeletes = useRef<Record<string, PendingWeightDelete>>({});
  const todayKey = useMemo(() => toDateKey(new Date()), []);
  const [weightRange, setWeightRange] = useState<RangeKey>("30");
  const [stepsRange, setStepsRange] = useState<RangeKey>("30");
  const [excludeTodaySteps, setExcludeTodaySteps] = useState(true);
  const [showMovingAvg, setShowMovingAvg] = useState(true);

  const [selectedWeightDate, setSelectedWeightDate] = useState<string | null>(null);
  const [selectedStepsDate, setSelectedStepsDate] = useState<string | null>(null);

  const [wDate, setWDate] = useState(todayKey);
  const [wVal, setWVal] = useState("");
  const [wGoalVal, setWGoalVal] = useState("");

  const [sDate, setSDate] = useState(todayKey);
  const [sVal, setSVal] = useState("");
  const [sGoalVal, setSGoalVal] = useState("");

  const [demoData, setDemoData] = useState<MetricsResponse>({
    weights: [
      { date: "2026-12-16", weightKg: 66.7 },
      { date: "2026-12-18", weightKg: 67.0 },
      { date: "2026-12-20", weightKg: 66.9 },
      { date: "2026-12-22", weightKg: 67.2 },
    ],
    steps: [
      { date: "2026-12-16", steps: 15700 },
      { date: "2026-12-17", steps: 15400 },
      { date: "2026-12-18", steps: 16900 },
      { date: "2026-12-19", steps: 2592 },
      { date: "2026-12-20", steps: 2032 },
    ],
    weightGoalKg: 72,
    stepsGoal: 15000,
  });

  const { data } = useQuery<MetricsResponse>({
    queryKey: ["metrics"],
    queryFn: () => apiFetch<MetricsResponse>(`/api/metrics?from=2020-01-01&to=${todayKey}`),
    enabled: !demoMode,
  });

  const metrics = demoMode ? demoData : data;
  const weightGoalValue = metrics?.weightGoalKg ?? null;
  const stepsGoalValue = metrics?.stepsGoal ?? null;
  const weightGoal =
    weightGoalValue !== null && Number.isFinite(weightGoalValue) ? weightGoalValue : null;
  const stepsGoal =
    stepsGoalValue !== null && Number.isFinite(stepsGoalValue) ? stepsGoalValue : null;

  useEffect(() => {
    setWGoalVal(weightGoal !== null ? String(weightGoal) : "");
  }, [weightGoal]);

  useEffect(() => {
    setSGoalVal(stepsGoal !== null ? String(stepsGoal) : "");
  }, [stepsGoal]);

  const filterPoints = (pts: Point[], range: RangeKey): Point[] => {
    const sorted = [...pts].sort((a, b) => a.date.localeCompare(b.date));
    if (range === "all") return sorted;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - Number(range) + 1);
    const key = toDateKey(cutoff);
    return sorted.filter((p) => p.date >= key);
  };

  const allWeights: Point[] = useMemo(
    () =>
      (metrics?.weights ?? [])
        .map((w) => ({ date: w.date, value: Number(w.weightKg) }))
        .filter((point) => Number.isFinite(point.value) && point.value > 0)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [metrics?.weights]
  );

  const allSteps: Point[] = useMemo(
    () =>
      (metrics?.steps ?? [])
        .map((s) => ({ date: s.date, value: Number(s.steps) }))
        .filter((point) => Number.isFinite(point.value) && point.value >= 0)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [metrics?.steps]
  );

  const weightAvgAll = useMemo(() => computeRollingAverage(allWeights, 7), [allWeights]);

  const wSeries = filterPoints(allWeights, weightRange);
  const wAvgSeries = useMemo(() => {
    const map = new Map(weightAvgAll.map((p) => [p.date, p.value]));
    return wSeries.map((p) => ({ date: p.date, value: map.get(p.date) ?? p.value }));
  }, [wSeries, weightAvgAll]);
  const sSeries = filterPoints(allSteps, stepsRange);

  const wLatest = allWeights[allWeights.length - 1] ?? null;
  const wAvgLatest = weightAvgAll[weightAvgAll.length - 1] ?? null;
  const sLatest = allSteps[allSteps.length - 1] ?? null;
  const wChange =
    wSeries.length >= 2 && wSeries[wSeries.length - 1] && wSeries[0]
      ? wSeries[wSeries.length - 1]!.value - wSeries[0]!.value
      : 0;

  const avgPool = excludeTodaySteps ? sSeries.filter((p) => p.date !== todayKey) : sSeries;
  const sAvg = avgPool.length ? Math.round(avgPool.reduce((sum, p) => sum + p.value, 0) / avgPool.length) : null;

  const activeWeightSel = allWeights.find((p) => p.date === selectedWeightDate) ?? wLatest;
  const activeStepsSel = allSteps.find((p) => p.date === selectedStepsDate) ?? sLatest;

  const putWeight = useMutation({
    mutationFn: ({ date, weightKg }: { date: string; weightKg: number }) =>
      apiFetch<unknown>(`/api/metrics/weights/${date}`, { method: "PUT", body: JSON.stringify({ weightKg }) }),
    onMutate: async ({ date, weightKg }) => {
      await qc.cancelQueries({ queryKey: ["metrics"] });
      const previous = qc.getQueryData<MetricsResponse>(["metrics"]);
      qc.setQueryData<MetricsResponse>(["metrics"], (prev) => {
        if (!prev) return prev;
        const nextWeights = [...prev.weights.filter((x) => x.date !== date), { date, weightKg }].sort((a, b) =>
          a.date.localeCompare(b.date)
        );
        return { ...prev, weights: nextWeights };
      });
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) qc.setQueryData(["metrics"], context.previous);
      showError("Couldn't log weight — reverted");
    },
  });

  const delWeight = useMutation({
    mutationFn: ({ date }: PendingWeightDelete["entry"] & { index: number }) =>
      apiFetch<void>(`/api/metrics/weights/${date}`, { method: "DELETE" }),
    onError: (_err, { date, index, weightKg }) => {
      qc.setQueryData<MetricsResponse>(["metrics"], (prev) =>
        prev
          ? {
              ...prev,
              weights: restoreAtIndex(prev.weights, { date, weightKg }, index, (item) => item.date),
            }
          : prev
      );
      showError("Couldn't delete weight entry — reverted");
    },
  });

  useEffect(() => {
    const commitPendingDeletes = () => {
      Object.values(pendingWeightDeletes.current).forEach(({ entry, index, timerId }) => {
        window.clearTimeout(timerId);
        if (!demoMode) {
          delWeight.mutate({ ...entry, index });
        }
      });
      pendingWeightDeletes.current = {};
    };
    window.addEventListener("pagehide", commitPendingDeletes);
    return () => {
      window.removeEventListener("pagehide", commitPendingDeletes);
      commitPendingDeletes();
    };
  }, [demoMode]);

  function deleteWeightWithUndo(date: string) {
    const current = demoMode ? demoData.weights : qc.getQueryData<MetricsResponse>(["metrics"])?.weights ?? [];
    const index = current.findIndex((entry) => entry.date === date);
    const weight = current[index];
    if (!weight) return;

    const entry = { date, weightKg: Number(weight.weightKg) };
    if (demoMode) {
      setDemoData((prev) => ({
        ...prev,
        weights: prev.weights.filter((item) => item.date !== date),
      }));
    } else {
      qc.setQueryData<MetricsResponse>(["metrics"], (prev) =>
        prev ? { ...prev, weights: prev.weights.filter((item) => item.date !== date) } : prev
      );
    }

    const existing = pendingWeightDeletes.current[date];
    if (existing) window.clearTimeout(existing.timerId);
    const timerId = window.setTimeout(() => {
      const pending = pendingWeightDeletes.current[date];
      delete pendingWeightDeletes.current[date];
      if (!demoMode && pending) {
        delWeight.mutate({ ...pending.entry, index: pending.index });
      }
    }, WEIGHT_UNDO_MS);
    pendingWeightDeletes.current[date] = { entry, index, timerId };

    showToast({
      message: "Weight entry deleted",
      kind: "undo",
      durationMs: WEIGHT_UNDO_MS,
      onUndo: () => {
        const pending = pendingWeightDeletes.current[date];
        if (!pending) return;
        window.clearTimeout(pending.timerId);
        delete pendingWeightDeletes.current[date];

        if (demoMode) {
          setDemoData((prev) => ({
            ...prev,
            weights: restoreAtIndex(prev.weights, entry, index, (item) => item.date),
          }));
        } else {
          qc.setQueryData<MetricsResponse>(["metrics"], (prev) =>
            prev
              ? {
                  ...prev,
                  weights: restoreAtIndex(prev.weights, entry, index, (item) => item.date),
                }
              : prev
          );
          putWeight.mutate(entry);
        }
      },
    });
  }

  const putSteps = useMutation({
    mutationFn: ({ date, steps }: { date: string; steps: number }) =>
      apiFetch<unknown>(`/api/metrics/steps/${date}`, { method: "PUT", body: JSON.stringify({ steps }) }),
    onMutate: async ({ date, steps }) => {
      await qc.cancelQueries({ queryKey: ["metrics"] });
      const previous = qc.getQueryData<MetricsResponse>(["metrics"]);
      qc.setQueryData<MetricsResponse>(["metrics"], (prev) => {
        if (!prev) return prev;
        const nextSteps = [...prev.steps.filter((x) => x.date !== date), { date, steps }].sort((a, b) =>
          a.date.localeCompare(b.date)
        );
        return { ...prev, steps: nextSteps };
      });
      return { previous };
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["habits"] });
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) qc.setQueryData(["metrics"], context.previous);
      showError("Couldn't log steps — reverted");
    },
  });

  const patchGoals = useMutation({
    mutationFn: (payload: { weightGoalKg?: number | null; stepsGoal?: number | null }) =>
      apiFetch<unknown>("/api/metrics/goals", { method: "PATCH", body: JSON.stringify(payload) }),
    onMutate: async (payload) => {
      await qc.cancelQueries({ queryKey: ["metrics"] });
      const previous = qc.getQueryData<MetricsResponse>(["metrics"]);
      qc.setQueryData<MetricsResponse>(["metrics"], (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          weightGoalKg: payload.weightGoalKg !== undefined ? payload.weightGoalKg : prev.weightGoalKg,
          stepsGoal: payload.stepsGoal !== undefined ? payload.stepsGoal : prev.stepsGoal,
        };
      });
      return { previous };
    },
    onError: (_err, _payload, context) => {
      if (context?.previous) qc.setQueryData(["metrics"], context.previous);
      showError("Couldn't update goal — reverted");
    },
  });

  function handleWeightLog(e: FormEvent) {
    e.preventDefault();
    const v = parseFloat(wVal);
    if (!wDate || Number.isNaN(v)) return;
    const rounded = Number(v.toFixed(1));
    if (demoMode) {
      setDemoData((p) => ({
        ...p,
        weights: [...p.weights.filter((x) => x.date !== wDate), { date: wDate, weightKg: rounded }],
      }));
    } else {
      putWeight.mutate({ date: wDate, weightKg: rounded });
    }
    setSelectedWeightDate(wDate);
    setWVal("");
  }

  function handleStepsLog(e: FormEvent) {
    e.preventDefault();
    const v = parseInt(sVal, 10);
    if (!sDate || Number.isNaN(v)) return;
    if (demoMode) {
      setDemoData((p) => ({
        ...p,
        steps: [...p.steps.filter((x) => x.date !== sDate), { date: sDate, steps: v }],
      }));
    } else {
      putSteps.mutate({ date: sDate, steps: v });
    }
    setSelectedStepsDate(sDate);
    setSVal("");
  }

  function handleWeightGoal(next: number | null) {
    if (demoMode) setDemoData((p) => ({ ...p, weightGoalKg: next }));
    else patchGoals.mutate({ weightGoalKg: next });
  }

  function handleStepsGoal(next: number | null) {
    if (demoMode) setDemoData((p) => ({ ...p, stepsGoal: next }));
    else patchGoals.mutate({ stepsGoal: next });
  }

  return (
    <>
      {/* Weight Trend */}
      <article className="card weight-trend-card">
        <div className="chart-header">
          <div>
            <h2 className="chart-title">Weight Trend</h2>
            <div className="chart-metrics tabular weight-trend-metrics">
              <span>Latest: <strong>{wLatest ? `${wLatest.value.toFixed(1)} kg` : "—"}</strong></span>
              <span>7D avg: <strong>{wAvgLatest ? `${wAvgLatest.value.toFixed(1)} kg` : "—"}</strong></span>
              <span>Change: <strong>{`${wChange >= 0 ? "+" : ""}${wChange.toFixed(1)} kg`}</strong></span>
              {weightGoal !== null && (
                <span>Target: <strong className="is-goal">{`${weightGoal.toFixed(1)} kg`}</strong></span>
              )}
            </div>
          </div>
          <div className="range-tabs" role="tablist" aria-label="Weight range">
            {(["30", "90", "all"] as const).map((r) => (
              <button
                key={r}
                type="button"
                className={`range-tab${weightRange === r ? " is-active" : ""}`}
                onClick={() => setWeightRange(r)}
              >
                {r === "all" ? "ALL" : `${r}D`}
              </button>
            ))}
          </div>
        </div>

        <div className="chart-subbar">
          <span className="tabular">
            {wLatest && weightGoal !== null
              ? `${weightGoal - wLatest.value >= 0 ? "+" : ""}${(weightGoal - wLatest.value).toFixed(1)} kg to target`
              : ""}
          </span>
          <button
            className={`toggle-chip${showMovingAvg ? " is-active" : ""}`}
            type="button"
            aria-pressed={showMovingAvg}
            onClick={() => setShowMovingAvg((v) => !v)}
          >
            7D avg
          </button>
        </div>

        <SvgChart
          kind="weight"
          data={wSeries}
          overlay={showMovingAvg && wSeries.length >= 2 ? wAvgSeries : undefined}
          goal={weightGoal}
          forceZero={false}
          dashToday={false}
          todayKey={todayKey}
          selectedDate={activeWeightSel?.date ?? null}
          tickFmt={(v) => v.toFixed(0)}
          valueFmt={(v) => `${v.toFixed(1)} kg`}
          goalLabel={weightGoal !== null ? `Target: ${weightGoal.toFixed(1)} kg` : ""}
          onSelect={(d) => setSelectedWeightDate(d)}
        />

        <div className="chart-selected-row">
          <span>
            {activeWeightSel ? (
              <>Selected: <strong>{`${activeWeightSel.date} — ${activeWeightSel.value.toFixed(1)} kg`}</strong></>
            ) : (
              "No weight logged"
            )}
          </span>
          {activeWeightSel && (
            <button
              className="btn-ghost"
              type="button"
              onClick={() => {
                deleteWeightWithUndo(activeWeightSel.date);
                setSelectedWeightDate(null);
              }}
            >
              Delete
            </button>
          )}
        </div>

        <div className="chart-forms">
          <form className="chart-form-row" onSubmit={handleWeightLog}>
            <input className="input input-date" type="date" value={wDate} onChange={(e) => setWDate(e.target.value)} required />
            <input className="input" type="number" step="0.1" min="20" max="300" placeholder="Weight (kg)" value={wVal} onChange={(e) => setWVal(e.target.value)} required />
            <button className="btn btn-primary" type="submit">Log</button>
          </form>
          <form
            className="chart-form-row"
            onSubmit={(e) => {
              e.preventDefault();
              handleWeightGoal(wGoalVal.trim() === "" ? null : Number(parseFloat(wGoalVal).toFixed(1)));
            }}
          >
            <input className="input" type="number" step="0.1" min="20" max="300" placeholder="Target (kg)" value={wGoalVal} onChange={(e) => setWGoalVal(e.target.value)} />
            <button className="btn" type="submit">Set Goal</button>
            <button className="btn btn-icon" type="button" title="Clear target weight" onClick={() => handleWeightGoal(null)}>&times;</button>
          </form>
        </div>
      </article>

      {/* Steps Trend */}
      <article className="card">
        <div className="chart-header">
          <div>
            <h2 className="chart-title">Steps Trend</h2>
            <div className="chart-metrics tabular">
              <span>Latest: <strong>{sLatest ? sLatest.value.toLocaleString() : "—"}</strong></span>
              <span>Avg: <strong>{sAvg !== null ? sAvg.toLocaleString() : "—"}</strong></span>
              {stepsGoal !== null && (
                <span>Goal: <strong className="is-goal">{stepsGoal.toLocaleString()}</strong></span>
              )}
            </div>
          </div>
          <div className="range-tabs" role="tablist" aria-label="Steps range">
            {(["30", "90", "all"] as const).map((r) => (
              <button
                key={r}
                type="button"
                className={`range-tab${stepsRange === r ? " is-active" : ""}`}
                onClick={() => setStepsRange(r)}
              >
                {r === "all" ? "ALL" : `${r}D`}
              </button>
            ))}
          </div>
        </div>

        <div className="chart-subbar">
          <span className="tabular">
            {avgPool.length
              ? excludeTodaySteps
                ? `${avgPool.length} completed ${avgPool.length === 1 ? "day" : "days"}`
                : `${avgPool.length} ${avgPool.length === 1 ? "day" : "days"} incl. today`
              : "No completed days in range"}
          </span>
          <button
            className={`toggle-chip${excludeTodaySteps ? " is-active" : ""}`}
            type="button"
            aria-pressed={excludeTodaySteps}
            onClick={() => setExcludeTodaySteps((v) => !v)}
          >
            Excl. today
          </button>
        </div>

        <SvgChart
          kind="steps"
          data={sSeries}
          goal={stepsGoal}
          forceZero={true}
          dashToday={excludeTodaySteps}
          todayKey={todayKey}
          selectedDate={activeStepsSel?.date ?? null}
          tickFmt={(v) => (v === 0 ? "0" : v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v))}
          valueFmt={(v) => `${Math.round(v).toLocaleString()} steps`}
          goalLabel={stepsGoal !== null ? `Goal: ${stepsGoal.toLocaleString()}` : ""}
          onSelect={(d) => setSelectedStepsDate(d)}
        />

        <div className="chart-selected-row">
          <span>
            {activeStepsSel ? (
              <>Selected: <strong>{`${activeStepsSel.date} — ${activeStepsSel.value.toLocaleString()} steps`}</strong></>
            ) : (
              "No steps logged"
            )}
          </span>
        </div>

        <div className="chart-forms">
          <form className="chart-form-row" onSubmit={handleStepsLog}>
            <input className="input input-date" type="date" value={sDate} onChange={(e) => setSDate(e.target.value)} required />
            <input className="input" type="number" step="1" min="0" max="200000" placeholder="Steps" value={sVal} onChange={(e) => setSVal(e.target.value)} required />
            <button className="btn btn-primary" type="submit">Log</button>
          </form>
          <form
            className="chart-form-row"
            onSubmit={(e) => {
              e.preventDefault();
              handleStepsGoal(sGoalVal.trim() === "" ? null : parseInt(sGoalVal, 10));
            }}
          >
            <input className="input" type="number" step="100" min="500" max="100000" placeholder="Goal (steps)" value={sGoalVal} onChange={(e) => setSGoalVal(e.target.value)} />
            <button className="btn" type="submit">Set Goal</button>
            <button className="btn btn-icon" type="button" title="Clear step goal" onClick={() => handleStepsGoal(null)}>&times;</button>
          </form>
        </div>
      </article>
    </>
  );
}