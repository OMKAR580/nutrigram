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
 * Connect to MongoDB using Mongoose with connection caching across
 * repeated serverless invocations. Returns null if MONGODB_URI is not set
 * or if connection fails (handling failures gracefully).
 */
export async function connectDatabase(
  uri = env.mongodbUri,
  connector = (targetUri, options) => mongoose.connect(targetUri, options)
) {
  if (isDatabaseConnected()) {
    globalCache.conn = mongoose.connection;
    return globalCache.conn;
  }

  if (!uri) {
    console.warn("MONGODB_URI is not set; skipping database connection.");
    return null;
  }

  if (!globalCache.promise) {
    globalCache.promise = connector(uri, {
      bufferCommands: false,
    })
      .then((mongooseInstance) => mongooseInstance.connection ?? mongooseInstance)
      .catch((error) => {
        globalCache.promise = null;
        throw error;
      });
  }

  try {
    globalCache.conn = await globalCache.promise;
    return globalCache.conn;
  } catch (error) {
    globalCache.conn = null;
    globalCache.promise = null;
    console.error("MongoDB connection failed:", error.message);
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
