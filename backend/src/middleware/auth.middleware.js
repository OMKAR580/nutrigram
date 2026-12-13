import { User } from "../models/User.js";
import { verifyAuthToken } from "../services/jwt.service.js";
import { SESSION_COOKIE_NAME } from "../utils/sessionCookie.js";
import { AppError } from "../utils/appError.js";

const SAFE_USER_SELECT = "_id name email mobile role status totp.enabled";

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
    totp: {
      enabled: Boolean(user.totp?.enabled),
    },
  };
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
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof token !== "string" || !token.trim()) {
      return next(new AppError(401, "UNAUTHORIZED", "Please log in"));
    }

    let verification;
    try {
      verification = verifyToken(token);
    } catch {
      return next(new AppError(401, "UNAUTHORIZED", "Please log in"));
    }

    if (!verification?.valid || !verification.claims?.userId) {
      return next(new AppError(401, "UNAUTHORIZED", "Please log in"));
    }

    let user;
    try {
      user = await userModel
        .findById(verification.claims.userId)
        .select(SAFE_USER_SELECT);
    } catch {
      return next(
        new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable")
      );
    }

    if (!user) {
      return next(new AppError(401, "UNAUTHORIZED", "Please log in"));
    }

    if (user.status === "blocked") {
      return next(new AppError(403, "ACCOUNT_BLOCKED", "Account is blocked"));
    }

    req.user = buildSafeUser(user);
    return next();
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
