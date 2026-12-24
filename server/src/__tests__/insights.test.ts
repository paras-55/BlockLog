import { describe, expect, it } from "vitest";
import { calculateWeeklyInsights } from "../services/insights.js";

function dateOffset(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

describe("weekly insights", () => {
  it("returns empty periods without fabricating data", () => {
    const result = calculateWeeklyInsights({
      today: "2026-12-24",
      habits: [],
      screenTime: [],
      steps: [],
    });

    expect(result.consistency).toEqual([
      { days: 7, consistencyRate: null, averageScreenTimeMinutes: null, averageSteps: null },
      { days: 30, consistencyRate: null, averageScreenTimeMinutes: null, averageSteps: null },
      { days: 90, consistencyRate: null, averageScreenTimeMinutes: null, averageSteps: null },
    ]);
    expect(result.hasEnoughData).toBe(false);
    expect(result.anomalies).toEqual([]);
    expect(result.correlations).toEqual([]);
  });

  it("calculates consistency and flags metric spikes against a 14-day baseline", () => {
    const today = "2026-12-24";
    const dates = Array.from({ length: 15 }, (_, index) => dateOffset(today, index - 14));
    const logs = dates.slice(0, 7);
    const result = calculateWeeklyInsights({
      today,
      habits: [{ id: "habit-1", name: "Read", createdDate: dates[0]!, logDates: logs }],
      screenTime: dates.map((date, index) => ({
        date,
        value: index === 14 ? 240 : 120,
      })),
      steps: dates.map((date) => ({ date, value: 5000 })),
    });

    expect(result.consistency[0]?.consistencyRate).toBe(0);
    expect(result.consistency[2]?.consistencyRate).toBeCloseTo((7 / 15) * 100, 1);
    expect(result.anomalies).toEqual([
      expect.objectContaining({
        metric: "screenTime",
        date: today,
        direction: "spike",
        deviationPercent: 100,
      }),
    ]);
  });

  it("produces bounded habit risk scores and requires enough paired days for correlations", () => {
    const today = "2026-12-24";
    const dates = Array.from({ length: 30 }, (_, index) => dateOffset(today, index - 29));
    const result = calculateWeeklyInsights({
      today,
      habits: [
        {
          id: "habit-1",
          name: "Walk",
          createdDate: dates[0]!,
          logDates: dates.filter((_, index) => index % 2 === 0),
        },
      ],
      screenTime: dates.map((date, index) => ({
        date,
        value: index % 2 === 0 ? 200 : 60,
      })),
      steps: dates.map((date, index) => ({
        date,
        value: index % 2 === 0 ? 10000 : 2000,
      })),
    });

    expect(result.atRiskHabits).toHaveLength(1);
    expect(result.atRiskHabits[0]?.riskScore).toBeGreaterThanOrEqual(0);
    expect(result.atRiskHabits[0]?.riskScore).toBeLessThanOrEqual(100);
    expect(result.correlations).toHaveLength(2);
    expect(result.correlations[0]?.coefficient).toBe(1);
    expect(result.correlations[0]?.sampleSize).toBe(30);
  });
});
