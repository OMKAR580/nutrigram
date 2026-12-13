import mongoose from "mongoose";
import { env } from "./env.js";

const DB_STATES = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
};

const globalCache = globalThis.__nutrigramDbCache || {
  conn: null,
  promise: null,
};
globalThis.__nutrigramDbCache = globalCache;

/**
 * Return the current Mongoose connection status string.
 */
export function getDatabaseStatus() {
  return DB_STATES[mongoose.connection.readyState] || "unknown";
}

/**
 * Return true when Mongoose is actively connected.
 */
export function isDatabaseConnected() {
  return mongoose.connection.readyState === 1;
}

/**
 * Check if either the cached connection or default Mongoose connection is active.
 */
function hasActiveConnection() {
  return globalCache.conn?.readyState === 1 || isDatabaseConnected();
}

/**
 * Connect to MongoDB using Mongoose with connection caching across
 * repeated serverless invocations. Detects unexpected disconnects and
 * allows a single deduplicated reconnection attempt.
 */
export async function connectDatabase(uri = env.mongodbUri, options = {}) {
  const connector =
    typeof options === "function"
      ? options
      : options.connector ||
        ((targetUri, connectOpts) => mongoose.connect(targetUri, connectOpts));

  if (hasActiveConnection()) {
    globalCache.conn = globalCache.conn || mongoose.connection;
    return globalCache.conn;
  }

  // Clear stale connection reference after an unexpected disconnect
  globalCache.conn = null;

  if (!uri) {
    console.warn("MONGODB_URI is not set; skipping database connection.");
    return null;
  }

  if (!globalCache.promise) {
    globalCache.promise = connector(uri, {
      bufferCommands: false,
    })
      .then((mongooseInstance) => mongooseInstance.connection ?? mongooseInstance)
      .finally(() => {
        globalCache.promise = null;
      });
  }

  try {
    globalCache.conn = await globalCache.promise;
    return globalCache.conn;
  } catch (error) {
    globalCache.conn = null;
    globalCache.promise = null;
    console.error("MongoDB connection failed:", error?.message || "Unknown error");
    return null;
  }
}

/**
 * Reset cached connection state (useful for tests).
 */
export function resetDatabaseCache() {
  globalCache.conn = null;
  globalCache.promise = null;
}
