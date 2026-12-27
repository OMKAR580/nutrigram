import { Router } from "express";
import {
  createOrderController,
  createOrderSchema,
  listAdminOrdersSchema,
  updateAdminOrderStatusSchema,
} from "../controllers/order.controller.js";
import { requireAuth, requireAdmin } from "../middleware/auth.middleware.js";
import { validateRequest } from "../middleware/validate.middleware.js";

/**
 * Create customer and admin order router with injectable dependencies for testing.
 */
export function createOrderRoutes({
  orderController = createOrderController(),
  requireAuthMiddleware = requireAuth,
  requireAdminMiddleware = requireAdmin,
} = {}) {
  const router = Router();

  // Customer order routes
  router.post(
    "/orders",
    requireAuthMiddleware,
    validateRequest(createOrderSchema),
    orderController.create
  );

  router.get(
    "/orders/mine",
    requireAuthMiddleware,
    orderController.listMine
  );

  // Admin order management routes
  router.get(
    "/admin/orders",
    requireAuthMiddleware,
    requireAdminMiddleware,
    validateRequest(listAdminOrdersSchema),
    orderController.listAdmin
  );

  router.patch(
    "/admin/orders/:id",
    requireAuthMiddleware,
    requireAdminMiddleware,
    validateRequest(updateAdminOrderStatusSchema),
    orderController.updateStatus
  );

  return router;
}

export default createOrderRoutes();

