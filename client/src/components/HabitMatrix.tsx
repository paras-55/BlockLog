import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../api/client";

interface Habit {
  id: string;
  name: string;
  sortOrder: number;
  archived: boolean;
  logs?: string[];
}

interface HabitsResponse {
  habits: Habit[];
  logs?: Record<string, string[]>;
}

function getRecentDates(days = 14): string[] {
  const out: string[] = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

export default function HabitMatrix({ demoMode }: { demoMode: boolean }) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const dates = getRecentDates(14);
  const from = dates[0];
  const to = dates[dates.length - 1];

  const [demoHabits, setDemoHabits] = useState<Habit[]>([
    { id: "d1", name: "Gym", sortOrder: 0, archived: false, logs: [dates[11], dates[12], dates[13]].filter((d): d is string => d !== undefined) },
    { id: "d2", name: "Self-study (2h)", sortOrder: 1, archived: false, logs: [dates[10], dates[12], dates[13]].filter((d): d is string => d !== undefined) },
    { id: "d3", name: "10k Steps", sortOrder: 2, archived: false, logs: [dates[9], dates[11], dates[13]].filter((d): d is string => d !== undefined) },
  ]);

  const { data } = useQuery<HabitsResponse | Habit[]>({
    queryKey: ["habits", from, to],
    queryFn: () => apiFetch<HabitsResponse | Habit[]>(`/api/habits?from=${from}&to=${to}`),
    enabled: !demoMode,
  });

  const habits: Habit[] = demoMode
    ? demoHabits
    : Array.isArray(data)
    ? data
    : data?.habits ?? [];

  const logsMap: Record<string, string[]> = {};
  if (!demoMode && data && !Array.isArray(data) && data.logs) {
    Object.assign(logsMap, data.logs);
  } else {
    for (const h of habits) {
      logsMap[h.id] = h.logs ?? [];
    }
  }

  const addMutation = useMutation({
    mutationFn: (habitName: string) =>
      apiFetch<Habit>("/api/habits", {
        method: "POST",
        body: JSON.stringify({ name: habitName }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["habits"] }),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, date, completed }: { id: string; date: string; completed: boolean }) =>
      apiFetch<unknown>(`/api/habits/${id}/logs/${date}`, {
        method: "PUT",
        body: JSON.stringify({ completed }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["habits"] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<void>(`/api/habits/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["habits"] }),
  });

  function handleAdd(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    if (demoMode) {
      setDemoHabits((prev) => [
        ...prev,
        { id: `d-${Date.now()}`, name: trimmed, sortOrder: prev.length, archived: false, logs: [] },
      ]);
    } else {
      addMutation.mutate(trimmed);
    }
    setName("");
  }

  function handleToggle(id: string, date: string, currentlyDone: boolean) {
    if (demoMode) {
      setDemoHabits((prev) =>
        prev.map((h) => {
          if (h.id !== id) return h;
          const set = new Set(h.logs ?? []);
          if (currentlyDone) {
            set.delete(date);
          } else {
            set.add(date);
          }
          return { ...h, logs: Array.from(set) };
        })
      );
      return;
    }
    toggleMutation.mutate({ id, date, completed: !currentlyDone });
  }

  return (
    <section className="card" style={{ padding: "1.25rem", borderRadius: 12, marginTop: "1.25rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", flexWrap: "wrap", marginBottom: "1rem" }}>
        <h2 style={{ fontSize: "1rem", margin: 0 }}>Habits (Last 14 Days)</h2>
        <form onSubmit={handleAdd} style={{ display: "flex", gap: "0.5rem" }}>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="New habit..."
            maxLength={48}
            style={{ padding: "0.35rem 0.6rem", borderRadius: 8 }}
          />
          <button type="submit">Add</button>
        </form>
      </div>

      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 540 }}>
          <thead>
            <tr>
              <th
                style={{
                  position: "sticky",
                  left: 0,
                  zIndex: 2,
                  background: "var(--bg-card, var(--surface, #11151b))",
                  textAlign: "left",
                  padding: "0.5rem 0.75rem 0.5rem 0",
                  fontSize: "0.75rem",
                  opacity: 0.7,
                }}
              >
                ACTIVITY
              </th>
              {dates.map((d) => (
                <th key={d} style={{ padding: "0.35rem 0.25rem", fontSize: "0.7rem", opacity: 0.65, textAlign: "center" }}>
                  {d.slice(8)}
                </th>
              ))}
              <th style={{ width: 32 }} />
            </tr>
          </thead>
          <tbody>
            {habits.map((h) => {
              const doneSet = new Set(logsMap[h.id] ?? []);
              return (
                <tr key={h.id}>
                  <td
                    style={{
                      position: "sticky",
                      left: 0,
                      zIndex: 2,
                      background: "var(--bg-card, var(--surface, #11151b))",
                      padding: "0.5rem 0.75rem 0.5rem 0",
                      whiteSpace: "nowrap",
                      fontSize: "0.9rem",
                    }}
                  >
                    {h.name}
                  </td>
                  {dates.map((d) => {
                    const done = doneSet.has(d);
                    return (
                      <td key={d} style={{ textAlign: "center", padding: "0.3rem 0.2rem" }}>
                        <button
                          type="button"
                          aria-label={`${h.name} on ${d}`}
                          onClick={() => handleToggle(h.id, d, done)}
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: 6,
                            border: "1px solid rgba(148,163,184,0.3)",
                            background: done ? "#22c55e" : "transparent",
                            cursor: "pointer",
                          }}
                        />
                      </td>
                    );
                  })}
                  <td style={{ textAlign: "right" }}>
                    <button
                      type="button"
                      onClick={() =>
                        demoMode
                          ? setDemoHabits((p) => p.filter((x) => x.id !== h.id))
                          : deleteMutation.mutate(h.id)
                      }
                      style={{ opacity: 0.5, background: "transparent", border: "none", cursor: "pointer" }}
                      title="Delete habit"
                    >
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
            {habits.length === 0 && (
              <tr>
                <td colSpan={dates.length + 2} style={{ opacity: 0.6, padding: "1rem 0", fontSize: "0.875rem" }}>
                  No habits yet. Add one above to start tracking.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}