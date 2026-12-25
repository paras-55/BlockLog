export interface BackupHabit {
  id: string;
  name: string;
  sortOrder: number;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  logs: { id: string; date: string; completed: boolean; createdAt: string }[];
}

export interface BackupTask {
  id: string;
  text: string;
  sortOrder: number;
  completed: boolean;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BackupPayload {
  version: 1;
  exportedAt: string;
  user: { id: string; email: string; timezone: string; createdAt: string; updatedAt: string };
  goals: { weightGoalKg: number | null; stepsGoal: number | null };
  habits: BackupHabit[];
  tasks: BackupTask[];
  weights: {
    id: string;
    date: string;
    weightKg: number;
    createdAt: string;
    updatedAt: string;
  }[];
  steps: {
    id: string;
    date: string;
    steps: number;
    source: string;
    createdAt: string;
    updatedAt: string;
  }[];
  screenTime: { date: string; minutes: number }[];
}

function escapeCsv(value: string | number): string {
  let text = String(value);
  if (typeof value === "string" && /^[\t\r ]*[=+\-@]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function formatBackupJson(payload: BackupPayload): string {
  return JSON.stringify(payload, null, 2);
}

export function formatBackupCsv(payload: BackupPayload): string {
  const dateSet = new Set<string>();
  const weightByDate = new Map(payload.weights.map((entry) => [entry.date, entry.weightKg]));
  const stepsByDate = new Map(payload.steps.map((entry) => [entry.date, entry.steps]));
  const screenTimeByDate = new Map(payload.screenTime.map((entry) => [entry.date, entry.minutes]));
  const habitsByDate = payload.habits.map((habit) => {
    const logs = new Map(habit.logs.map((log) => [log.date, log.completed]));
    logs.forEach((_completed, date) => dateSet.add(date));
    return { name: `habit: ${habit.name}`, logs };
  });

  payload.weights.forEach((entry) => dateSet.add(entry.date));
  payload.steps.forEach((entry) => dateSet.add(entry.date));
  payload.screenTime.forEach((entry) => dateSet.add(entry.date));

  const headers = [
    "date",
    "weight_kg",
    "steps",
    "screen_time_minutes",
    ...habitsByDate.map((habit) => habit.name),
  ];
  const rows = Array.from(dateSet)
    .sort((a, b) => a.localeCompare(b))
    .map((date) => [
      date,
      weightByDate.get(date) ?? "",
      stepsByDate.get(date) ?? "",
      screenTimeByDate.get(date) ?? "",
      ...habitsByDate.map((habit) =>
        habit.logs.has(date) ? (habit.logs.get(date) ? 1 : 0) : ""
      ),
    ]);

  return [headers, ...rows].map((row) => row.map(escapeCsv).join(",")).join("\n");
}
