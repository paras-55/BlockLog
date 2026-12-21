import { z } from "zod";
import { isValidIsoDateKey } from "../utils/date.js";

const stepsCountSchema = z.preprocess(
  (value) => {
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed === "") return Number.NaN;
      return Number(trimmed);
    }
    if (typeof value === "number") {
      return value;
    }
    return Number.NaN;
  },
  z
    .number({ message: "steps must be a valid integer" })
    .finite("steps must be finite")
    .int("steps must be an integer")
    .min(0, "steps must be >= 0")
    .max(200_000, "steps must be <= 200000")
);

export const ingestStepsSchema = z.object({
  steps: stepsCountSchema,
  date: z
    .string()
    .trim()
    .refine(isValidIsoDateKey, {
      message: "date must be a valid YYYY-MM-DD calendar date",
    })
    .optional(),
  source: z.enum(["macrodroid", "manual"]).default("macrodroid"),
});

export type IngestStepsInput = z.infer<typeof ingestStepsSchema>;
