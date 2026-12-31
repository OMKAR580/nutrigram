import { Router } from "express";
import {
  createAuthController,
  registerSchema,
  verifyRegisterSchema,
  loginSchema,
  avatarSchema,
} from "../controllers/auth.controller.js";
import { authRateLimiter } from "../middleware/rateLimit.middleware.js";
import { optionalAuth, requireAuth } from "../middleware/auth.middleware.js";
import { validateRequest } from "../middleware/validate.middleware.js";

/**
 * Create authentication router with injectable rate limiter and controller.
 */
export function createAuthRoutes({
  authLimiter = authRateLimiter,
  authController = createAuthController(),
  optionalAuthMiddleware = optionalAuth,
  requireAuthMiddleware = requireAuth,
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

  router.get("/auth/me", optionalAuthMiddleware, authController.me);

  router.patch(
    "/auth/avatar",
    requireAuthMiddleware,
    validateRequest(avatarSchema),
    authController.updateAvatar
  );

  router.post("/auth/logout", authController.logout);

  return router;
}

export default createAuthRoutes();

