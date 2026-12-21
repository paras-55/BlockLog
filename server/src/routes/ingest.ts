import { Router } from "express";
import {
  createApiKeyAuthMiddleware,
  type FindUserByApiKeyHash,
} from "../middleware/authApiKey.js";
import { HttpError } from "../middleware/errorHandler.js";
import { ingestStepsSchema } from "../schemas/ingest.js";
import {
  formatDateKey,
  getTodayDateKeyInTimeZone,
  parseIsoDateKey,
} from "../utils/date.js";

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

export interface IngestRouterDeps {
  findUserByApiKeyHash: FindUserByApiKeyHash;
  upsertStepLog: (params: UpsertStepLogParams) => Promise<UpsertedStepLog>;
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

  return router;
}
