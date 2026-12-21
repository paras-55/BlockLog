import type { RequestHandler } from "express";
import { hashApiKey, safeCompareHexHashes } from "../utils/apiKey.js";

export interface AuthenticatedApiUser {
  id: string;
  timezone: string;
  apiKeyHash: string;
}

export type FindUserByApiKeyHash = (
  apiKeyHash: string
) => Promise<AuthenticatedApiUser | null>;

export function createApiKeyAuthMiddleware(
  findUserByApiKeyHash: FindUserByApiKeyHash
): RequestHandler {
  return async (req, res, next) => {
    const rawHeader = req.header("x-api-key");
    const apiKey = typeof rawHeader === "string" ? rawHeader.trim() : "";

    if (!apiKey) {
      res.status(401).json({
        error: "Missing x-api-key header",
      });
      return;
    }

    const presentedHash = hashApiKey(apiKey);
    const user = await findUserByApiKeyHash(presentedHash);

    if (!user || !safeCompareHexHashes(presentedHash, user.apiKeyHash)) {
      res.status(401).json({
        error: "Invalid API key",
      });
      return;
    }

    req.apiUser = {
      id: user.id,
      timezone: user.timezone,
    };

    next();
  };
}
