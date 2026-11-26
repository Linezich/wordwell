import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import { AppError } from "../../errors/app-error.ts";

const USE_HOST_PREFIX = process.env.NODE_ENV === "production";
const REFRESH_COOKIE = USE_HOST_PREFIX ? "__Host-wordwell_refresh" : "wordwell_refresh";
const CSRF_COOKIE = USE_HOST_PREFIX ? "__Host-wordwell_csrf" : "wordwell_csrf";
const REFRESH_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const REFRESH_COOKIE_PATH = USE_HOST_PREFIX ? "/" : "/api/auth";
// The frontend must read the double-submit token from app pages (for example,
// /app/today) when it calls /api/auth/refresh or /api/auth/logout.
const CSRF_COOKIE_PATH = "/";

function cookieValue(req: Request, name: string): string | null {
  const prefix = `${name}=`;
  const item = req.headers.cookie?.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  if (!item) return null;
  try {
    return decodeURIComponent(item.slice(prefix.length));
  } catch {
    return null;
  }
}

function cookieAttributes(maxAge: number, path: string): string[] {
  return [
    `Path=${path}`,
    "SameSite=Strict",
    `Max-Age=${maxAge}`,
    ...(process.env.NODE_ENV === "production" ? ["Secure"] : []),
  ];
}

function serializeCookie(name: string, value: string, attributes: string[]) {
  return `${name}=${encodeURIComponent(value)}; ${attributes.join("; ")}`;
}

export function getRefreshCookie(req: Request): string | null {
  return cookieValue(req, REFRESH_COOKIE);
}

export function setAuthCookies(res: Response, refreshToken: string, csrfToken = randomBytes(32).toString("hex")) {
  const cookies = [
    serializeCookie(REFRESH_COOKIE, refreshToken, ["HttpOnly", ...cookieAttributes(REFRESH_MAX_AGE_SECONDS, REFRESH_COOKIE_PATH)]),
    serializeCookie(CSRF_COOKIE, csrfToken, cookieAttributes(REFRESH_MAX_AGE_SECONDS, CSRF_COOKIE_PATH)),
  ];
  // Remove the old development CSRF cookie after moving it from /api/auth to
  // /. Otherwise browsers can send two same-name cookies with different paths.
  if (!USE_HOST_PREFIX) {
    cookies.push(serializeCookie(CSRF_COOKIE, "", cookieAttributes(0, "/api/auth")));
  }
  res.append("Set-Cookie", cookies);
}

export function clearAuthCookies(res: Response) {
  const cookies = [
    serializeCookie(REFRESH_COOKIE, "", ["HttpOnly", ...cookieAttributes(0, REFRESH_COOKIE_PATH)]),
    serializeCookie(CSRF_COOKIE, "", cookieAttributes(0, CSRF_COOKIE_PATH)),
  ];
  if (!USE_HOST_PREFIX) {
    cookies.push(serializeCookie(CSRF_COOKIE, "", cookieAttributes(0, "/api/auth")));
  }
  res.append("Set-Cookie", cookies);
}

export function requireCookieCsrf(req: Request): void {
  const cookieToken = cookieValue(req, CSRF_COOKIE);
  const headerToken = req.get("x-csrf-token");
  if (!cookieToken || !headerToken) throw new AppError(403, "CSRF validation failed");

  const cookieBytes = Buffer.from(cookieToken);
  const headerBytes = Buffer.from(headerToken);
  if (cookieBytes.length !== headerBytes.length || !timingSafeEqual(cookieBytes, headerBytes)) {
    throw new AppError(403, "CSRF validation failed");
  }
}
