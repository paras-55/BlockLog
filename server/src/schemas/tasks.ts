import { z } from "zod";

export const createTaskSchema = z.object({
  text: z.string().trim().min(1, "Task text is required").max(120, "Task text must be <= 120 characters"),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
});

export const updateTaskSchema = z
  .object({
    text: z.string().trim().min(1, "Task text cannot be empty").max(120, "Task text must be <= 120 characters").optional(),
    completed: z.boolean().optional(),
  })
  .refine(
    (data) => data.text !== undefined || data.completed !== undefined,
    { message: "At least one field (text, completed) must be provided" }
  );

export const reorderTasksSchema = z.object({
  orderedIds: z
    .array(z.string().trim().min(1))
    .min(1, "orderedIds must not be empty")
    .refine(
      (ids) => new Set(ids).size === ids.length,
      { message: "orderedIds must not contain duplicates" }
    ),
});
