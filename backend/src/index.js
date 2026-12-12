import app from "./app.js";
import { env } from "./config/env.js";
import { connectDatabase } from "./config/db.js";

async function startServer() {
  try {
    await connectDatabase();
  } catch (error) {
    console.error("Database connection error:", error.message);
  }

  app.listen(env.port, () => {
    console.log(`Nutrigram API listening on http://localhost:${env.port}`);
  });
}

startServer();

