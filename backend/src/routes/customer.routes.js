import { Router } from "express";
import {
  createCustomerController,
  updateCustomerStatusSchema,
  resetCustomer2faSchema,
} from "../controllers/customer.controller.js";
import { requireAuth, requireAdmin } from "../middleware/auth.middleware.js";
import { validateRequest } from "../middleware/validate.middleware.js";

/**
 * Create admin customer management router with injectable dependencies for testing.
 */
export function createCustomerRoutes({
  customerController = createCustomerController(),
  requireAuthMiddleware = requireAuth,
  requireAdminMiddleware = requireAdmin,
} = {}) {
  const router = Router();

  router.get(
    "/admin/customers",
    requireAuthMiddleware,
    requireAdminMiddleware,
    customerController.listAdmin
  );

  router.patch(
    "/admin/customers/:id",
    requireAuthMiddleware,
    requireAdminMiddleware,
    validateRequest(updateCustomerStatusSchema),
    customerController.updateStatus
  );

  router.post(
    "/admin/customers/:id/reset-2fa",
    requireAuthMiddleware,
    requireAdminMiddleware,
    validateRequest(resetCustomer2faSchema),
    customerController.reset2fa
  );

  return router;
}

export default createCustomerRoutes();
