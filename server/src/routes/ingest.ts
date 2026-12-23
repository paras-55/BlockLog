import { Router } from "express";
import { z } from "zod";
import {
  createApiKeyAuthMiddleware,
  type FindUserByApiKeyHash,
} from "../middleware/authApiKey.js";
import { HttpError } from "../middleware/errorHandler.js";
import { dateKeySchema } from "../schemas/habits.js";
import { ingestStepsSchema } from "../schemas/ingest.js";
import {
  formatDateKey,
  getTodayDateKeyInTimeZone,
  parseIsoDateKey,
} from "../utils/date.js";

const ingestScreenTimeSchema = z.object({
  date: dateKeySchema.optional(),
  minutes: z.coerce
    .number({ message: "minutes must be an integer" })
    .finite("minutes must be finite")
    .int("minutes must be an integer")
    .min(0, "minutes must be >= 0")
    .max(1440, "minutes must be <= 1440"),
});

export interface UpsertStepLogParams {
  userId: string;
  date: Date;
  steps: number;
  source: "macrodroid" | "manual";
}

export interface UpsertedStepLog {
  id: string;
  date: Date;
  steps: number;
  source: string;
  updatedAt: Date;
}

export interface UpsertScreenTimeLogParams {
  userId: string;
  date: Date;
  minutes: number;
}

export interface UpsertedScreenTimeLog {
  date: Date;
  minutes: number;
}

export interface IngestRouterDeps {
  findUserByApiKeyHash: FindUserByApiKeyHash;
  upsertStepLog: (params: UpsertStepLogParams) => Promise<UpsertedStepLog>;
  upsertScreenTimeLog: (
    params: UpsertScreenTimeLogParams
  ) => Promise<UpsertedScreenTimeLog>;
}

export function createIngestRouter(deps: IngestRouterDeps): Router {
  const router = Router();
  const requireApiKey = createApiKeyAuthMiddleware(deps.findUserByApiKeyHash);

  router.post("/steps", requireApiKey, async (req, res) => {
    const apiUser = req.apiUser;
    if (!apiUser) {
      throw new HttpError(401, "Unauthorized");
    }

    const parsed = ingestStepsSchema.parse(req.body);
    const dateKey = parsed.date ?? getTodayDateKeyInTimeZone(apiUser.timezone);
    const date = parseIsoDateKey(dateKey);

    const saved = await deps.upsertStepLog({
      userId: apiUser.id,
      date,
      steps: parsed.steps,
      source: parsed.source,
    });

    res.status(200).json({
      id: saved.id,
      date: formatDateKey(saved.date),
      steps: saved.steps,
      source: saved.source,
      updatedAt: saved.updatedAt.toISOString(),
    });
  });

  router.post("/screentime", requireApiKey, async (req, res) => {
    const apiUser = req.apiUser;
    if (!apiUser) {
      throw new HttpError(401, "Unauthorized");
    }

    const parsed = ingestScreenTimeSchema.parse(req.body);
    const dateKey = parsed.date ?? getTodayDateKeyInTimeZone(apiUser.timezone);
    const date = parseIsoDateKey(dateKey);

    const saved = await deps.upsertScreenTimeLog({
      userId: apiUser.id,
      date,
      minutes: parsed.minutes,
    });

    res.status(200).json({
      date: formatDateKey(saved.date),
      minutes: saved.minutes,
    });
  });

  return router;
}