import { FormEvent, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../api/client";

interface Task {
  id: string;
  text: string;
  completed: boolean;
  sortOrder: number;
}

export default function TaskList({ demoMode }: { demoMode: boolean }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [demoTasks, setDemoTasks] = useState<Task[]>([
    { id: "t1", text: "Deploy BlockLog backend to Render", completed: false, sortOrder: 0 },
    { id: "t2", text: "Update MacroDroid HTTP POST URL", completed: false, sortOrder: 1 },
  ]);

  const { data } = useQuery<Task[] | { tasks: Task[] }>({
    queryKey: ["tasks"],
    queryFn: () => apiFetch("/api/tasks"),
    enabled: !demoMode,
  });

  const tasks: Task[] = demoMode
    ? demoTasks
    : Array.isArray(data)
    ? data
    : data?.tasks ?? [];

  const activeCount = tasks.filter((t) => !t.completed).length;

  const addMutation = useMutation({
    mutationFn: (taskText: string) =>
      apiFetch("/api/tasks", { method: "POST", body: JSON.stringify({ text: taskText }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tasks"] }),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, completed }: { id: string; completed: boolean }) =>
      apiFetch(`/api/tasks/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ completed }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tasks"] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/tasks/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tasks"] }),
  });

  function handleAdd(e: FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    if (demoMode) {
      setDemoTasks((prev) => [
        ...prev,
        { id: `t-${Date.now()}`, text: trimmed, completed: false, sortOrder: prev.length },
      ]);
    } else {
      addMutation.mutate(trimmed);
    }
    setText("");
  }

  return (
    <section className="card" style={{ padding: "1.25rem", borderRadius: 12, marginTop: "1.25rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
        <h2 style={{ fontSize: "1rem", margin: 0 }}>
          Tasks <span style={{ opacity: 0.6, fontSize: "0.85rem" }}>({activeCount} open)</span>
        </h2>
      </div>

      <form onSubmit={handleAdd} style={{ display: "flex", gap: "0.5rem", marginBottom: "0.75rem" }}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add a task..."
          maxLength={120}
          style={{ flex: 1, padding: "0.4rem 0.65rem", borderRadius: 8 }}
        />
        <button type="submit">Add</button>
      </form>

      <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "0.45rem" }}>
        {tasks.map((t) => (
          <li key={t.id} style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
            <input
              type="checkbox"
              checked={t.completed}
              onChange={() =>
                demoMode
                  ? setDemoTasks((p) => p.map((x) => (x.id === t.id ? { ...x, completed: !x.completed } : x)))
                  : toggleMutation.mutate({ id: t.id, completed: !t.completed })
              }
            />
            <span style={{ flex: 1, textDecoration: t.completed ? "line-through" : "none", opacity: t.completed ? 0.5 : 1 }}>
              {t.text}
            </span>
            <button
              type="button"
              onClick={() =>
                demoMode
                  ? setDemoTasks((p) => p.filter((x) => x.id !== t.id))
                  : deleteMutation.mutate(t.id)
              }
              style={{ opacity: 0.5, background: "transparent", border: "none", cursor: "pointer" }}
            >
              ×
            </button>
          </li>
        ))}
        {tasks.length === 0 && (
          <li style={{ opacity: 0.6, fontSize: "0.875rem" }}>No tasks yet.</li>
        )}
      </ul>
    </section>
  );
}