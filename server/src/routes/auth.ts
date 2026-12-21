import bcrypt from "bcrypt";
import { Router } from "express";
import { createJwtAuthMiddleware } from "../middleware/authJwt.js";
import { HttpError } from "../middleware/errorHandler.js";
import { loginSchema, registerSchema } from "../schemas/auth.js";
import { generateApiKey } from "../utils/apiKey.js";
import {
  AUTH_COOKIE_NAME,
  getAuthCookieOptions,
  getClearAuthCookieOptions,
  signAuthToken,
} from "../utils/jwt.js";

const BCRYPT_ROUNDS = 10;

export interface SafeUserProfile {
  id: string;
  email: string;
  name: string | null;
  timezone: string;
  apiKeyPrefix: string | null;
  weightGoalKg: number | null;
  stepsGoal: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthUserRecord extends SafeUserProfile {
  passwordHash: string | null;
}

export interface AuthRouterDeps {
  getJwtSecret: () => string | undefined;
  cookieSecure: boolean;
  findUserByEmail: (email: string) => Promise<AuthUserRecord | null>;
  findUserById: (id: string) => Promise<SafeUserProfile | null>;
  createUser: (data: {
    email: string;
    passwordHash: string;
    name: string | null;
    timezone: string;
  }) => Promise<SafeUserProfile>;
  updateApiKey: (
    userId: string,
    data: { apiKeyHash: string; apiKeyPrefix: string }
  ) => Promise<void>;
}

function serializeUser(user: SafeUserProfile) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    timezone: user.timezone,
    apiKeyPrefix: user.apiKeyPrefix,
    weightGoalKg: user.weightGoalKg,
    stepsGoal: user.stepsGoal,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

function requireSecret(getJwtSecret: () => string | undefined): string {
  const secret = getJwtSecret();
  if (!secret) {
    throw new HttpError(500, "JWT secret is not configured");
  }
  return secret;
}

export function createAuthRouter(deps: AuthRouterDeps): Router {
  const router = Router();
  const requireJwt = createJwtAuthMiddleware(deps.getJwtSecret);

  router.post("/register", async (req, res) => {
    const parsed = registerSchema.parse(req.body);
    const existing = await deps.findUserByEmail(parsed.email);
    if (existing) {
      throw new HttpError(409, "An account with this email already exists");
    }

    const passwordHash = await bcrypt.hash(parsed.password, BCRYPT_ROUNDS);
    const user = await deps.createUser({
      email: parsed.email,
      passwordHash,
      name: parsed.name ?? null,
      timezone: parsed.timezone,
    });

    const token = signAuthToken(
      { id: user.id, email: user.email, timezone: user.timezone },
      requireSecret(deps.getJwtSecret)
    );
    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions(deps.cookieSecure));
    res.status(201).json({ user: serializeUser(user) });
  });

  router.post("/login", async (req, res) => {
    const parsed = loginSchema.parse(req.body);
    const user = await deps.findUserByEmail(parsed.email);

    if (!user || !user.passwordHash) {
      throw new HttpError(401, "Invalid email or password");
    }

    const matches = await bcrypt.compare(parsed.password, user.passwordHash);
    if (!matches) {
      throw new HttpError(401, "Invalid email or password");
    }

    const token = signAuthToken(
      { id: user.id, email: user.email, timezone: user.timezone },
      requireSecret(deps.getJwtSecret)
    );
    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions(deps.cookieSecure));
    res.status(200).json({ user: serializeUser(user) });
  });

  router.post("/logout", (_req, res) => {
    res.clearCookie(AUTH_COOKIE_NAME, getClearAuthCookieOptions(deps.cookieSecure));
    res.status(200).json({ ok: true });
  });

  router.get("/me", requireJwt, async (req, res) => {
    const sessionUser = req.user;
    if (!sessionUser) {
      throw new HttpError(401, "Authentication required");
    }

    const user = await deps.findUserById(sessionUser.id);
    if (!user) {
      throw new HttpError(401, "User account no longer exists");
    }

    res.status(200).json({ user: serializeUser(user) });
  });

  router.post("/api-key", requireJwt, async (req, res) => {
    const sessionUser = req.user;
    if (!sessionUser) {
      throw new HttpError(401, "Authentication required");
    }

    const { rawKey, hash, prefix } = generateApiKey();
    await deps.updateApiKey(sessionUser.id, {
      apiKeyHash: hash,
      apiKeyPrefix: prefix,
    });

    res.status(200).json({
      apiKey: rawKey,
      apiKeyPrefix: prefix,
    });
  });

  return router;
}
