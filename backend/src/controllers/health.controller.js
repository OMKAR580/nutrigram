import mongoose from "mongoose";

/**
 * Health check handler returning API operational status.
 */
export function getHealth(_req, res) {
  const dbStates = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting",
  };

  res.status(200).json({
    status: "ok",
    service: "nutrigram-api",
    database: dbStates[mongoose.connection.readyState] || "unknown",
    timestamp: new Date().toISOString(),
  });
}

