import { User } from "../models/User.js";
import { verifyAuthToken } from "../services/jwt.service.js";
import { SESSION_COOKIE_NAME } from "../utils/sessionCookie.js";
import { AppError } from "../utils/appError.js";

const SAFE_USER_SELECT = "_id name email mobile role status avatarUrl totp.enabled";

function buildSafeUser(user) {
  if (typeof user.toSafeJSON === "function") {
    return user.toSafeJSON();
  }

  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    mobile: user.mobile,
    role: user.role,
    status: user.status,
    ...(user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
    totp: {
      enabled: Boolean(user.totp?.enabled),
    },
  };
}

/**
 * Resolve the authenticated active user from the session cookie and MongoDB.
 * Throws 403 for blocked accounts and 503 on database failures.
 */
async function resolveSessionUser(req, { userModel, verifyToken }) {
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof token !== "string" || !token.trim()) {
    return { authenticated: false, user: null };
  }

  let verification;
  try {
    verification = verifyToken(token);
  } catch {
    return { authenticated: false, user: null };
  }

  if (!verification?.valid || !verification.claims?.userId) {
    return { authenticated: false, user: null };
  }

  let user;
  try {
    user = await userModel
      .findById(verification.claims.userId)
      .select(SAFE_USER_SELECT);
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  if (!user) {
    return { authenticated: false, user: null };
  }

  if (user.status === "blocked") {
    throw new AppError(403, "ACCOUNT_BLOCKED", "Account is blocked");
  }

  return { authenticated: true, user: buildSafeUser(user) };
}

/**
 * Authenticate requests from the HTTP-only session cookie and re-read
 * the user from MongoDB on every request so role/block changes apply immediately.
 */
export function createRequireAuth({
  userModel = User,
  verifyToken = verifyAuthToken,
} = {}) {
  return async function requireAuthMiddleware(req, _res, next) {
    try {
      const { authenticated, user } = await resolveSessionUser(req, {
        userModel,
        verifyToken,
      });

      if (!authenticated) {
        return next(new AppError(401, "UNAUTHORIZED", "Please log in"));
      }

      req.user = user;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/**
 * Optionally authenticate requests (e.g. GET /api/auth/me).
 * Treats missing/invalid/expired/deleted sessions as guest (req.user = null),
 * while still refusing blocked accounts (403) and DB failures (503).
 */
export function createOptionalAuth({
  userModel = User,
  verifyToken = verifyAuthToken,
} = {}) {
  return async function optionalAuthMiddleware(req, _res, next) {
    try {
      const { authenticated, user } = await resolveSessionUser(req, {
        userModel,
        verifyToken,
      });

      req.user = authenticated ? user : null;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/**
 * Authorize admin-only routes using the database-backed role on req.user.
 */
export function requireAdmin(req, _res, next) {
  if (!req.user) {
    return next(new AppError(401, "UNAUTHORIZED", "Please log in"));
  }

  if (req.user.role !== "admin") {
    return next(new AppError(403, "FORBIDDEN", "Admins only"));
  }

  return next();
}

export const requireAuth = createRequireAuth();
export const optionalAuth = createOptionalAuth();
