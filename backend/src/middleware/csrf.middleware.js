import { AppError } from "../utils/appError.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
export const REQUIRED_REQUESTED_WITH = "nutrigram";

/**
 * Enforce the custom x-requested-with: nutrigram header on state-changing requests
 * per Section 14 of the developer specification (CSRF protection without CORS).
 */
export function requireRequestedWithHeader(req, _res, next) {
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  const headerValue = req.get("x-requested-with");
  if (
    typeof headerValue !== "string" ||
    headerValue.trim().toLowerCase() !== REQUIRED_REQUESTED_WITH
  ) {
    return next(
      new AppError(
        403,
        "CSRF_HEADER_REQUIRED",
        "Missing or invalid x-requested-with header"
      )
    );
  }

  return next();
}
