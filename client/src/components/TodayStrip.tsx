import type { Habit } from "./HabitMatrix";

const MILESTONES = [100, 60, 30, 14, 7] as const;

export function getMilestoneBadge(streak: number): string | null {
  for (const m of MILESTONES) {
    if (streak >= m) return `${m}d`;
  }
  return null;
}

export default function TodayStrip({
  habits,
  logsMap,
  todayKey,
  onToggle,
}: {
  habits: Habit[];
  logsMap: Record<string, string[]>;
  todayKey: string;
  onToggle: (id: string, date: string, currentlyDone: boolean) => void;
}) {
  if (habits.length === 0) return null;

  const doneCount = habits.filter((h) => (logsMap[h.id] ?? []).includes(todayKey)).length;
  const pct = Math.round((doneCount / habits.length) * 100);

  return (
    <div className="today-strip" aria-label="Today's quick check-in">
      <div className="today-strip-head">
        <div className="today-strip-title-row">
          <span className="today-strip-title">Today</span>
          <span className="today-strip-count tabular">
            {doneCount}/{habits.length}
          </span>
        </div>
        <div className="today-strip-bar" aria-hidden="true">
          <span className="today-strip-fill" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="today-strip-pills">
        {habits.map((habit) => {
          const isTemp = habit.id.startsWith("temp-");
          const isDone = (logsMap[habit.id] ?? []).includes(todayKey);
          return (
            <button
              key={habit.id}
              type="button"
              className={`today-pill${isDone ? " is-done" : ""}`}
              aria-pressed={isDone}
              disabled={isTemp}
              onClick={() => onToggle(habit.id, todayKey, isDone)}
            >
              <span className="today-pill-dot" aria-hidden="true">
                {isDone && (
                  <svg viewBox="0 0 24 24">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                )}
              </span>
              <span className="today-pill-label">{habit.name}</span>
            </button>
          );
        })}import type { Habit } from "./HabitMatrix";

const MILESTONES = [100, 60, 30, 14, 7] as const;

export function getMilestoneBadge(streak: number): string | null {
  for (const m of MILESTONES) {
    if (streak >= m) return `${m}d`;
  }
  return null;
}

export default function TodayStrip({
  habits,
  logsMap,
  todayKey,
  onToggle,
}: {
  habits: Habit[];
  logsMap: Record<string, string[]>;
  todayKey: string;
  onToggle: (id: string, date: string, currentlyDone: boolean) => void;
}) {
  if (habits.length === 0) return null;

  const doneCount = habits.filter((h) => (logsMap[h.id] ?? []).includes(todayKey)).length;
  const pct = Math.round((doneCount / habits.length) * 100);

  return (
    <div className="today-strip" aria-label="Today's quick check-in">
      <div className="today-strip-head">
        <div className="today-strip-title-row">
          <span className="today-strip-title">Today</span>
          <span className="today-strip-count tabular">
            {doneCount}/{habits.length}
          </span>
        </div>
        <div className="today-strip-bar" aria-hidden="true">
          <span className="today-strip-fill" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="today-strip-pills">
        {habits.map((habit) => {
          const isTemp = habit.id.startsWith("temp-");
          const isDone = (logsMap[habit.id] ?? []).includes(todayKey);
          return (
            <button
              key={habit.id}
              type="button"
              className={`today-pill${isDone ? " is-done" : ""}`}
              aria-pressed={isDone}
              disabled={isTemp}
              onClick={() => onToggle(habit.id, todayKey, isDone)}
            >
              <span className="today-pill-dot" aria-hidden="true">
                {isDone && (
                  <svg viewBox="0 0 24 24">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                )}
              </span>
              <span className="today-pill-label">{habit.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
      </div>
    </div>
  );
}