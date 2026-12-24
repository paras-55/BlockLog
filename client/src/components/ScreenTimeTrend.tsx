import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../api/client";
import { useToast } from "./Toast";

export interface ScreenTimeEntry {
  date: string;
  minutes: number;
}

type RangeKey = "30" | "90" | "all";

const STORAGE_LIMIT_KEY = "blocklog_screen_time_limit";
const DEFAULT_LIMIT_MINUTES = 180;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function shortDate(dateKey: string): string {
  return dateKey.slice(5);
}

function formatDuration(minutes: number): string {
  if (!Number.isFinite(minutes)) return "—";
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return `${rem}m`;
  if (rem === 0) return `${h}h`;
  return `${h}h ${rem}m`;
}

function loadSavedLimit(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_LIMIT_KEY);
    if (raw === null) return DEFAULT_LIMIT_MINUTES;
    const parsed = parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1440) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_LIMIT_MINUTES;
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

function computeScale(maxVal: number, maxTicks = 4) {
  const hi = Math.max(60, maxVal) * 1.12;
  const range = niceNum(hi, false);
  const step = niceNum(range / (maxTicks - 1), true);
  const niceMax = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= niceMax + step * 0.001; v += step) {
    ticks.push(Math.round(v));
  }
  return { min: 0, max: niceMax, ticks };
}

function buildDemoEntries(todayKey: string): ScreenTimeEntry[] {
  const base = new Date(`${todayKey}T00:00:00`);
  const samples = [145, 210, 165, 240, 130, 175, 195];
  return samples.map((minutes, idx) => {
    const d = new Date(base);
    d.setDate(d.getDate() - (samples.length - 1 - idx));
    return { date: toDateKey(d), minutes };
  });
}

function ScreenTimeSvgChart({
  data,
  limit,
  selectedDate,
  onSelect,
}: {
  data: ScreenTimeEntry[];
  limit: number;
  selectedDate: string | null;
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

  if (!data.length || data.some((entry) => !Number.isFinite(entry.minutes))) {
    return (
      <div className="chart-canvas" ref={boxRef}>
        <div className="chart-empty">No entries in this range</div>
      </div>
    );
  }

  const { w: width, h: height } = size;
  const padL = 42;
  const padR = 14;
  const padT = 18;
  const padB = 24;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const vals = data.map((p) => p.minutes).filter(Number.isFinite);
  vals.push(limit);
  const scale = computeScale(Math.max(...vals), 4);

  const yPos = (v: number) =>
    padT + plotH - ((v - scale.min) / (scale.max - scale.min || 1)) * plotH;
  const xPos = (i: number) =>
    data.length === 1 ? padL + plotW / 2 : padL + (i / (data.length - 1)) * plotW;

  const baseY = padT + plotH;
  const ptsStr = data.map((p, i) => `${xPos(i)},${yPos(p.minutes)}`).join(" ");

  const labelIndices =
    data.length <= 4
      ? data.map((_, i) => i)
      : [
          0,
          Math.round((data.length - 1) / 3),
          Math.round(((data.length - 1) * 2) / 3),
          data.length - 1,
        ];

  return (
    <div className="chart-canvas" ref={boxRef}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
        role="img"
        aria-label="screen time trend chart"
      >
        <defs>
          <linearGradient id="grad_screentime" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.18" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {scale.ticks.map((t) => {
          const y = yPos(t);
          return (
            <g key={t}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="var(--border)"
                strokeDasharray="2 3"
              />
              <text
                x={padL - 6}
                y={y + 3.5}
                textAnchor="end"
                fill="var(--text-muted)"
                fontSize="10"
              >
                {t === 0 ? "0" : formatDuration(t)}
              </text>
            </g>
          );
        })}

        <g>
          <line
            x1={padL}
            y1={yPos(limit)}
            x2={width - padR}
            y2={yPos(limit)}
            stroke="var(--warn)"
            strokeWidth="1.3"
            strokeDasharray="4 3"
          />
          <text
            x={width - padR}
            y={Math.max(11, yPos(limit) - 5)}
            textAnchor="end"
            fill="var(--warn)"
            fontSize="9.5"
            fontWeight="600"
          >
            {`Limit: ${formatDuration(limit)}`}
          </text>
        </g>

        {data.length >= 2 && (
          <>
            <polygon
              points={`${xPos(0)},${baseY} ${ptsStr} ${xPos(data.length - 1)},${baseY}`}
              fill="url(#grad_screentime)"
            />
            <polyline
              points={ptsStr}
              fill="none"
              stroke="var(--text-muted)"
              strokeOpacity="0.7"
              strokeWidth="1.8"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </>
        )}

        {labelIndices.map((idx) => {
          const pt = data[idx];
          if (!pt) return null;
          return (
            <text
              key={idx}
              x={xPos(idx)}
              y={height - 8}
              textAnchor="middle"
              fill="var(--text-muted)"
              fontSize="10"
            >
              {shortDate(pt.date)}
            </text>
          );
        })}

        {data.map((p, i) => {
          const cx = xPos(i);
          const cy = yPos(p.minutes);
          const isOver = p.minutes > limit;
          const dotColor = isOver ? "var(--danger)" : "var(--accent)";
          const isSelected = selectedDate === p.date;
          const tipText = `${shortDate(p.date)}: ${formatDuration(p.minutes)} (${p.minutes} min)`;

          return (
            <g key={p.date}>
              <circle
                cx={cx}
                cy={cy}
                r={isSelected ? 5.2 : 3.8}
                fill={dotColor}
                stroke={isSelected ? "var(--text)" : dotColor}
                strokeWidth={isSelected ? 2 : 0}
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

export default function ScreenTimeTrend({ demoMode }: { demoMode: boolean }) {
  const qc = useQueryClient();
  const { showError } = useToast();
  const todayKey = useMemo(() => toDateKey(new Date()), []);

  const [range, setRange] = useState<RangeKey>("30");
  const [limitMinutes, setLimitMinutes] = useState<number>(() => loadSavedLimit());
  const [limitInput, setLimitInput] = useState<string>(() => String(loadSavedLimit()));
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const [logDate, setLogDate] = useState(todayKey);
  const [logMinutes, setLogMinutes] = useState("");

  const [demoEntries, setDemoEntries] = useState<ScreenTimeEntry[]>(() =>
    buildDemoEntries(todayKey)
  );

  useEffect(() => {
    setLimitInput(String(limitMinutes));
    try {
      window.localStorage.setItem(STORAGE_LIMIT_KEY, String(limitMinutes));
    } catch {
      // ignore storage errors
    }
  }, [limitMinutes]);

  const { data } = useQuery<ScreenTimeEntry[]>({
    queryKey: ["screentime"],
    queryFn: () => apiFetch<ScreenTimeEntry[]>("/api/metrics/screentime"),
    enabled: !demoMode,
  });

  const allEntries = useMemo(() => {
    const source = demoMode ? demoEntries : data ?? [];
    return source
      .filter(
        (entry) =>
          /^\d{4}-\d{2}-\d{2}$/.test(entry.date) &&
          Number.isInteger(entry.minutes) &&
          entry.minutes >= 0 &&
          entry.minutes <= 1440
      )
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [demoMode, demoEntries, data]);

  const series = useMemo(() => {
    if (range === "all") return allEntries;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - Number(range) + 1);
    const key = toDateKey(cutoff);
    return allEntries.filter((p) => p.date >= key);
  }, [allEntries, range]);

  const latest = allEntries[allEntries.length - 1] ?? null;
  const avgMinutes = series.length
    ? Math.round(series.reduce((sum, p) => sum + p.minutes, 0) / series.length)
    : null;
  const underCount = series.filter((p) => p.minutes <= limitMinutes).length;
  const selected = allEntries.find((p) => p.date === selectedDate) ?? latest;

  const upsertScreenTime = useMutation({
    mutationFn: (payload: ScreenTimeEntry) =>
      apiFetch<ScreenTimeEntry>("/api/metrics/screentime", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onMutate: async (payload) => {
      await qc.cancelQueries({ queryKey: ["screentime"] });
      const previous = qc.getQueryData<ScreenTimeEntry[]>(["screentime"]);
      qc.setQueryData<ScreenTimeEntry[]>(["screentime"], (prev) => {
        const list = prev ?? [];
        return [...list.filter((x) => x.date !== payload.date), payload].sort((a, b) =>
          a.date.localeCompare(b.date)
        );
      });
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) qc.setQueryData(["screentime"], context.previous);
      showError("Couldn't log screen time — reverted");
    },
  });

  function handleLogSubmit(e: FormEvent) {
    e.preventDefault();
    const minutes = parseInt(logMinutes, 10);
    if (!logDate || Number.isNaN(minutes) || minutes < 0 || minutes > 1440) return;
    const entry: ScreenTimeEntry = { date: logDate, minutes };
    if (demoMode) {
      setDemoEntries((prev) =>
        [...prev.filter((x) => x.date !== logDate), entry].sort((a, b) =>
          a.date.localeCompare(b.date)
        )
      );
    } else {
      upsertScreenTime.mutate(entry);
    }
    setSelectedDate(logDate);
    setLogMinutes("");
  }

  function handleLimitSubmit(e: FormEvent) {
    e.preventDefault();
    const next = parseInt(limitInput, 10);
    if (Number.isNaN(next) || next < 0 || next > 1440) return;
    setLimitMinutes(next);
  }

  return (
    <article className="card">
      <div className="chart-header">
        <div>
          <h2 className="chart-title">Screen Time Trend</h2>
          <div className="chart-metrics tabular">
            <span>
              Latest: <strong>{latest ? formatDuration(latest.minutes) : "—"}</strong>
            </span>
            <span>
              Avg: <strong>{avgMinutes !== null ? formatDuration(avgMinutes) : "—"}</strong>
            </span>
            <span>
              Limit: <strong className="is-goal">{formatDuration(limitMinutes)}</strong>
            </span>
          </div>
        </div>
        <div className="range-tabs" role="tablist" aria-label="Screen time range">
          {(["30", "90", "all"] as const).map((r) => (
            <button
              key={r}
              type="button"
              className={`range-tab${range === r ? " is-active" : ""}`}
              onClick={() => setRange(r)}
            >
              {r === "all" ? "ALL" : `${r}D`}
            </button>
          ))}
        </div>
      </div>

      <div className="chart-subbar">
        <span className="tabular">
          {series.length
            ? `${underCount}/${series.length} ${series.length === 1 ? "day" : "days"} within limit`
            : "No entries in range"}
        </span>
      </div>

      <ScreenTimeSvgChart
        data={series}
        limit={limitMinutes}
        selectedDate={selected?.date ?? null}
        onSelect={(d) => setSelectedDate(d)}
      />

      <div className="chart-selected-row">
        <span>
          {selected ? (
            <>
              Selected:{" "}
              <strong
                style={{
                  color:
                    selected.minutes > limitMinutes ? "var(--danger)" : "var(--accent)",
                }}
              >
                {`${selected.date} — ${formatDuration(selected.minutes)} (${selected.minutes} min)`}
              </strong>
            </>
          ) : (
            "No screen time logged"
          )}
        </span>
        {selected && (
          <span
            className="tabular"
            style={{
              color: selected.minutes > limitMinutes ? "var(--danger)" : "var(--accent)",
              fontWeight: 600,
            }}
          >
            {selected.minutes > limitMinutes
              ? `+${selected.minutes - limitMinutes}m over`
              : `${limitMinutes - selected.minutes}m left`}
          </span>
        )}
      </div>

      <div className="chart-forms">
        <form className="chart-form-row" onSubmit={handleLogSubmit}>
          <input
            className="input input-date"
            type="date"
            value={logDate}
            onChange={(e) => setLogDate(e.target.value)}
            required
          />
          <input
            className="input"
            type="number"
            step="1"
            min="0"
            max="1440"
            placeholder="Minutes"
            value={logMinutes}
            onChange={(e) => setLogMinutes(e.target.value)}
            required
          />
          <button className="btn btn-primary" type="submit">
            Log
          </button>
        </form>
        <form className="chart-form-row" onSubmit={handleLimitSubmit}>
          <input
            className="input"
            type="number"
            step="1"
            min="0"
            max="1440"
            placeholder="Daily limit (min)"
            value={limitInput}
            onChange={(e) => setLimitInput(e.target.value)}
            required
          />
          <button className="btn" type="submit">
            Set Limit
          </button>
          <button
            className="btn btn-icon"
            type="button"
            title="Reset limit to 180 min"
            onClick={() => setLimitMinutes(DEFAULT_LIMIT_MINUTES)}
          >
            &times;
          </button>
        </form>
      </div>
    </article>
  );
}
