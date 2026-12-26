import { Router } from "express";
import {
  createProductController,
  listProductsSchema,
  getProductByIdSchema,
} from "../controllers/product.controller.js";
import { validateRequest } from "../middleware/validate.middleware.js";

/**
 * Create public product router with injectable controller for testing.
 */
export function createProductRoutes({
  productController = createProductController(),
} = {}) {
  const router = Router();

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

  return router;
}

export default createProductRoutes();
