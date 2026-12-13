import { Router } from "express";
import {
  createAuthController,
  registerSchema,
  verifyRegisterSchema,
  loginSchema,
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

  router.post(
    "/auth/login",
    authLimiter,
    validateRequest(loginSchema),
    authController.login
  );

  return router;
}

export default createAuthRoutes();

