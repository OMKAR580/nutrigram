import app from "./app.js";
import { env } from "./config/env.js";
import { connectDatabase } from "./config/db.js";

async function startServer() {
  await connectDatabase();

  app.listen(env.port, () => {
    console.log(`Nutrigram API listening on http://localhost:${env.port}`);
  });
}

startServer();
