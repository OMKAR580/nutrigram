import { connectDatabase, isDatabaseConnected } from "../config/db.js";
import { env } from "../config/env.js";
import { AppError } from "../utils/appError.js";

/**
 * Ensure MongoDB is initialized before handling API requests in serverless
 * environments, reusing cached connections and in-flight promises.
 */
export function createDatabaseMiddleware({
  connectDb = connectDatabase,
  isDbConnected = isDatabaseConnected,
  getDbUri = () => env.mongodbUri,
} = {}) {
  return async function ensureDatabaseMiddleware(req, _res, next) {
    const uri = getDbUri();

    if (!uri) {
      return next();
    }

    if (!isDbConnected()) {
      await connectDb(uri);
    }

    if (!isDbConnected() && req.path !== "/health") {
      return next(
        new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable")
      );
    }

    return next();
  };
}

export const ensureDatabase = createDatabaseMiddleware();
