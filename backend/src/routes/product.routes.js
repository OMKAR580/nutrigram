import { Router } from "express";
import {
  createProductController,
  listProductsSchema,
  getProductByIdSchema,
  createProductSchema,
  updateProductSchema,
} from "../controllers/product.controller.js";
import { requireAuth, requireAdmin } from "../middleware/auth.middleware.js";
import { validateRequest } from "../middleware/validate.middleware.js";

/**
 * Create public and admin product router with injectable dependencies for testing.
 */
export function createProductRoutes({
  productController = createProductController(),
  requireAuthMiddleware = requireAuth,
  requireAdminMiddleware = requireAdmin,
} = {}) {
  const router = Router();

  // Public read routes
  router.get(
    "/products",
    validateRequest(listProductsSchema),
    productController.list
  );

  router.get(
    "/products/:id",
    validateRequest(getProductByIdSchema),
    productController.getById
  );

  // Admin inventory management routes
  router.get(
    "/admin/products",
    requireAuthMiddleware,
    requireAdminMiddleware,
    productController.listAdmin
  );

  router.post(
    "/admin/products",
    requireAuthMiddleware,
    requireAdminMiddleware,
    validateRequest(createProductSchema),
    productController.create
  );

  router.patch(
    "/admin/products/:id",
    requireAuthMiddleware,
    requireAdminMiddleware,
    validateRequest(updateProductSchema),
    productController.update
  );

  router.delete(
    "/admin/products/:id",
    requireAuthMiddleware,
    requireAdminMiddleware,
    validateRequest(getProductByIdSchema),
    productController.remove
  );

  return router;
}

export default createProductRoutes();
