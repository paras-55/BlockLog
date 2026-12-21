import { useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../api/client";

interface Task {
  id: string;
  text: string;
  completed?: boolean;
  sortOrder?: number;
}

type TasksQueryData = Task[] | { tasks: Task[] };

const SWIPE_CLAMP = 120;
const SWIPE_THRESHOLD = 64;
const GESTURE_THRESHOLD = 6;

function filterOutTask(prev: TasksQueryData | undefined, id: string): TasksQueryData | undefined {
  if (!prev) return prev;
  if (Array.isArray(prev)) return prev.filter((t) => t.id !== id);
  return { ...prev, tasks: prev.tasks.filter((t) => t.id !== id) };
}

function Odometer({ count }: { count: number }) {
  const clamped = Math.max(0, Math.min(999, Math.floor(count)));
  const padded = String(clamped).padStart(3, "0");

  return (
    <div className="odometer-wrap">
      <div className="odometer" aria-hidden="true">
        {[0, 1, 2].map((i) => {
          const digit = Number(padded.charAt(i));
          const isDim = (i === 0 && clamped < 100) || (i === 1 && clamped < 10);
          return (
            <span key={i} className={`odometer-digit${isDim ? " is-dim" : ""}`}>
              <span
                className="odometer-strip"
                style={{ transform: `translateY(${-digit}em)` }}
              >
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </span>
            </span>
          );
        })}
      </div>
      <span className="odometer-caption">left</span>
      <span className="sr-only" aria-live="polite">
        {clamped === 1 ? "1 task remaining" : `${clamped} tasks remaining`}
      </span>
    </div>
  );
}

export default function TaskList({ demoMode }: { demoMode: boolean }) {
  const qc = useQueryClient();
  const listRef = useRef<HTMLUListElement>(null);
  const [text, setText] = useState("");
  const [completingIds, setCompletingIds] = useState<Set<string>>(new Set());
  const [demoTasks, setDemoTasks] = useState<Task[]>([
    { id: "tk_1", text: "Complete daily workout", sortOrder: 0 },
    { id: "tk_2", text: "Read 20 pages", sortOrder: 1 },
    { id: "tk_3", text: "Review evening step trend", sortOrder: 2 },
  ]);

  const { data } = useQuery<TasksQueryData>({
    queryKey: ["tasks"],
    queryFn: () => apiFetch<TasksQueryData>("/api/tasks"),
    enabled: !demoMode,
  });

  const allTasks: Task[] = demoMode
    ? demoTasks
    : Array.isArray(data)
    ? data
    : data?.tasks ?? [];

  const tasks = allTasks.filter((t) => !t.completed);
  const remainingCount = tasks.filter((t) => !completingIds.has(t.id)).length;

  const addMutation = useMutation({
    mutationFn: (taskText: string) =>
      apiFetch<Task>("/api/tasks", { method: "POST", body: JSON.stringify({ text: taskText }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tasks"] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/api/tasks/${id}`, { method: "DELETE" }),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: ["tasks"] });
      const previous = qc.getQueryData<TasksQueryData>(["tasks"]);
      qc.setQueryData<TasksQueryData>(["tasks"], (prev) => filterOutTask(prev, id));
      return { previous };
    },
    onError: (_err, _id, context) => {
      if (context?.previous) {
        qc.setQueryData(["tasks"], context.previous);
      }
    },
    onSettled: (_data, _err, id) => {
      setCompletingIds((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    },
  });

  const reorderMutation = useMutation({
    mutationFn: (orderedIds: string[]) =>
      apiFetch<unknown>("/api/tasks/reorder", {
        method: "PATCH",
        body: JSON.stringify({ orderedIds }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tasks"] }),
  });

  function handleAdd(e: FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    if (demoMode) {
      setDemoTasks((p) => [...p, { id: `tk_${Date.now()}`, text: trimmed, sortOrder: p.length }]);
    } else {
      addMutation.mutate(trimmed);
    }
    setText("");
  }

  function removeTask(id: string) {
    if (demoMode) {
      setDemoTasks((p) => p.filter((t) => t.id !== id));
      setCompletingIds((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      return;
    }

    qc.setQueryData<TasksQueryData>(["tasks"], (prev) => filterOutTask(prev, id));
    deleteMutation.mutate(id);
  }

  function completeTask(id: string) {
    if (completingIds.has(id)) return;
    setCompletingIds((prev) => new Set(prev).add(id));
    window.setTimeout(() => removeTask(id), 650);
  }

  function handlePointerDown(e: ReactPointerEvent<HTMLLIElement>, task: Task) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if ((e.target as HTMLElement).closest(".task-check")) return;
    if (completingIds.has(task.id)) return;

    const li = e.currentTarget;
    const list = listRef.current;
    const surface = li.querySelector(".task-surface") as HTMLElement | null;
    const completeBg = li.querySelector(".task-action-complete") as HTMLElement | null;
    const deleteBg = li.querySelector(".task-action-delete") as HTMLElement | null;
    if (!list || !surface || !completeBg || !deleteBg) return;

    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;
    const startNaturalTop = li.offsetTop;
    const startScrollTop = list.scrollTop;
    let gesture: "swipe" | "drag" | null = null;
    let currentDx = 0;

    surface.classList.remove("is-snapback");
    li.classList.remove("is-settling");
    try {
      li.setPointerCapture(pointerId);
    } catch {
      // ignore
    }

    function onMove(ev: PointerEvent) {
      if (ev.pointerId !== pointerId) return;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;

      if (!gesture) {
        if (Math.abs(dx) < GESTURE_THRESHOLD && Math.abs(dy) < GESTURE_THRESHOLD) return;
        gesture = Math.abs(dx) > Math.abs(dy) ? "swipe" : "drag";
        if (gesture === "drag") li.classList.add("is-dragging");
      }

      if (gesture === "swipe") {
        const clamped = Math.max(-SWIPE_CLAMP, Math.min(SWIPE_CLAMP, dx));
        currentDx = clamped;
        surface!.style.transform = `translateX(${clamped}px)`;
        const ratio = Math.min(1, Math.abs(clamped) / SWIPE_THRESHOLD);
        if (clamped > 0) {
          completeBg!.style.opacity = String(ratio);
          completeBg!.classList.toggle("is-ready", clamped >= SWIPE_THRESHOLD);
          deleteBg!.style.opacity = "0";
          deleteBg!.classList.remove("is-ready");
        } else {
          deleteBg!.style.opacity = String(ratio);
          deleteBg!.classList.toggle("is-ready", clamped <= -SWIPE_THRESHOLD);
          completeBg!.style.opacity = "0";
          completeBg!.classList.remove("is-ready");
        }
      } else if (gesture === "drag" && list) {
        const scrollDelta = list.scrollTop - startScrollTop;
        const translateY = ev.clientY - startY + scrollDelta - (li.offsetTop - startNaturalTop);
        li.style.transform = `translateY(${translateY}px) scale(1.02)`;

        const siblings = Array.from(list.children) as HTMLLIElement[];
        const myIndex = siblings.indexOf(li);
        for (let i = 0; i < siblings.length; i++) {
          const sib = siblings[i];
          if (!sib || sib === li) continue;
          const rect = sib.getBoundingClientRect();
          const mid = rect.top + rect.height / 2;
          if (i < myIndex && ev.clientY < mid) {
            list.insertBefore(li, sib);
            const reanchor = ev.clientY - startY + (list.scrollTop - startScrollTop) - (li.offsetTop - startNaturalTop);
            li.style.transform = `translateY(${reanchor}px) scale(1.02)`;
            break;
          }
          if (i > myIndex && ev.clientY > mid) {
            list.insertBefore(li, sib.nextSibling);
            const reanchor = ev.clientY - startY + (list.scrollTop - startScrollTop) - (li.offsetTop - startNaturalTop);
            li.style.transform = `translateY(${reanchor}px) scale(1.02)`;
            break;
          }
        }
      }
    }

    function onEnd(ev: PointerEvent) {
      if (ev.pointerId !== pointerId) return;
      li.removeEventListener("pointermove", onMove);
      li.removeEventListener("pointerup", onEnd);
      li.removeEventListener("pointercancel", onEnd);

      try {
        if (li.hasPointerCapture(pointerId)) li.releasePointerCapture(pointerId);
      } catch {
        // ignore
      }

      if (gesture === "drag" && list) {
        li.classList.remove("is-dragging");
        li.classList.add("is-settling");
        li.style.transform = "translateY(0)";
        window.setTimeout(() => {
          li.classList.remove("is-settling");
          li.style.transform = "";
        }, 280);

        const orderedIds = Array.from(list.children)
          .map((el) => el.getAttribute("data-id"))
          .filter((id): id is string => Boolean(id));

        if (demoMode) {
          setDemoTasks((prev) => {
            const map = new Map(prev.map((t) => [t.id, t]));
            return orderedIds.map((id) => map.get(id)).filter((t): t is Task => Boolean(t));
          });
        } else {
          reorderMutation.mutate(orderedIds);
        }
      } else if (gesture === "swipe") {
        completeBg!.style.opacity = "0";
        deleteBg!.style.opacity = "0";
        completeBg!.classList.remove("is-ready");
        deleteBg!.classList.remove("is-ready");
        surface!.classList.add("is-snapback");
        surface!.style.transform = "translateX(0)";
        if (currentDx >= SWIPE_THRESHOLD) {
          completeTask(task.id);
        } else if (currentDx <= -SWIPE_THRESHOLD) {
          removeTask(task.id);
        }
      }
    }

    li.addEventListener("pointermove", onMove);
    li.addEventListener("pointerup", onEnd);
    li.addEventListener("pointercancel", onEnd);
  }

  return (
    <section className="card" aria-labelledby="tasks-heading">
      <h2 id="tasks-heading" className="sr-only">Tasks</h2>

      <div className="tasks-header">
        <div className="section-title-row">
          <span className="section-title" aria-hidden="true">Tasks</span>
          <span className="section-subtitle">{demoMode ? "Demo" : "Synced"}</span>
        </div>
        <Odometer count={remainingCount} />
      </div>

      <form className="task-form" onSubmit={handleAdd} autoComplete="off">
        <label htmlFor="task-input" className="sr-only">New task</label>
        <input
          id="task-input"
          className="input"
          type="text"
          placeholder="Add a task..."
          maxLength={120}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button className="btn btn-primary" type="submit">Add</button>
      </form>

      <ul ref={listRef} className="task-list" aria-label="Task list">
        {tasks.map((task) => {
          const isDone = completingIds.has(task.id);
          return (
            <li
              key={task.id}
              data-id={task.id}
              className={`task${isDone ? " is-done" : ""}`}
              onPointerDown={(e) => handlePointerDown(e, task)}
            >
              <div className="task-action-bg task-action-complete" aria-hidden="true">
                <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                <span>Complete</span>
              </div>
              <div className="task-action-bg task-action-delete" aria-hidden="true">
                <span>Delete</span>
                <svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" /></svg>
              </div>
              <div className="task-surface">
                <span className="task-text">{task.text}</span>
                <button
                  className="task-check"
                  type="button"
                  aria-pressed={isDone}
                  aria-label={`Complete task: ${task.text}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    completeTask(task.id);
                  }}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path pathLength={1} d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      {tasks.length === 0 && (
        <div className="task-empty">All clear. Add a task above.</div>
      )}

      <div className="task-hint">
        Drag vertically to reorder · Swipe right to complete · Swipe left to delete
      </div>
    </section>
  );
}