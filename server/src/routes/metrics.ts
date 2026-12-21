import { Router, type RequestHandler } from "express";
import { HttpError } from "../middleware/errorHandler.js";
import { dateKeySchema, dateRangeQuerySchema } from "../schemas/habits.js";
import {
  updateGoalsSchema,
  upsertStepsSchema,
  upsertWeightSchema,
} from "../schemas/metrics.js";
import { formatDateKey, parseIsoDateKey } from "../utils/date.js";

export interface WeightLogRecord {
  id: string;
  date: Date;
  weightKg: number;
  updatedAt: Date;
}

export interface StepLogRecord {
  id: string;
  date: Date;
  steps: number;
  source: string;
  updatedAt: Date;
}

export interface GoalsRecord {
  weightGoalKg: number | null;
  stepsGoal: number | null;
}

export interface GoalsUpdateInput {
  weightGoalKg?: number | null;
  stepsGoal?: number | null;
}

export interface MetricsRouterDeps {
  requireAuth: RequestHandler;
  getMetrics: (
    userId: string,
    range: { from?: Date; to?: Date }
  ) => Promise<{
    weights: WeightLogRecord[];
    steps: StepLogRecord[];
    weightGoalKg: number | null;
    stepsGoal: number | null;
  }>;
  upsertWeight: (
    userId: string,
    date: Date,
    weightKg: number
  ) => Promise<WeightLogRecord>;
  deleteWeight: (userId: string, date: Date) => Promise<boolean>;
  upsertSteps: (
    userId: string,
    date: Date,
    steps: number,
    source: "manual"
  ) => Promise<StepLogRecord>;
  updateGoals: (userId: string, data: GoalsUpdateInput) => Promise<GoalsRecord>;
}

export function createMetricsRouter(deps: MetricsRouterDeps): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.get("/", async (req, res) => {
    const user = req.user;
    if (!user) throw new HttpError(401, "Authentication required");

    const query = dateRangeQuerySchema.parse(req.query);
    const range: { from?: Date; to?: Date } = {};
    if (query.from) range.from = parseIsoDateKey(query.from);
    if (query.to) range.to = parseIsoDateKey(query.to);

    const data = await deps.getMetrics(user.id, range);

    res.status(200).json({
      weights: data.weights.map((entry) => ({
        id: entry.id,
        date: formatDateKey(entry.date),
        weightKg: entry.weightKg,
        updatedAt: entry.updatedAt.toISOString(),
      })),
      steps: data.steps.map((entry) => ({
        id: entry.id,
        date: formatDateKey(entry.date),
        steps: entry.steps,
        source: entry.source,
        updatedAt: entry.updatedAt.toISOString(),
      })),
      weightGoalKg: data.weightGoalKg,
      stepsGoal: data.stepsGoal,
    });
  });

  router.put("/weights/:date", async (req, res) => {
    const user = req.user;
    if (!user) throw new HttpError(401, "Authentication required");

    const dateKey = dateKeySchema.parse(req.params.date);
    const parsed = upsertWeightSchema.parse(req.body);
    const weightKg = Number(parsed.weightKg.toFixed(2));

    const entry = await deps.upsertWeight(user.id, parseIsoDateKey(dateKey), weightKg);
    res.status(200).json({
      weight: {
        id: entry.id,
        date: formatDateKey(entry.date),
        weightKg: entry.weightKg,
        updatedAt: entry.updatedAt.toISOString(),
      },
    });
  });

  router.delete("/weights/:date", async (req, res) => {
    const user = req.user;
    if (!user) throw new HttpError(401, "Authentication required");

    const dateKey = dateKeySchema.parse(req.params.date);
    const deleted = await deps.deleteWeight(user.id, parseIsoDateKey(dateKey));
    if (!deleted) throw new HttpError(404, "Weight log not found");

    res.status(200).json({ deleted: true, date: dateKey });
  });

  router.put("/steps/:date", async (req, res) => {
    const user = req.user;
    if (!user) throw new HttpError(401, "Authentication required");

    const dateKey = dateKeySchema.parse(req.params.date);
    const parsed = upsertStepsSchema.parse(req.body);

    const entry = await deps.upsertSteps(
      user.id,
      parseIsoDateKey(dateKey),
      parsed.steps,
      "manual"
    );
    res.status(200).json({
      step: {
        id: entry.id,
        date: formatDateKey(entry.date),
        steps: entry.steps,
        source: entry.source,
        updatedAt: entry.updatedAt.toISOString(),
      },
    });
  });

  router.patch("/goals", async (req, res) => {
    const user = req.user;
    if (!user) throw new HttpError(401, "Authentication required");

    const parsed = updateGoalsSchema.parse(req.body);
    const updateData: GoalsUpdateInput = {};
    if (parsed.weightGoalKg !== undefined) {
      updateData.weightGoalKg =
        parsed.weightGoalKg === null ? null : Number(parsed.weightGoalKg.toFixed(2));
    }
    if (parsed.stepsGoal !== undefined) {
      updateData.stepsGoal = parsed.stepsGoal;
    }

    const goals = await deps.updateGoals(user.id, updateData);
    res.status(200).json(goals);
  });

  return router;
}
