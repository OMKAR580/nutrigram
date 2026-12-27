import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import healthRoutes from "./routes/health.routes.js";
import authRoutes from "./routes/auth.routes.js";
import productRoutes from "./routes/product.routes.js";
import orderRoutes from "./routes/order.routes.js";
import customerRoutes from "./routes/customer.routes.js";
import storeRoutes from "./routes/store.routes.js";
import { ensureDatabase } from "./middleware/db.middleware.js";
import { requireRequestedWithHeader } from "./middleware/csrf.middleware.js";
import { generalRateLimiter } from "./middleware/rateLimit.middleware.js";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware.js";

/**
 * Create the Express application instance.
 * Exported as a factory for testability alongside the default app export.
 */
export function createApp({
  databaseMiddleware = ensureDatabase,
  healthRouter = healthRoutes,
  authRouter = authRoutes,
  productRouter = productRoutes,
  orderRouter = orderRoutes,
  customerRouter = customerRoutes,
  storeRouter = storeRoutes,
} = {}) {
  const app = express();

  // Trust Vercel / reverse-proxy headers for accurate client IP rate limiting
  app.set("trust proxy", 1);

  app.use(helmet());
  app.use(generalRateLimiter);
  app.use(express.json({ limit: "20kb" }));
  app.use(cookieParser());

  app.use(
    "/api",
    requireRequestedWithHeader,
    databaseMiddleware,
    healthRouter,
    authRouter,
    productRouter,
    orderRouter,
    customerRouter,
    storeRouter
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();

export default app;
