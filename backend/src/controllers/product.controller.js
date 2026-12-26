import { z } from "zod";
import {
  listPublicProducts,
  getPublicProductById,
} from "../services/product.service.js";
import { sendSuccess } from "../utils/apiResponse.js";

export const listProductsSchema = {
  query: z.object({
    category: z
      .string()
      .trim()
      .min(2, "Category must be at least 2 characters")
      .max(40, "Category cannot exceed 40 characters")
      .optional(),
  }),
};

export const getProductByIdSchema = {
  params: z.object({
    id: z.string().trim().min(1, "Product ID is required"),
  }),
};

/**
 * Create public product controllers with injectable services for testing.
 */
export function createProductController({
  listProducts = listPublicProducts,
  getProductById = getPublicProductById,
} = {}) {
  return {
    async list(req, res, next) {
      try {
        const products = await listProducts(req.query);
        return sendSuccess(res, products, 200);
      } catch (err) {
        return next(err);
      }
    },

    async getById(req, res, next) {
      try {
        const product = await getProductById(req.params.id);
        return sendSuccess(res, product, 200);
      } catch (err) {
        return next(err);
      }
    },
  };
}
