import { AppError } from "../utils/appError.js";
import { sendError } from "../utils/apiResponse.js";
import { env } from "../config/env.js";

/**
 * Handle unmatched routes with a consistent 404 JSON response.
 */
export function notFoundHandler(req, res) {
  return sendError(res, {
    statusCode: 404,
    code: "NOT_FOUND",
    message: `Route ${req.method} ${req.originalUrl} does not exist.`,
  });
}

/**
 * Centralized error-handling middleware.
 * Never exposes stack traces or sensitive internal details to clients.
 */
export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return sendError(res, {
      statusCode: err.statusCode,
      code: err.code,
      message: err.message,
      details: err.details,
    });
  }

  if (err?.type === "entity.parse.failed") {
    return sendError(res, {
      statusCode: 400,
      code: "INVALID_JSON",
      message: "Invalid JSON request body.",
    });
  }

  if (err?.type === "entity.too.large") {
    return sendError(res, {
      statusCode: 413,
      code: "PAYLOAD_TOO_LARGE",
      message: "Request payload exceeds the 20 KB limit.",
    });
  }

  if (env.nodeEnv !== "test") {
    console.error("Unhandled server error:", err?.message || err);
  }

  return sendError(res, {
    statusCode: 500,
    code: "INTERNAL_ERROR",
    message: "Something went wrong",
  });
}
