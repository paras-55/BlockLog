import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../api/client";
import { useToast } from "./Toast";
import TodayStrip from "./TodayStrip";

export interface Habit {
  id: string;
  name: string;
  sortOrder?: number;
  archived?: boolean;
  logs?: string[];
}

interface HabitsResponse {
  habits: Habit[];
  logs?: Record<string, string[]>;
}

type HabitsQueryData = HabitsResponse | Habit[];

export interface HabitStats {
  todayPct: number;
  streak: number;
  monthPct: number;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const DOW_SHORT = ["S", "M", "T", "W", "T", "F", "S"];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function setDateInList(list: string[] | undefined, date: string, completed: boolean): string[] {
  const set = new Set(list ?? []);
  if (completed) set.add(date);
  else set.delete(date);
  return Array.from(set);
}

function updateCachedHabitLog(
  prev: HabitsQueryData | undefined,
  id: string,
  date: string,
  completed: boolean
): HabitsQueryData | undefined {
  if (!prev) return prev;
  if (Array.isArray(prev)) {
    return prev.map((h) => (h.id === id ? { ...h, logs: setDateInList(h.logs, date, completed) } : h));
  }
  if (prev.logs) {
    return {
      ...prev,
      logs: {
        ...prev.logs,
        [id]: setDateInList(prev.logs[id], date, completed),
      },
    };
  }
  return {
    ...prev,
    habits: prev.habits.map((h) =>
      h.id === id ? { ...h, logs: setDateInList(h.logs, date, completed) } : h
    ),
  };
}

function appendCachedHabit(
  prev: HabitsQueryData | undefined,
  habit: Habit
): HabitsQueryData {
  if (!prev) return [habit];
  if (Array.isArray(prev)) return [...prev, habit];
  return {
    ...prev,
    habits: [...prev.habits, habit],
    logs: prev.logs ? { ...prev.logs, [habit.id]: habit.logs ?? [] } : undefined,
  };
}

function replaceCachedHabit(
  prev: HabitsQueryData | undefined,
  tempId: string,
  created: Habit
): HabitsQueryData | undefined {
  if (!prev) return prev;
  if (Array.isArray(prev)) {
    return prev.map((h) => (h.id === tempId ? { ...created, logs: created.logs ?? h.logs ?? [] } : h));
  }
  let nextLogs = prev.logs;
  if (prev.logs) {
    const existingLogs = prev.logs[tempId] ?? created.logs ?? [];
    const copy = { ...prev.logs };
    delete copy[tempId];
    copy[created.id] = existingLogs;
    nextLogs = copy;
  }
  return {
    ...prev,
    habits: prev.habits.map((h) =>
      h.id === tempId ? { ...created, logs: created.logs ?? h.logs ?? [] } : h
    ),
    logs: nextLogs,
  };
}

function removeCachedHabit(
  prev: HabitsQueryData | undefined,
  id: string
): HabitsQueryData | undefined {
  if (!prev) return prev;
  if (Array.isArray(prev)) return prev.filter((h) => h.id !== id);
  let nextLogs = prev.logs;
  if (prev.logs) {
    const copy = { ...prev.logs };
    delete copy[id];
    nextLogs = copy;
  }
  return {
    ...prev,
    habits: prev.habits.filter((h) => h.id !== id),
    logs: nextLogs,
  };
}

export default function HabitMatrix({
  demoMode,
  onStatsChange,
}: {
  demoMode: boolean;
  onStatsChange: (stats: HabitStats) => void;
}) {
  const qc = useQueryClient();
  const { showError } = useToast();
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const now = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toDateKey(now), [now]);

  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [name, setName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");

  const [demoHabits, setDemoHabits] = useState<Habit[]>([
    { id: "h_workout", name: "Workout", logs: ["2026-12-16", "2026-12-17", "2026-12-18", todayKey] },
    { id: "h_steps", name: "15k Steps", logs: ["2026-12-16", "2026-12-17", "2026-12-18"] },
    { id: "h_diet", name: "Diet", logs: ["2026-12-16", "2026-12-17", "2026-12-18", todayKey] },
    { id: "h_reading", name: "Reading", logs: ["2026-12-19", todayKey] },
  ]);

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const from = `${viewYear}-${pad2(viewMonth + 1)}-01`;
  const to = `${viewYear}-${pad2(viewMonth + 1)}-${pad2(daysInMonth)}`;
  const queryKey = ["habits", from, to] as const;

  const { data } = useQuery<HabitsQueryData>({
    queryKey,
    queryFn: () => apiFetch<HabitsQueryData>(`/api/habits?from=${from}&to=${to}`),
    enabled: !demoMode,
  });

  const habits: Habit[] = demoMode
    ? demoHabits
    : Array.isArray(data)
    ? data
    : data?.habits ?? [];

  const logsMap = useMemo<Record<string, string[]>>(() => {
    const map: Record<string, string[]> = {};
    if (!demoMode && data && !Array.isArray(data) && data.logs) {
      return data.logs;
    }
    for (const h of habits) {
      map[h.id] = h.logs ?? [];
    }
    return map;
  }, [demoMode, data, habits]);

  useEffect(() => {
    const total = habits.length;
    const todayDone = habits.filter((h) => (logsMap[h.id] ?? []).includes(todayKey)).length;
    const todayPct = total ? Math.round((todayDone / total) * 100) : 0;

    let streak = 0;
    if (total > 0) {
      const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      if (todayDone < total) cursor.setDate(cursor.getDate() - 1);
      for (let i = 0; i < 400; i++) {
        const key = toDateKey(cursor);
        const doneCount = habits.filter((h) => (logsMap[h.id] ?? []).includes(key)).length;
        if (doneCount === total) {
          streak++;
          cursor.setDate(cursor.getDate() - 1);
        } else {
          break;
        }
      }
    }

    const isCurrentMonth = viewYear === now.getFullYear() && viewMonth === now.getMonth();
    const isFutureMonth =
      viewYear > now.getFullYear() || (viewYear === now.getFullYear() && viewMonth > now.getMonth());
    const elapsedDays = isFutureMonth ? 0 : isCurrentMonth ? now.getDate() : daysInMonth;

    let hits = 0;
    for (let d = 1; d <= elapsedDays; d++) {
      const mk = `${viewYear}-${pad2(viewMonth + 1)}-${pad2(d)}`;
      for (const h of habits) {
        if ((logsMap[h.id] ?? []).includes(mk)) hits++;
      }
    }
    const denom = total * elapsedDays;
    const monthPct = denom > 0 ? Math.round((hits / denom) * 100) : 0;

    onStatsChange({ todayPct, streak, monthPct });
  }, [habits, logsMap, todayKey, now, viewYear, viewMonth, daysInMonth, onStatsChange]);

  const addMutation = useMutation({
    mutationFn: (habitName: string) =>
      apiFetch<Habit | { habit: Habit }>("/api/habits", {
        method: "POST",
        body: JSON.stringify({ name: habitName }),
      }),
    onMutate: async (habitName) => {
      await qc.cancelQueries({ queryKey });
      const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const tempHabit: Habit = { id: tempId, name: habitName, logs: [] };
      qc.setQueryData<HabitsQueryData>(queryKey, (prev) => appendCachedHabit(prev, tempHabit));
      return { tempId };
    },
    onSuccess: (res, _vars, context) => {
      if (!context?.tempId) return;
      const created = "habit" in res ? res.habit : res;
      if (!created?.id || !created?.name) {
        qc.invalidateQueries({ queryKey: ["habits"] });
        return;
      }
      qc.setQueryData<HabitsQueryData>(queryKey, (prev) =>
        replaceCachedHabit(prev, context.tempId, created)
      );
    },
    onError: (_err, _vars, context) => {
      if (context?.tempId) {
        qc.setQueryData<HabitsQueryData>(queryKey, (prev) =>
          removeCachedHabit(prev, context.tempId)
        );
      }
      showError("Couldn't add habit — reverted");
    },
  });

  const renameMutation = useMutation({
    mutationFn: ({ id, habitName }: { id: string; habitName: string }) =>
      apiFetch<Habit>(`/api/habits/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: habitName }),
      }),
    onMutate: async ({ id, habitName }) => {
      await qc.cancelQueries({ queryKey });
      const previous = qc.getQueryData<HabitsQueryData>(queryKey);
      qc.setQueryData<HabitsQueryData>(queryKey, (prev) => {
        if (!prev) return prev;
        if (Array.isArray(prev)) return prev.map((h) => (h.id === id ? { ...h, name: habitName } : h));
        return {
          ...prev,
          habits: prev.habits.map((h) => (h.id === id ? { ...h, name: habitName } : h)),
        };
      });
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) qc.setQueryData(queryKey, context.previous);
      showError("Couldn't rename habit — reverted");
    },
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, date, completed }: { id: string; date: string; completed: boolean }) =>
      apiFetch<unknown>(`/api/habits/${id}/logs/${date}`, {
        method: "PUT",
        body: JSON.stringify({ completed }),
      }),
    onMutate: async ({ id, date, completed }) => {
      await qc.cancelQueries({ queryKey });
      qc.setQueryData<HabitsQueryData>(queryKey, (prev) =>
        updateCachedHabitLog(prev, id, date, completed)
      );
    },
    onError: (_err, { id, date, completed }) => {
      qc.setQueryData<HabitsQueryData>(queryKey, (prev) =>
        updateCachedHabitLog(prev, id, date, !completed)
      );
      showError("Couldn't save check-in — reverted");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/api/habits/${id}`, { method: "DELETE" }),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey });
      const previous = qc.getQueryData<HabitsQueryData>(queryKey);
      qc.setQueryData<HabitsQueryData>(queryKey, (prev) => removeCachedHabit(prev, id));
      return { previous };
    },
    onError: (_err, _id, context) => {
      if (context?.previous) qc.setQueryData(queryKey, context.previous);
      showError("Couldn't delete habit — reverted");
    },
  });

  function scrollMatrixToToday() {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const th = scroller.querySelector(".day-head.is-today") as HTMLElement | null;
    const sticky = scroller.querySelector(".sticky-col") as HTMLElement | null;
    if (th && scroller.scrollWidth > scroller.clientWidth) {
      const stickyW = sticky ? sticky.offsetWidth : 0;
      scroller.scrollLeft = Math.max(0, th.offsetLeft - stickyW - 12);
    }
  }

  useEffect(() => {
    scrollMatrixToToday();
  }, [viewYear, viewMonth, habits.length]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const tag = (document.activeElement?.tagName ?? "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowLeft") prevMonth();
      else if (e.key === "ArrowRight") nextMonth();
      else if (e.key === "t" || e.key === "T") goToday();
      else if (e.key === "/") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function prevMonth() {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function goToday() {
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    requestAnimationFrame(scrollMatrixToToday);
  }

  function handleAdd(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    if (demoMode) {
      setDemoHabits((prev) => [...prev, { id: `h_${Date.now()}`, name: trimmed, logs: [] }]);
    } else {
      addMutation.mutate(trimmed);
    }
    setName("");
  }

  function handleToggle(id: string, date: string, currentlyDone: boolean) {
    if (id.startsWith("temp-")) return;
    if (demoMode) {
      setDemoHabits((prev) =>
        prev.map((h) =>
          h.id === id ? { ...h, logs: setDateInList(h.logs, date, !currentlyDone) } : h
        )
      );
      return;
    }
    toggleMutation.mutate({ id, date, completed: !currentlyDone });
  }

  function finishRename(habit: Habit, save: boolean) {
    const trimmed = editingText.trim();
    setEditingId(null);
    if (!save || !trimmed || trimmed === habit.name || habit.id.startsWith("temp-")) return;
    if (demoMode) {
      setDemoHabits((prev) => prev.map((h) => (h.id === habit.id ? { ...h, name: trimmed } : h)));
    } else {
      renameMutation.mutate({ id: habit.id, habitName: trimmed });
    }
  }

  const days = Array.from({ length: daysInMonth }, (_, i) => {
    const d = i + 1;
    const dt = new Date(viewYear, viewMonth, d);
    return {
      day: d,
      key: toDateKey(dt),
      dow: dt.getDay(),
    };
  });

  return (
    <section className="card" aria-labelledby="habits-heading">
      <h2 id="habits-heading" className="sr-only">Monthly Habit Tracker</h2>

      <TodayStrip
        habits={habits}
        logsMap={logsMap}
        todayKey={todayKey}
        onToggle={handleToggle}
      />

      <div className="matrix-toolbar">
        <div className="month-nav">
          <button className="btn btn-icon" type="button" aria-label="Previous month" onClick={prevMonth}>
            &lt;
          </button>
          <span className="month-label">
            {MONTH_NAMES[viewMonth]} {viewYear}
          </span>
          <button className="btn btn-icon" type="button" aria-label="Next month" onClick={nextMonth}>
            &gt;
          </button>
        </div>
        <button className="btn" type="button" onClick={goToday}>
          Today
        </button>
      </div>

      <div className="matrix-scroll" ref={scrollRef}>
        <table className="matrix-table">
          <thead>
            <tr>
              <th className="sticky-col">Activity</th>
              {days.map((d) => {
                const classes = ["day-head"];
                if (d.key === todayKey) classes.push("is-today");
                if (d.day > 1 && d.dow === 1) classes.push("week-sep");
                return (
                  <th key={d.key} className={classes.join(" ")}>
                    {d.day}
                    <span className="dow">{DOW_SHORT[d.dow]}</span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {habits.map((habit) => {
              const doneArr = logsMap[habit.id] ?? [];
              const doneSet = new Set(doneArr);
              const hitCount = days.filter((d) => doneSet.has(d.key)).length;
              return (
                <tr key={habit.id}>
                  <td className="sticky-col">
                    <div className="habit-meta">
                      {editingId === habit.id ? (
                        <input
                          type="text"
                          className="habit-rename-input"
                          value={editingText}
                          maxLength={48}
                          autoFocus
                          onChange={(e) => setEditingText(e.target.value)}
                          onBlur={() => finishRename(habit, true)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              finishRename(habit, true);
                            }
                            if (e.key === "Escape") finishRename(habit, false);
                          }}
                        />
                      ) : (
                        <span
                          className="habit-name"
                          title="Double-click to rename"
                          onDoubleClick={() => {
                            if (habit.id.startsWith("temp-")) return;
                            setEditingId(habit.id);
                            setEditingText(habit.name);
                          }}
                        >
                          {habit.name}
                        </span>
                      )}
                      <span className="habit-ratio tabular">
                        {hitCount}/{daysInMonth}
                      </span>
                      <button
                        type="button"
                        className="habit-del"
                        aria-label={`Delete ${habit.name}`}
                        onClick={() => {
                          if (habit.id.startsWith("temp-")) return;
                          if (!window.confirm(`Delete habit "${habit.name}" and its history?`)) return;
                          if (demoMode) setDemoHabits((p) => p.filter((x) => x.id !== habit.id));
                          else deleteMutation.mutate(habit.id);
                        }}
                      >
                        &times;
                      </button>
                    </div>
                  </td>
                  {days.map((d) => {
                    const isDone = doneSet.has(d.key);
                    const btnClass = `day-cell${isDone ? " is-done" : ""}${d.key === todayKey ? " is-today" : ""}`;
                    return (
                      <td key={d.key} className={d.day > 1 && d.dow === 1 ? "week-sep" : undefined}>
                        <button
                          type="button"
                          className={btnClass}
                          aria-label={`${habit.name} on ${d.key}`}
                          aria-pressed={isDone}
                          style={{ touchAction: "manipulation" }}
                          onClick={() => handleToggle(habit.id, d.key, isDone)}
                        />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <form className="habit-add-form" onSubmit={handleAdd} autoComplete="off">
        <label htmlFor="habit-input" className="sr-only">Add new habit</label>
        <input
          ref={inputRef}
          id="habit-input"
          className="input"
          type="text"
          placeholder="Add new activity or habit..."
          maxLength={48}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button className="btn btn-primary" type="submit">+ Add</button>
      </form>
    </section>
  );
}