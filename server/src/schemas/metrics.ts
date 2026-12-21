import { z } from "zod";

export const upsertWeightSchema = z.object({
  weightKg: z
    .number({ message: "weightKg must be a number" })
    .finite("weightKg must be finite")
    .min(20, "weightKg must be >= 20")
    .max(300, "weightKg must be <= 300"),
});

export const upsertStepsSchema = z.object({
  steps: z
    .number({ message: "steps must be an integer" })
    .finite("steps must be finite")
    .int("steps must be an integer")
    .min(0, "steps must be >= 0")
    .max(200_000, "steps must be <= 200000"),
});

export const updateGoalsSchema = z
  .object({
    weightGoalKg: z
      .number({ message: "weightGoalKg must be a number" })
      .finite("weightGoalKg must be finite")
      .min(20, "weightGoalKg must be >= 20")
      .max(300, "weightGoalKg must be <= 300")
      .nullable()
      .optional(),
    stepsGoal: z
      .number({ message: "stepsGoal must be an integer" })
      .finite("stepsGoal must be finite")
      .int("stepsGoal must be an integer")
      .min(500, "stepsGoal must be >= 500")
      .max(100_000, "stepsGoal must be <= 100000")
      .nullable()
      .optional(),
  })
  .refine(
    (data) => data.weightGoalKg !== undefined || data.stepsGoal !== undefined,
    { message: "At least one goal (weightGoalKg, stepsGoal) must be provided" }
  );
