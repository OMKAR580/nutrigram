import { env } from "../config/env.js";

export const SESSION_COOKIE_NAME = "nutrigram_session";
export const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Build cookie options for setting the 7-day HTTP-only session cookie.
 */
export function getSessionCookieOptions({ nodeEnv = env.nodeEnv } = {}) {
  return {
    httpOnly: true,
    secure: nodeEnv === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_MS,
  };
}

/**
 * Build matching cookie options for clearing the session cookie.
 */
export function getClearSessionCookieOptions({ nodeEnv = env.nodeEnv } = {}) {
  return {
    httpOnly: true,
    secure: nodeEnv === "production",
    sameSite: "lax",
    path: "/",
  };
}

/**
 * Attach the HTTP-only session cookie to an Express response.
 * Does not return the token.
 */
export function setSessionCookie(res, token, options = {}) {
  if (!res || typeof res.cookie !== "function") {
    throw new Error("Express response object is required to set cookie.");
  }
  if (typeof token !== "string" || !token.trim()) {
    throw new Error("A non-empty session token is required.");
  }

  res.cookie(SESSION_COOKIE_NAME, token, getSessionCookieOptions(options));
}

/**
 * Clear the session cookie using matching path, sameSite, and secure options.
 */
export function clearSessionCookie(res, options = {}) {
  if (!res || typeof res.clearCookie !== "function") {
    throw new Error("Express response object is required to clear cookie.");
  }

  res.clearCookie(SESSION_COOKIE_NAME, getClearSessionCookieOptions(options));
}
