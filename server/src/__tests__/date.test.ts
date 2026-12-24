import { describe, expect, it } from "vitest";
import { addDaysToDateKey, formatDateKey, parseIsoDateKey } from "../utils/date.js";

describe("calendar date keys", () => {
  it("round-trips date-only keys without timezone shifts", () => {
    for (const dateKey of ["2026-01-01", "2026-12-24", "2024-02-29"]) {
      expect(formatDateKey(parseIsoDateKey(dateKey))).toBe(dateKey);
    }
  });

  it("adds calendar days across month and year boundaries", () => {
    expect(addDaysToDateKey("2026-01-01", -1)).toBe("2025-12-31");
    expect(addDaysToDateKey("2024-02-28", 1)).toBe("2024-02-29");
  });
});
