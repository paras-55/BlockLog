import type { RequestHandler } from "express";
import { AUTH_COOKIE_NAME, verifyAuthToken } from "../utils/jwt.js";

export function createJwtAuthMiddleware(getJwtSecret: () => string | undefined): RequestHandler {
  return (req, res, next) => {
    const cookies: Record<string, unknown> =
      req.cookies && typeof req.cookies === "object" ? req.cookies : {};
    const rawToken = cookies[AUTH_COOKIE_NAME];

    if (typeof rawToken !== "string" || rawToken.trim().length === 0) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }

    const secret = getJwtSecret();
    if (!secret) {
      res.status(500).json({ error: "JWT secret is not configured" });
      return;
    }

    const user = verifyAuthToken(rawToken, secret);
    if (!user) {
      res.status(401).json({ error: "Invalid or expired session" });
      return;
    }

    req.user = user;
    next();
  };
}
