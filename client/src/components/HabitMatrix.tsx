import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../api/client";
import { useToast } from "./Toast";
import TodayStrip from "./TodayStrip";
import HabitInspectorModal from "./HabitInspectorModal";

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

function getHabitArray(prev: HabitsQueryData | undefined): Habit[] {
  if (!prev) return [];
  return Array.isArray(prev) ? prev : prev.habits ?? [];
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

function setCachedHabitArchived(
  prev: HabitsQueryData | undefined,
  id: string,
  archived: boolean
): HabitsQueryData | undefined {
  if (!prev) return prev;
  if (Array.isArray(prev)) {
    return prev.map((h) => (h.id === id ? { ...h, archived } : h));
  }
  return {
    ...prev,
    habits: prev.habits.map((h) => (h.id === id ? { ...h, archived } : h)),
  };
}

function reorderCachedHabits(
  prev: HabitsQueryData | undefined,
  orderedIds: string[]
): HabitsQueryData | undefined {
  if (!prev) return prev;
  const current = getHabitArray(prev);
  const map = new Map(current.map((h) => [h.id, h]));
  const reordered: Habit[] = [];
  orderedIds.forEach((id, idx) => {
    const item = map.get(id);
    if (item) reordered.push({ ...item, sortOrder: idx });
  });
  const missing = current.filter((h) => !orderedIds.includes(h.id));
  const next = [...reordered, ...missing];
  if (Array.isArray(prev)) return next;
  return { ...prev, habits: next };
}

export default function HabitMatrix({
  demoMode,
  onStatsChange,
}: {
  demoMode: boolean;
  onStatsChange: (stats: HabitStats) => void;
}) {
  const qc = useQueryClient();
  const { showToast, showError } = useToast();
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const now = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toDateKey(now), [now]);

  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [name, setName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [inspectingHabit, setInspectingHabit] = useState<Habit | null>(null);

  const [demoHabits, setDemoHabits] = useState<Habit[]>([
    { id: "h_workout", name: "Workout", sortOrder: 0, archived: false, logs: ["2026-12-16", "2026-12-17", "2026-12-18", todayKey] },
    { id: "h_steps", name: "15k Steps", sortOrder: 1, archived: false, logs: ["2026-12-16", "2026-12-17", "2026-12-18"] },
    { id: "h_diet", name: "Diet", sortOrder: 2, archived: false, logs: ["2026-12-16", "2026-12-17", "2026-12-18", todayKey] },
    { id: "h_reading", name: "Reading", sortOrder: 3, archived: false, logs: ["2026-12-19", todayKey] },
  ]);

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const from = `${viewYear}-${pad2(viewMonth + 1)}-01`;
  const to = `${viewYear}-${pad2(viewMonth + 1)}-${pad2(daysInMonth)}`;
  const queryKey = ["habits", from, to, showArchived] as const;

  const { data } = useQuery<HabitsQueryData>({
    queryKey,
    queryFn: () =>
      apiFetch<HabitsQueryData>(
        `/api/habits?from=${from}&to=${to}${showArchived ? "&includeArchived=true" : ""}`
      ),
    enabled: !demoMode,
  });

  const allHabits: Habit[] = demoMode ? demoHabits : getHabitArray(data);
  const activeHabits = useMemo(
    () => allHabits.filter((h) => !h.archived),
    [allHabits]
  );
  const archivedCount = useMemo(
    () => allHabits.filter((h) => h.archived).length,
    [allHabits]
  );
  const visibleHabits = showArchived ? allHabits : activeHabits;

  const logsMap = useMemo<Record<string, string[]>>(() => {
    const map: Record<string, string[]> = {};
    if (!demoMode && data && !Array.isArray(data) && data.logs) {
      return data.logs;
    }
    for (const h of allHabits) {
      map[h.id] = h.logs ?? [];
    }
    return map;
  }, [demoMode, data, allHabits]);

  // Stats always reflect active (non-archived) habits
  useEffect(() => {
    const total = activeHabits.length;
    const todayDone = activeHabits.filter((h) => (logsMap[h.id] ?? []).includes(todayKey)).length;
    const todayPct = total ? Math.round((todayDone / total) * 100) : 0;

    let streak = 0;
    if (total > 0) {
      const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      if (todayDone < total) cursor.setDate(cursor.getDate() - 1);
      for (let i = 0; i < 400; i++) {
        const key = toDateKey(cursor);
        const doneCount = activeHabits.filter((h) => (logsMap[h.id] ?? []).includes(key)).length;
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
      for (const h of activeHabits) {
        if ((logsMap[h.id] ?? []).includes(mk)) hits++;
      }
    }
    const denom = total * elapsedDays;
    const monthPct = denom > 0 ? Math.round((hits / denom) * 100) : 0;

    onStatsChange({ todayPct, streak, monthPct });
  }, [activeHabits, logsMap, todayKey, now, viewYear, viewMonth, daysInMonth, onStatsChange]);

  const addMutation = useMutation({
    mutationFn: (habitName: string) =>
      apiFetch<Habit | { habit: Habit }>("/api/habits", {
        method: "POST",
        body: JSON.stringify({ name: habitName }),
      }),
    onMutate: async (habitName) => {
      await qc.cancelQueries({ queryKey });
      const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const tempHabit: Habit = { id: tempId, name: habitName, archived: false, logs: [] };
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

  const reorderMutation = useMutation({
    mutationFn: (orderedIds: string[]) =>
      apiFetch<unknown>("/api/habits/reorder", {
        method: "PATCH",
        body: JSON.stringify({ orderedIds }),
      }),
    onMutate: async (orderedIds) => {
      await qc.cancelQueries({ queryKey });
      const previous = qc.getQueryData<HabitsQueryData>(queryKey);
      qc.setQueryData<HabitsQueryData>(queryKey, (prev) => reorderCachedHabits(prev, orderedIds));
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) qc.setQueryData(queryKey, context.previous);
      showError("Couldn't save habit order — reverted");
    },
  });

  const archiveMutation = useMutation({
    mutationFn: ({ id, archived }: { id: string; archived: boolean }) =>
      apiFetch<Habit>(`/api/habits/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ archived }),
      }),
    onMutate: async ({ id, archived }) => {
      await qc.cancelQueries({ queryKey });
      const previous = qc.getQueryData<HabitsQueryData>(queryKey);
      qc.setQueryData<HabitsQueryData>(queryKey, (prev) => setCachedHabitArchived(prev, id, archived));
      return { previous };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["habits"] });
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) qc.setQueryData(queryKey, context.previous);
      showError("Couldn't update archive status — reverted");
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
  }, [viewYear, viewMonth, visibleHabits.length]);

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
      setDemoHabits((prev) => [
        ...prev,
        { id: `h_${Date.now()}`, name: trimmed, sortOrder: prev.length, archived: false, logs: [] },
      ]);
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

  function handleMoveHabit(habitId: string, direction: -1 | 1) {
    const activeIds = activeHabits.map((h) => h.id);
    const idx = activeIds.indexOf(habitId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= activeIds.length) return;

    const nextIds = [...activeIds];
    const [moved] = nextIds.splice(idx, 1);
    if (!moved) return;
    nextIds.splice(targetIdx, 0, moved);

    if (demoMode) {
      setDemoHabits((prev) => {
        const map = new Map(prev.map((h) => [h.id, h]));
        const reordered: Habit[] = [];
        nextIds.forEach((id, i) => {
          const item = map.get(id);
          if (item) reordered.push({ ...item, sortOrder: i });
        });
        const archived = prev.filter((h) => h.archived);
        return [...reordered, ...archived];
      });
    } else {
      reorderMutation.mutate(nextIds);
    }
  }

  function handleSetArchived(habit: Habit, archived: boolean) {
    if (habit.id.startsWith("temp-")) return;
    if (demoMode) {
      setDemoHabits((prev) =>
        prev.map((h) => (h.id === habit.id ? { ...h, archived } : h))
      );
    } else {
      archiveMutation.mutate({ id: habit.id, archived });
    }

    if (archived) {
      showToast({
        message: `Archived "${habit.name}"`,
        kind: "undo",
        durationMs: 4000,
        onUndo: () => handleSetArchived(habit, false),
      });
    } else {
      showToast({ message: `Restored "${habit.name}"`, kind: "info" });
    }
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
        habits={activeHabits}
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
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            className={`toggle-chip${showArchived ? " is-active" : ""}`}
            type="button"
            aria-pressed={showArchived}
            onClick={() => setShowArchived((v) => !v)}
          >
            {showArchived && archivedCount > 0 ? `Archived (${archivedCount})` : "Archived"}
          </button>
          <button className="btn" type="button" onClick={goToday}>
            Today
          </button>
        </div>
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
            {visibleHabits.map((habit) => {
              const doneArr = logsMap[habit.id] ?? [];
              const doneSet = new Set(doneArr);
              const hitCount = days.filter((d) => doneSet.has(d.key)).length;
              const isArchived = Boolean(habit.archived);
              const activeIdx = isArchived ? -1 : activeHabits.findIndex((h) => h.id === habit.id);

              return (
                <tr key={habit.id} className={isArchived ? "is-archived" : undefined}>
                  <td className="sticky-col">
                    <div className="habit-meta">
                      {!isArchived && (
                        <div className="habit-reorder" aria-label={`Reorder ${habit.name}`}>
                          <button
                            type="button"
                            className="habit-move-btn"
                            aria-label={`Move ${habit.name} up`}
                            disabled={activeIdx <= 0 || habit.id.startsWith("temp-")}
                            onClick={() => handleMoveHabit(habit.id, -1)}
                          >
                            ▲
                          </button>
                          <button
                            type="button"
                            className="habit-move-btn"
                            aria-label={`Move ${habit.name} down`}
                            disabled={
                              activeIdx < 0 ||
                              activeIdx >= activeHabits.length - 1 ||
                              habit.id.startsWith("temp-")
                            }
                            onClick={() => handleMoveHabit(habit.id, 1)}
                          >
                            ▼
                          </button>
                        </div>
                      )}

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
                          style={{ cursor: "pointer" }}
                          title={isArchived ? "Click to inspect" : "Click to inspect · Double-click to rename"}
                          onClick={() => {
                            if (habit.id.startsWith("temp-")) return;
                            setInspectingHabit(habit);
                          }}
                          onDoubleClick={() => {
                            if (isArchived || habit.id.startsWith("temp-")) return;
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
                        title={isArchived ? "Restore habit" : "Archive habit"}
                        aria-label={isArchived ? `Restore ${habit.name}` : `Archive ${habit.name}`}
                        onClick={() => handleSetArchived(habit, !isArchived)}
                      >
                        {isArchived ? "↺" : "×"}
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
                          disabled={isArchived}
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

      {inspectingHabit && (
        <HabitInspectorModal
          habit={inspectingHabit}
          allHabits={activeHabits}
          logsMap={logsMap}
          onClose={() => setInspectingHabit(null)}
        />
      )}
    </section>
  );
}