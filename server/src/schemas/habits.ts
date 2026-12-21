import { z } from "zod";
import { isValidIsoDateKey } from "../utils/date.js";

export const dateKeySchema = z
  .string()
  .trim()
  .refine(isValidIsoDateKey, {
    message: "date must be a valid YYYY-MM-DD calendar date",
  });

export const dateRangeQuerySchema = z
  .object({
    from: dateKeySchema.optional(),
    to: dateKeySchema.optional(),
  })
  .refine(
    (q) => !(q.from && q.to && q.from > q.to),
    { message: "from date must be on or before to date" }
  );

export const createHabitSchema = z.object({
  name: z.string().trim().min(1, "Habit name is required").max(48, "Habit name must be <= 48 characters"),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
});

export const updateHabitSchema = z
  .object({
    name: z.string().trim().min(1, "Habit name cannot be empty").max(48, "Habit name must be <= 48 characters").optional(),
    sortOrder: z.number().int().min(0).max(10_000).optional(),
    archived: z.boolean().optional(),
  })
  .refine(
    (data) => data.name !== undefined || data.sortOrder !== undefined || data.archived !== undefined,
    { message: "At least one field (name, sortOrder, archived) must be provided" }
  );

export const toggleHabitLogSchema = z.object({
  completed: z.boolean().optional(),
});
