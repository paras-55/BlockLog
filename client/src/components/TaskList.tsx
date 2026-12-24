import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../api/client";
import { useToast } from "./Toast";

interface Task {
  id: string;
  text: string;
  completed?: boolean;
  sortOrder?: number;
}

interface TaskHistoryEntry {
  id: string;
  text: string;
  status: "completed" | "deleted";
  timestamp: string;
}

type TasksQueryData = Task[] | { tasks: Task[] };

interface PendingDelete {
  task: Task;
  index: number;
  timerId: number;
  action: "complete" | "delete";
}

const HISTORY_KEY = "blocklog_task_history_v1";
const SWIPE_CLAMP = 120;
const SWIPE_THRESHOLD = 64;
const GESTURE_THRESHOLD = 6;
const HOLD_DELAY_MS = 220;
const UNDO_WINDOW_MS = 4000;

function loadHistory(): TaskHistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as TaskHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

function saveHistory(entries: TaskHistoryEntry[]) {
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, 200)));
  } catch {
    // ignore quota errors
  }
}

function formatHistoryTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function getTaskArray(prev: TasksQueryData | undefined): Task[] {
  if (!prev) return [];
  return Array.isArray(prev) ? prev : prev.tasks;
}

function setTaskArray(prev: TasksQueryData | undefined, next: Task[]): TasksQueryData {
  if (!prev || Array.isArray(prev)) return next;
  return { ...prev, tasks: next };
}

function filterOutTask(prev: TasksQueryData | undefined, id: string): TasksQueryData | undefined {
  if (!prev) return prev;
  return setTaskArray(
    prev,
    getTaskArray(prev).filter((t) => t.id !== id)
  );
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

export default function TaskList({
  demoMode,
  widgetMode = false,
}: {
  demoMode: boolean;
  widgetMode?: boolean;
}) {
  const qc = useQueryClient();
  const { showToast, showError } = useToast();
  const listRef = useRef<HTMLUListElement>(null);
  const pendingDeletesRef = useRef({} as Record<string, PendingDelete>);

  const [text, setText] = useState("");
  const [completingIds, setCompletingIds] = useState<Set<string>>(new Set());
  const [liftingId, setLiftingId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState<TaskHistoryEntry[]>(() => loadHistory());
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

  const allTasks: Task[] = demoMode ? demoTasks : getTaskArray(data);
  const tasks = widgetMode ? allTasks : allTasks.filter((t) => !t.completed);
  const remainingCount = allTasks.filter((t) => !t.completed && !completingIds.has(t.id)).length;

  const completionMutation = useMutation({
    mutationFn: ({ id, completed }: { id: string; completed: boolean }) =>
      apiFetch<unknown>(`/api/tasks/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ completed }),
      }),
    onMutate: async ({ id, completed }) => {
      await qc.cancelQueries({ queryKey: ["tasks"] });
      const previous = qc.getQueryData<TasksQueryData>(["tasks"]);
      qc.setQueryData<TasksQueryData>(["tasks"], (current) =>
        setTaskArray(
          current,
          getTaskArray(current).map((task) =>
            task.id === id ? { ...task, completed } : task
          )
        )
      );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) qc.setQueryData(["tasks"], context.previous);
      showError("Couldn't update task — reverted");
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["tasks"] });
    },
  });

  function toggleCompletion(task: Task) {
    if (!widgetMode) {
      completeTask(task.id);
      return;
    }

    const completed = !task.completed;
    if (demoMode) {
      setDemoTasks((current) =>
        current.map((entry) => entry.id === task.id ? { ...entry, completed } : entry)
      );
    } else if (!task.id.startsWith("temp-")) {
      completionMutation.mutate({ id: task.id, completed });
    }
  }

  function appendHistory(task: Task, status: "completed" | "deleted") {
    const entry: TaskHistoryEntry = {
      id: `${task.id}-${Date.now()}`,
      text: task.text,
      status,
      timestamp: new Date().toISOString(),
    };
    setHistory((prev) => {
      const next = [entry, ...prev].slice(0, 200);
      saveHistory(next);
      return next;
    });
  }

  const addMutation = useMutation({
    mutationFn: (taskText: string) =>
      apiFetch<Task | { task: Task }>("/api/tasks", {
        method: "POST",
        body: JSON.stringify({ text: taskText }),
      }),
    onMutate: async (taskText) => {
      await qc.cancelQueries({ queryKey: ["tasks"] });
      const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const tempTask: Task = {
        id: tempId,
        text: taskText,
        completed: false,
        sortOrder: getTaskArray(qc.getQueryData<TasksQueryData>(["tasks"])).length,
      };
      qc.setQueryData<TasksQueryData>(["tasks"], (prev) =>
        setTaskArray(prev, [...getTaskArray(prev), tempTask])
      );
      return { tempId };
    },
    onSuccess: (res, _vars, context) => {
      if (!context?.tempId) return;
      const created = "task" in res ? res.task : res;
      if (!created?.id || !created?.text) {
        qc.invalidateQueries({ queryKey: ["tasks"] });
        return;
      }
      qc.setQueryData<TasksQueryData>(["tasks"], (prev) =>
        setTaskArray(
          prev,
          getTaskArray(prev).map((t) => (t.id === context.tempId ? created : t))
        )
      );
    },
    onError: (_err, _vars, context) => {
      if (context?.tempId) {
        qc.setQueryData<TasksQueryData>(["tasks"], (prev) => filterOutTask(prev, context.tempId));
      }
      showError("Couldn't add task — reverted");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/api/tasks/${id}`, { method: "DELETE" }),
    onError: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      showError("Couldn't delete task — refreshed");
    },
  });

  const reorderMutation = useMutation({
    scope: { id: "task-reorder" },
    mutationFn: (orderedIds: string[]) =>
      apiFetch<unknown>("/api/tasks/reorder", {
        method: "PATCH",
        body: JSON.stringify({ orderedIds }),
      }),
    onMutate: async (orderedIds) => {
      await qc.cancelQueries({ queryKey: ["tasks"] });
      const previous = qc.getQueryData<TasksQueryData>(["tasks"]);
      qc.setQueryData<TasksQueryData>(["tasks"], (prev) => {
        const current = getTaskArray(prev);
        const map = new Map(current.map((t) => [t.id, t]));
        const reordered: Task[] = [];
        orderedIds.forEach((id, idx) => {
          const item = map.get(id);
          if (item) reordered.push({ ...item, sortOrder: idx });
        });
        const missing = current.filter((t) => !orderedIds.includes(t.id));
        return setTaskArray(prev, [...reordered, ...missing]);
      });
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        qc.setQueryData(["tasks"], context.previous);
      }
      showError("Couldn't save order — reverted");
    },
  });

  useEffect(() => {
    const flushPending = () => {
      const pending = pendingDeletesRef.current;
      Object.values(pending).forEach((entry) => {
        window.clearTimeout(entry.timerId);
        appendHistory(entry.task, entry.action === "complete" ? "completed" : "deleted");
        if (!demoMode && !entry.task.id.startsWith("temp-")) {
          deleteMutation.mutate(entry.task.id);
        }
      });
      pendingDeletesRef.current = {};
    };
    window.addEventListener("pagehide", flushPending);
    return () => {
      window.removeEventListener("pagehide", flushPending);
      flushPending();
    };
  }, [demoMode]);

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

  function restorePending(id: string) {
    const entry = pendingDeletesRef.current[id];
    if (!entry) return;

    window.clearTimeout(entry.timerId);
    delete pendingDeletesRef.current[id];

    const restoreInto = (list: Task[]) => {
      if (list.some((t) => t.id === entry.task.id)) return list;
      const copy = [...list];
      const insertAt = Math.max(0, Math.min(entry.index, copy.length));
      copy.splice(insertAt, 0, entry.task);
      return copy;
    };

    if (demoMode) {
      setDemoTasks((p) => restoreInto(p));
    } else {
      qc.setQueryData<TasksQueryData>(["tasks"], (prev) =>
        setTaskArray(prev, restoreInto(getTaskArray(prev)))
      );
    }
  }

  function commitRemoveWithUndo(id: string, action: "complete" | "delete") {
    const currentList = demoMode
      ? demoTasks
      : getTaskArray(qc.getQueryData<TasksQueryData>(["tasks"]));
    const index = currentList.findIndex((t) => t.id === id);
    const task = index >= 0 ? currentList[index] : undefined;

    if (demoMode) {
      setDemoTasks((p) => p.filter((t) => t.id !== id));
    } else {
      qc.setQueryData<TasksQueryData>(["tasks"], (prev) => filterOutTask(prev, id));
    }

    setCompletingIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });

    if (!task) return;

    const existing = pendingDeletesRef.current[id];
    if (existing) window.clearTimeout(existing.timerId);

    const timerId = window.setTimeout(() => {
      delete pendingDeletesRef.current[id];
      appendHistory(task, action === "complete" ? "completed" : "deleted");
      if (!demoMode && !id.startsWith("temp-")) {
        deleteMutation.mutate(id);
      }
    }, UNDO_WINDOW_MS);

    pendingDeletesRef.current[id] = { task, index, timerId, action };
    showToast({
      message: action === "complete" ? "Task completed" : "Task deleted",
      kind: "undo",
      durationMs: UNDO_WINDOW_MS,
      onUndo: () => restorePending(id),
    });
  }

  function completeTask(id: string) {
    if (completingIds.has(id)) return;
    setCompletingIds((prev) => new Set(prev).add(id));
    window.setTimeout(() => commitRemoveWithUndo(id, "complete"), 550);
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
    let lastClientY = e.clientY;
    let mode: "pending" | "swipe" | "lift" = "pending";
    let currentDx = 0;

    const initialNodes = Array.from(list.children) as HTMLLIElement[];
    const itemOrder = initialNodes.map((el) => el.getAttribute("data-id") || "");
    const initialCenters = new Map<string, number>();
    const draggedIndex = initialNodes.indexOf(li);
    let currentTargetIndex = draggedIndex;
    const draggedHeight = li.getBoundingClientRect().height;
    let itemGap = 8;

    const firstNode = initialNodes[0];
    const secondNode = initialNodes[1];
    if (firstNode && secondNode) {
      const firstRect = firstNode.getBoundingClientRect();
      const secondRect = secondNode.getBoundingClientRect();
      itemGap = Math.max(0, secondRect.top - firstRect.bottom);
    }

    const startRectTop = li.getBoundingClientRect().top;

    function activateLift() {
      if (mode !== "pending") return;
      mode = "lift";
      setLiftingId(task.id);

      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        try {
          navigator.vibrate(18);
        } catch {
          // ignore
        }
      }

      initialNodes.forEach((node) => {
        const id = node.getAttribute("data-id") || "";
        const r = node.getBoundingClientRect();
        initialCenters.set(id, r.top + r.height / 2);
      });

      list!.classList.add("is-reordering");
      li.classList.add("is-lifted");
      try {
        list!.setPointerCapture(pointerId);
      } catch {
        // ignore
      }
      updateLiftPosition(lastClientY);
    }

    function updateLiftPosition(clientY: number) {
      const dy = clientY - startY;
      li.style.transform = `translate3d(0, ${dy}px, 0) scale(1.03)`;

      const draggedCenter = startRectTop + draggedHeight / 2 + dy;
      const shiftAmount = draggedHeight + itemGap;

      let nextTarget = draggedIndex;
      for (let i = 0; i < initialNodes.length; i++) {
        if (i === draggedIndex) continue;
        const id = itemOrder[i];
        if (!id) continue;
        const center = initialCenters.get(id) ?? 0;
        if (i < draggedIndex && draggedCenter < center) {
          nextTarget = Math.min(nextTarget, i);
        } else if (i > draggedIndex && draggedCenter > center) {
          nextTarget = Math.max(nextTarget, i);
        }
      }

      currentTargetIndex = nextTarget;

      initialNodes.forEach((node, i) => {
        if (i === draggedIndex) return;
        let shift = 0;
        if (draggedIndex < currentTargetIndex && i > draggedIndex && i <= currentTargetIndex) {
          shift = -shiftAmount;
        } else if (
          draggedIndex > currentTargetIndex &&
          i >= currentTargetIndex &&
          i < draggedIndex
        ) {
          shift = shiftAmount;
        }
        node.style.transform = shift ? `translate3d(0, ${shift}px, 0)` : "";
      });
    }

    const holdTimer = window.setTimeout(activateLift, HOLD_DELAY_MS);
    surface.classList.remove("is-snapback");

    function onMove(ev: PointerEvent) {
      if (ev.pointerId !== pointerId) return;
      lastClientY = ev.clientY;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;

      if (mode === "pending") {
        if (Math.abs(dx) > GESTURE_THRESHOLD && Math.abs(dx) > Math.abs(dy)) {
          window.clearTimeout(holdTimer);
          mode = "swipe";
          try {
            list!.setPointerCapture(pointerId);
          } catch {
            // ignore
          }
        } else if (Math.abs(dy) > GESTURE_THRESHOLD) {
          window.clearTimeout(holdTimer);
          cleanup();
          return;
        } else {
          return;
        }
      }

      if (mode === "swipe") {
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
      } else if (mode === "lift") {
        ev.preventDefault();
        updateLiftPosition(ev.clientY);
      }
    }

    function cleanup() {
      window.clearTimeout(holdTimer);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
      try {
        if (list!.hasPointerCapture(pointerId)) list!.releasePointerCapture(pointerId);
      } catch {
        // ignore
      }
    }

    function onEnd(ev: PointerEvent) {
      if (ev.pointerId !== pointerId) return;
      cleanup();

      if (mode === "lift") {
        const moved = currentTargetIndex !== draggedIndex;
        const nextOrder = [...itemOrder];
        if (moved) {
          const [removed] = nextOrder.splice(draggedIndex, 1);
          if (removed !== undefined) {
            nextOrder.splice(currentTargetIndex, 0, removed);
          }
        }

        list!.classList.remove("is-reordering");
        li.classList.remove("is-lifted");
        initialNodes.forEach((node) => {
          node.style.transform = "";
        });
        setLiftingId(null);

        if (moved) {
          if (demoMode) {
            setDemoTasks((prev) => {
              const map = new Map(prev.map((t) => [t.id, t]));
              return nextOrder.map((id) => map.get(id)).filter((t): t is Task => Boolean(t));
            });
          } else {
            reorderMutation.mutate(nextOrder);
          }
        }
      } else if (mode === "swipe") {
        completeBg!.style.opacity = "0";
        deleteBg!.style.opacity = "0";
        completeBg!.classList.remove("is-ready");
        deleteBg!.classList.remove("is-ready");
        surface!.classList.add("is-snapback");
        surface!.style.transform = "translateX(0)";
        if (currentDx >= SWIPE_THRESHOLD) {
          completeTask(task.id);
        } else if (currentDx <= -SWIPE_THRESHOLD) {
          commitRemoveWithUndo(task.id, "delete");
        }
      }
    }

    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
  }

  return (
    <section className={`card task-card${widgetMode ? " widget-task-card" : ""}`} aria-labelledby="tasks-heading">
      <h2 id="tasks-heading" className="sr-only">Tasks</h2>

      <div className="tasks-header">
        <div className="section-title-row">
          <span className="section-title" aria-hidden="true">Tasks</span>
          <span className="section-subtitle">{demoMode ? "Demo" : "Synced"}</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {!widgetMode && <button
            className="btn"
            type="button"
            style={{ padding: "5px 10px", fontSize: 12 }}
            onClick={() => setShowHistory(true)}
          >
            History
          </button>}
          {widgetMode ? (
            <span className="task-widget-count tabular">
              {remainingCount} open
            </span>
          ) : (
            <Odometer count={remainingCount} />
          )}
        </div>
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
          const isLifted = liftingId === task.id;
          return (
            <li
              key={task.id}
              data-id={task.id}
              className={`task${isDone ? " is-done" : ""}${isLifted ? " is-lifted" : ""}${widgetMode ? " is-widget" : ""}`}
              onPointerDown={widgetMode ? undefined : (e) => handlePointerDown(e, task)}
              onContextMenu={(e) => {
                if (liftingId === task.id) e.preventDefault();
              }}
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
                <span className={`task-text${task.completed ? " is-completed" : ""}`}>{task.text}</span>
                {widgetMode && task.completed && (
                  <span className="task-widget-status">Completed</span>
                )}
                <button
                  className={`task-check${task.completed ? " is-checked" : ""}`}
                  type="button"
                  aria-pressed={Boolean(task.completed || isDone)}
                  aria-label={`${task.completed ? "Reopen" : "Complete"} task: ${task.text}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleCompletion(task);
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

      {showHistory && (
        <div
          className="modal-backdrop is-open"
          role="dialog"
          aria-modal="true"
          aria-label="Task History"
          onClick={() => setShowHistory(false)}
        >
          <div className="modal task-history-modal" onClick={(e) => e.stopPropagation()}>
            <h2 className="modal-title">Task History</h2>
            <p className="modal-desc">
              Previously completed and deleted tasks stored on this device.
            </p>

            {history.length === 0 ? (
              <div className="task-empty" style={{ margin: "12px 0" }}>
                No completed or deleted tasks yet.
              </div>
            ) : (
              <ul className="task-history-list">
                {history.map((item) => (
                  <li key={item.id} className="task-history-item">
                    <span className="task-history-text">{item.text}</span>
                    <span className="task-history-meta">
                      <span
                        className={`history-badge ${
                          item.status === "completed" ? "is-completed" : "is-deleted"
                        }`}
                      >
                        {item.status === "completed" ? "Completed" : "Deleted"}
                      </span>
                      <span className="task-history-time tabular">
                        {formatHistoryTime(item.timestamp)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="modal-actions">
              {history.length > 0 && (
                <button
                  className="btn"
                  type="button"
                  onClick={() => {
                    setHistory([]);
                    saveHistory([]);
                  }}
                >
                  Clear History
                </button>
              )}
              <button
                className="btn btn-primary"
                type="button"
                onClick={() => setShowHistory(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}