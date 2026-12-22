export interface DayRate {
  dow: number;
  label: string;
  done: number;
  total: number;
  rate: number;
}

export interface HabitCorrelation {
  otherHabitId: string;
  otherHabitName: string;
  deltaPct: number; // positive = more likely when other habit is done
  supportDays: number;
}

export interface HabitAnalytics {
  totalDone: number;
  currentStreak: number;
  bestStreak: number;
  rate30d: number;
  rate90d: number;
  recoveryRatePct: number; // % of misses followed by a completion the next day
  byDow: DayRate[];
  bestDay: DayRate | null;
  worstDay: DayRate | null;
  missRiskPct: number; // 0..100 predicted chance of missing today
  riskLabel: "Low" | "Moderate" | "High";
  topCorrelation: HabitCorrelation | null;
  insights: string[];
}

const DOW_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function shiftDate(base: Date, deltaDays: number): Date {
  const next = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  next.setDate(next.getDate() + deltaDays);
  return next;
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

export function computeHabitAnalytics(
  habitId: string,
  allHabits: { id: string; name: string }[],
  logsMap: Record<string, string[]>,
  today: Date = new Date()
): HabitAnalytics {
  const doneSet = new Set(logsMap[habitId] ?? []);
  const todayKey = toDateKey(today);
  const totalDone = doneSet.size;

  // Current streak
  let currentStreak = 0;
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!doneSet.has(todayKey)) cursor.setDate(cursor.getDate() - 1);
  for (let i = 0; i < 400; i++) {
    const key = toDateKey(cursor);
    if (doneSet.has(key)) {
      currentStreak += 1;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }

  // Best streak + 90-day / 30-day windows + recovery rate
  const windowDays = 90;
  let bestStreak = currentStreak;
  let running = 0;
  let done30 = 0;
  let done90 = 0;
  let misses = 0;
  let recoveries = 0;

  const dowStats: DayRate[] = DOW_LABELS.map((label, dow) => ({
    dow,
    label,
    done: 0,
    total: 0,
    rate: 0,
  }));

  for (let offset = -(windowDays - 1); offset <= 0; offset++) {
    const dt = shiftDate(today, offset);
    const key = toDateKey(dt);
    const isDone = doneSet.has(key);

    if (isDone) {
      running += 1;
      if (running > bestStreak) bestStreak = running;
      done90 += 1;
      if (offset > -30) done30 += 1;
    } else {
      running = 0;
    }

    const dowEntry = dowStats[dt.getDay()];
    if (dowEntry) {
      dowEntry.total += 1;
      if (isDone) dowEntry.done += 1;
    }

    if (offset < 0) {
      const nextKey = toDateKey(shiftDate(today, offset + 1));
      if (!isDone) {
        misses += 1;
        if (doneSet.has(nextKey)) recoveries += 1;
      }
    }
  }

  for (const d of dowStats) {
    d.rate = d.total > 0 ? Math.round((d.done / d.total) * 100) : 0;
  }

  const rate30d = Math.round((done30 / 30) * 100);
  const rate90d = Math.round((done90 / windowDays) * 100);
  const recoveryRatePct = misses > 0 ? Math.round((recoveries / misses) * 100) : 100;

  const activeDows = dowStats.filter((d) => d.total > 0);
  const sortedByRate = [...activeDows].sort((a, b) => b.rate - a.rate);
  const bestDay = sortedByRate[0] ?? null;
  const worstDay = sortedByRate[sortedByRate.length - 1] ?? null;

  // Recent 7-day momentum (excluding today)
  let recent7Done = 0;
  for (let i = 1; i <= 7; i++) {
    if (doneSet.has(toDateKey(shiftDate(today, -i)))) recent7Done += 1;
  }
  const recent7Rate = recent7Done / 7;
  const todayDowRate = (dowStats[today.getDay()]?.rate ?? rate30d) / 100;

  // Logistic miss-risk score for today
  const alreadyDoneToday = doneSet.has(todayKey);
  let missRiskPct = 0;
  if (!alreadyDoneToday) {
    const logit =
      1.1 -
      2.2 * recent7Rate -
      1.4 * todayDowRate -
      0.18 * Math.min(currentStreak, 10);
    missRiskPct = Math.round(Math.max(3, Math.min(97, sigmoid(logit) * 100)));
  }

  const riskLabel: "Low" | "Moderate" | "High" =
    missRiskPct >= 65 ? "High" : missRiskPct >= 35 ? "Moderate" : "Low";

  // Correlation discovery across other habits (last 90 days)
  let topCorrelation: HabitCorrelation | null = null;
  for (const other of allHabits) {
    if (other.id === habitId) continue;
    const otherSet = new Set(logsMap[other.id] ?? []);
    let withOtherTotal = 0;
    let withOtherDone = 0;
    let withoutOtherTotal = 0;
    let withoutOtherDone = 0;

    for (let offset = -(windowDays - 1); offset <= 0; offset++) {
      const key = toDateKey(shiftDate(today, offset));
      const hDone = doneSet.has(key);
      if (otherSet.has(key)) {
        withOtherTotal += 1;
        if (hDone) withOtherDone += 1;
      } else {
        withoutOtherTotal += 1;
        if (hDone) withoutOtherDone += 1;
      }
    }

    if (withOtherTotal >= 3 && withoutOtherTotal >= 3) {
      const deltaPct = Math.round(
        (withOtherDone / withOtherTotal - withoutOtherDone / withoutOtherTotal) * 100
      );
      if (!topCorrelation || Math.abs(deltaPct) > Math.abs(topCorrelation.deltaPct)) {
        topCorrelation = {
          otherHabitId: other.id,
          otherHabitName: other.name,
          deltaPct,
          supportDays: withOtherTotal,
        };
      }
    }
  }

  // Generate crisp, grounded coaching insights
  const insights: string[] = [];
  if (alreadyDoneToday) {
    insights.push("Completed today — momentum is locked in.");
  } else if (riskLabel === "High") {
    insights.push(
      `High miss risk (${missRiskPct}%) today based on recent 7-day pace (${recent7Done}/7) and ${DOW_LABELS[today.getDay()]} history.`
    );
  } else if (riskLabel === "Moderate") {
    insights.push(
      `Moderate miss risk (${missRiskPct}%) today. knock this out early before momentum drops.`
    );
  } else {
    insights.push(
      `Low miss risk (${missRiskPct}%) today — strong ${currentStreak}d streak momentum.`
    );
  }

  if (bestDay && worstDay && bestDay.dow !== worstDay.dow && bestDay.rate - worstDay.rate >= 15) {
    insights.push(
      `Strongest on ${bestDay.label} (${bestDay.rate}%), weakest on ${worstDay.label} (${worstDay.rate}%).`
    );
  }

  if (topCorrelation && Math.abs(topCorrelation.deltaPct) >= 12) {
    const dir = topCorrelation.deltaPct > 0 ? "higher" : "lower";
    insights.push(
      `Completion is ${Math.abs(topCorrelation.deltaPct)}% ${dir} on days you complete "${topCorrelation.otherHabitName}".`
    );
  }

  if (misses >= 3) {
    insights.push(
      recoveryRatePct >= 60
        ? `Strong rebounder: you bounce back the next day ${recoveryRatePct}% of the time after a miss.`
        : `Bounce-back rate is ${recoveryRatePct}%. Focus on never missing two days in a row.`
    );
  }

  return {
    totalDone,
    currentStreak,
    bestStreak,
    rate30d,
    rate90d,
    recoveryRatePct,
    byDow: dowStats,
    bestDay,
    worstDay,
    missRiskPct,
    riskLabel,
    topCorrelation,
    insights,
  };
}