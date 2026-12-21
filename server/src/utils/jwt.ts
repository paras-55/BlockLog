import type { CookieOptions } from "express";
import jwt from "jsonwebtoken";

export const AUTH_COOKIE_NAME = "blocklog_token";
export const AUTH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface JwtUserPayload {
  id: string;
  email: string;
  timezone: string;
}

export function signAuthToken(user: JwtUserPayload, secret: string): string {
  return jwt.sign(
    { email: user.email, timezone: user.timezone },
    secret,
    {
      algorithm: "HS256",
      subject: user.id,
      expiresIn: "7d",
    }
  );
}

export function verifyAuthToken(token: string, secret: string): JwtUserPayload | null {
  try {
    const decoded = jwt.verify(token, secret, { algorithms: ["HS256"] });
    if (typeof decoded === "string") return null;
    if (
      typeof decoded.sub !== "string" ||
      typeof decoded.email !== "string" ||
      typeof decoded.timezone !== "string"
    ) {
      return null;
    }
    return {
      id: decoded.sub,
      email: decoded.email,
      timezone: decoded.timezone,
    };
  } catch {
    return null;
  }
}

export function getAuthCookieOptions(secure: boolean): CookieOptions {
  return {
    httpOnly: true,
    sameSite: secure ? "none" : "lax",
    secure,
    partitioned: secure,
    path: "/",
    maxAge: AUTH_TOKEN_TTL_MS,
  };
}

export function getClearAuthCookieOptions(secure: boolean): CookieOptions {
  return {
    httpOnly: true,
    sameSite: secure ? "none" : "lax",
    secure,
    partitioned: secure,
    path: "/",
  };
}