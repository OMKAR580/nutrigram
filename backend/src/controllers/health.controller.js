import { getDatabaseStatus } from "../config/db.js";
import { env } from "../config/env.js";
import { sendError, sendSuccess } from "../utils/apiResponse.js";

/**
 * Create a health check handler with injectable status providers for testability.
 */
export function createHealthController({
  getDbStatus = getDatabaseStatus,
  isDbExpected = () => Boolean(env.mongodbUri),
} = {}) {
  return function getHealth(_req, res) {
    const database = getDbStatus();
    const timestamp = new Date().toISOString();

    if (isDbExpected() && database !== "connected") {
      return sendError(res, {
        statusCode: 503,
        code: "DATABASE_UNAVAILABLE",
        message: "Database is unavailable",
        details: {
          status: "degraded",
          service: "nutrigram-api",
          database,
          timestamp,
        },
      });
    }

    return sendSuccess(res, {
      status: "ok",
      service: "nutrigram-api",
      database,
      timestamp,
    });
  };
}

export const getHealth = createHealthController();
