import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import healthRoutes from "./routes/health.routes.js";
import { generalRateLimiter } from "./middleware/rateLimit.middleware.js";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware.js";

const app = express();

// Trust Vercel / reverse-proxy headers for accurate client IP rate limiting
app.set("trust proxy", 1);

app.use(helmet());
app.use(generalRateLimiter);
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.use("/api", healthRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
