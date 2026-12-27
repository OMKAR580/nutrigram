import { Router } from "express";
import { createStoreController } from "../controllers/store.controller.js";
import { requireAuth, requireAdmin } from "../middleware/auth.middleware.js";
import { uploadSingleImage } from "../middleware/upload.middleware.js";

/**
 * Create public and admin store routes with injectable dependencies for testing.
 */
export function createStoreRoutes({
  storeController = createStoreController(),
  requireAuthMiddleware = requireAuth,
  requireAdminMiddleware = requireAdmin,
  uploadImageMiddleware = uploadSingleImage,
} = {}) {
  const router = Router();

  router.get("/store", storeController.getPublic);

  router.post(
    "/admin/store/logo",
    requireAuthMiddleware,
    requireAdminMiddleware,
    uploadImageMiddleware,
    storeController.uploadLogo
  );

  router.delete(
    "/admin/store/logo",
    requireAuthMiddleware,
    requireAdminMiddleware,
    storeController.deleteLogo
  );

  return router;
}

export default createStoreRoutes();
