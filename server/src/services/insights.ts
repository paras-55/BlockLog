import { addDaysToDateKey } from "../utils/date.js";

export interface InsightHabit {
  id: string;
  name: string;
  createdDate: string;
  logDates: string[];
}

export interface InsightMetric {
  date: string;
  value: number;
}

export interface InsightsInput {
  today: string;
  habits: InsightHabit[];
  screenTime: InsightMetric[];
  steps: InsightMetric[];
}

export interface ConsistencySummary {
  days: 7 | 30 | 90;
  consistencyRate: number | null;
  averageScreenTimeMinutes: number | null;
  averageSteps: number | null;
}

export interface MetricAnomaly {
  metric: "screenTime" | "steps";
  date: string;
  value: number;
  baselineAverage: number;
  deviationPercent: number;
  zScore: number;
  direction: "spike" | "drop";
}

export interface HabitRisk {
  habitId: string;
  habitName: string;
  riskScore: number;
  recentMissRate: number;
  weekdayMissRate: number | null;
  currentStreak: number;
}

export interface HabitCorrelation {
  metric: "screenTime" | "steps";
  coefficient: number;
  sampleSize: number;
  direction: "positive" | "negative";
  summary: string;
}

export interface WeeklyInsights {
  asOfDate: string;
  consistency: ConsistencySummary[];
  anomalies: MetricAnomaly[];
  atRiskHabits: HabitRisk[];
  correlations: HabitCorrelation[];
  hasEnoughData: boolean;
}

function dateOffset(dateKey: string, offset: number): string {
  return addDaysToDateKey(dateKey, offset);
}

function dateRangeEndingAt(today: string, days: number): string[] {
  return Array.from({ length: days }, (_, index) => dateOffset(today, index - days + 1));
}

function average(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function habitConsistencyRate(habits: InsightHabit[], dateKeys: string[]): number | null {
  if (!habits.length) return null;
  let expected = 0;
  let completed = 0;
  const completedByHabit = new Map(
    habits.map((habit) => [habit.id, new Set(habit.logDates)])
  );

  for (const date of dateKeys) {
    for (const habit of habits) {
      if (date < habit.createdDate) continue;
      expected += 1;
      if (completedByHabit.get(habit.id)?.has(date)) completed += 1;
    }
  }

  return expected ? Number(((completed / expected) * 100).toFixed(1)) : null;
}

function averageMetric(
  entries: InsightMetric[],
  dateKeys: string[],
  metric: "screenTime" | "steps"
): number | null {
  const inRange = entries
    .filter(
      (entry) =>
        entry.date >= (dateKeys[0] ?? "") &&
        entry.date <= (dateKeys[dateKeys.length - 1] ?? "") &&
        Number.isFinite(entry.value) &&
        entry.value >= 0
    )
    .map((entry) => entry.value);
  const result = average(inRange);
  if (result === null) return null;
  return metric === "steps" ? Math.round(result) : Number(result.toFixed(1));
}

function calculateAnomalies(
  metric: MetricAnomaly["metric"],
  entries: InsightMetric[]
): MetricAnomaly[] {
  const sorted = entries
    .filter((entry) => Number.isFinite(entry.value) && entry.value >= 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted[sorted.length - 1];
  if (!latest) return [];

  const baseline = sorted
    .filter((entry) => entry.date < latest.date && entry.date >= dateOffset(latest.date, -14))
    .map((entry) => entry.value);
  if (baseline.length < 7) return [];

  const baselineAverage = average(baseline);
  if (baselineAverage === null) return [];
  const variance =
    baseline.reduce((sum, value) => sum + (value - baselineAverage) ** 2, 0) / baseline.length;
  const standardDeviation = Math.sqrt(variance);
  const difference = latest.value - baselineAverage;
  const zScore =
    standardDeviation === 0
      ? difference === 0
        ? 0
        : Math.sign(difference) * 10
      : Math.max(-10, Math.min(10, difference / standardDeviation));
  const deviationPercent =
    baselineAverage === 0
      ? latest.value === 0
        ? 0
        : 100
      : ((latest.value - baselineAverage) / baselineAverage) * 100;

  if (Math.abs(zScore) < 2 && Math.abs(deviationPercent) < 35) return [];
  return [
    {
      metric,
      date: latest.date,
      value: latest.value,
      baselineAverage: Number(baselineAverage.toFixed(1)),
      deviationPercent: Number(deviationPercent.toFixed(1)),
      zScore: Number(zScore.toFixed(2)),
      direction: difference >= 0 ? "spike" : "drop",
    },
  ];
}

function pearsonCorrelation(pairs: Array<{ x: number; y: number }>): number | null {
  if (pairs.length < 14) return null;
  const meanX = average(pairs.map((pair) => pair.x));
  const meanY = average(pairs.map((pair) => pair.y));
  if (meanX === null || meanY === null) return null;
  let covariance = 0;
  let varianceX = 0;
  let varianceY = 0;
  for (const pair of pairs) {
    const dx = pair.x - meanX;
    const dy = pair.y - meanY;
    covariance += dx * dy;
    varianceX += dx ** 2;
    varianceY += dy ** 2;
  }
  const denominator = Math.sqrt(varianceX * varianceY);
  return denominator === 0 ? null : covariance / denominator;
}

function calculateCorrelations(
  today: string,
  habits: InsightHabit[],
  screenTime: InsightMetric[],
  steps: InsightMetric[]
): HabitCorrelation[] {
  const dates = dateRangeEndingAt(today, 90);
  const completionRateByDate = new Map<string, number>();
  for (const date of dates) {
    const eligibleHabits = habits.filter((habit) => habit.createdDate <= date);
    if (!eligibleHabits.length) continue;
    const completed = eligibleHabits.filter((habit) => habit.logDates.includes(date)).length;
    completionRateByDate.set(date, completed / eligibleHabits.length);
  }

  const results: HabitCorrelation[] = [];
  for (const [metric, entries] of [
    ["screenTime", screenTime],
    ["steps", steps],
  ] as const) {
    const valuesByDate = new Map(
      entries
        .filter((entry) => Number.isFinite(entry.value) && entry.value >= 0)
        .map((entry) => [entry.date, entry.value])
    );
    const pairs: Array<{ x: number; y: number }> = [];
    for (const [date, completionRate] of completionRateByDate) {
      const value = valuesByDate.get(date);
      if (value !== undefined) pairs.push({ x: value, y: completionRate });
    }

    const coefficient = pearsonCorrelation(pairs);
    if (coefficient === null || Math.abs(coefficient) < 0.45) continue;
    const direction = coefficient > 0 ? "positive" : "negative";
    const metricLabel = metric === "screenTime" ? "screen time" : "steps";
    results.push({
      metric,
      coefficient: Number(coefficient.toFixed(2)),
      sampleSize: pairs.length,
      direction,
      summary: `${direction === "positive" ? "Higher" : "Lower"} ${metricLabel} has coincided with higher habit completion across ${pairs.length} days.`,
    });
  }

  return results.sort((a, b) => Math.abs(b.coefficient) - Math.abs(a.coefficient));
}

function calculateHabitRisks(today: string, habits: InsightHabit[]): HabitRisk[] {
  const recentDates = dateRangeEndingAt(today, 7);
  const weekdayHistory = dateRangeEndingAt(today, 28).slice(0, -1);
  const todayWeekday = new Date(`${today}T00:00:00.000Z`).getUTCDay();

  return habits
    .map((habit) => {
      const completedDates = new Set(habit.logDates);
      const expectedRecent = recentDates.filter((date) => date >= habit.createdDate);
      const recentCompleted = expectedRecent.filter((date) => completedDates.has(date)).length;
      const recentMissRate = expectedRecent.length
        ? 1 - recentCompleted / expectedRecent.length
        : 0;

      const matchingWeekdays = weekdayHistory.filter(
        (date) =>
          date >= habit.createdDate &&
          new Date(`${date}T00:00:00.000Z`).getUTCDay() === todayWeekday
      );
      const weekdayMissRate = matchingWeekdays.length
        ? 1 -
          matchingWeekdays.filter((date) => completedDates.has(date)).length /
            matchingWeekdays.length
        : null;

      let streakStart = today;
      if (!completedDates.has(today)) streakStart = dateOffset(today, -1);
      let currentStreak = 0;
      for (let offset = 0; ; offset += 1) {
        const date = dateOffset(streakStart, -offset);
        if (date < habit.createdDate || !completedDates.has(date)) break;
        currentStreak += 1;
      }

      const momentumRisk = currentStreak === 0 ? 20 : Math.max(0, 12 - Math.min(currentStreak, 6) * 2);
      const riskScore = Math.max(
        0,
        Math.min(
          100,
          Math.round(
            recentMissRate * 55 + (weekdayMissRate ?? recentMissRate) * 25 + momentumRisk
          )
        )
      );
      return {
        habitId: habit.id,
        habitName: habit.name,
        riskScore,
        recentMissRate: Number((recentMissRate * 100).toFixed(1)),
        weekdayMissRate:
          weekdayMissRate === null ? null : Number((weekdayMissRate * 100).toFixed(1)),
        currentStreak,
      };
    })
    .sort((a, b) => b.riskScore - a.riskScore);
}

export function calculateWeeklyInsights(input: InsightsInput): WeeklyInsights {
  const periods = [7, 30, 90] as const;
  const consistency = periods.map((days) => {
    const dateKeys = dateRangeEndingAt(input.today, days);
    return {
      days,
      consistencyRate: habitConsistencyRate(input.habits, dateKeys),
      averageScreenTimeMinutes: averageMetric(input.screenTime, dateKeys, "screenTime"),
      averageSteps: averageMetric(input.steps, dateKeys, "steps"),
    };
  });
  const anomalies = [
    ...calculateAnomalies("screenTime", input.screenTime),
    ...calculateAnomalies("steps", input.steps),
  ];

  return {
    asOfDate: input.today,
    consistency,
    anomalies,
    atRiskHabits: calculateHabitRisks(input.today, input.habits),
    correlations: calculateCorrelations(input.today, input.habits, input.screenTime, input.steps),
    hasEnoughData:
      input.habits.length > 0 ||
      input.screenTime.length > 0 ||
      input.steps.length > 0,
  };
}
