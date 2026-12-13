import { Router } from "express";
import {
  createAuthController,
  registerSchema,
  verifyRegisterSchema,
} from "../controllers/auth.controller.js";
import { authRateLimiter } from "../middleware/rateLimit.middleware.js";
import { validateRequest } from "../middleware/validate.middleware.js";

/**
 * Create authentication router with injectable rate limiter and controller.
 */
export function createAuthRoutes({
  authLimiter = authRateLimiter,
  authController = createAuthController(),
} = {}) {
  const router = Router();

  router.post(
    "/auth/register",
    authLimiter,
    validateRequest(registerSchema),
    authController.register
  );

  router.post(
    "/auth/register/verify",
    authLimiter,
    validateRequest(verifyRegisterSchema),
    authController.verifyRegister
  );

  return router;
}

export default createAuthRoutes();

