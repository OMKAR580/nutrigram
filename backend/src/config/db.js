import mongoose from "mongoose";
import { env } from "./env.js";

let isConnected = false;

/**
 * Connect to MongoDB using Mongoose when MONGODB_URI is configured.
 * Reuses the existing connection across serverless invocations.
 */
export async function connectDatabase() {
  if (isConnected || mongoose.connection.readyState === 1) {
    isConnected = true;
    return mongoose.connection;
  }

  if (!env.mongodbUri) {
    console.warn("MONGODB_URI is not set; skipping database connection.");
    return null;
  }

  await mongoose.connect(env.mongodbUri);
  isConnected = true;
  console.log("Connected to MongoDB");
  return mongoose.connection;
}

