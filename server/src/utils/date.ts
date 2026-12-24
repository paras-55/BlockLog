const ISO_DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDateKey(value: string): boolean {
  if (!ISO_DATE_KEY_RE.test(value)) return false;
  const parts = value.split("-");
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function parseIsoDateKey(dateKey: string): Date {
  if (!isValidIsoDateKey(dateKey)) {
    throw new Error(`Invalid calendar date key: ${dateKey}`);
  }
  const parts = dateKey.split("-");
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  return new Date(Date.UTC(year, month - 1, day));
}

export function formatDateKey(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const date = parseIsoDateKey(dateKey);
  date.setUTCDate(date.getUTCDate() + days);
  return formatDateKey(date);
}

export function getTodayDateKeyInTimeZone(timeZone: string, now: Date = new Date()): string {
  let resolvedTimeZone = "UTC";
  try {
    Intl.DateTimeFormat("en-CA", { timeZone });
    resolvedTimeZone = timeZone;
  } catch {
    resolvedTimeZone = "UTC";
  }

  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: resolvedTimeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value ?? String(now.getUTCFullYear());
  const month = parts.find((p) => p.type === "month")?.value ?? String(now.getUTCMonth() + 1).padStart(2, "0");
  const day = parts.find((p) => p.type === "day")?.value ?? String(now.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getMonthBoundsInTimeZone(
  timeZone: string,
  now: Date = new Date()
): { from: string; to: string } {
  const today = getTodayDateKeyInTimeZone(timeZone, now);
  const parts = today.split("-");
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, "0");
  return {
    from: `${year}-${mm}-01`,
    to: `${year}-${mm}-${String(lastDay).padStart(2, "0")}`,
  };
}

