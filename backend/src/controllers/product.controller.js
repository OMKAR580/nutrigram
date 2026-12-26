import { z } from "zod";
import {
  listPublicProducts,
  getPublicProductById,
  listAdminProducts,
  createAdminProduct,
  updateAdminProduct,
  deleteAdminProduct,
  replaceAdminProductImage,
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

const productBodyFields = {
  name: z
    .string()
    .trim()
    .min(2, "Product name must be at least 2 characters")
    .max(120, "Product name cannot exceed 120 characters"),
  description: z
    .string()
    .trim()
    .max(1000, "Product description cannot exceed 1000 characters")
    .optional(),
  category: z
    .string()
    .trim()
    .min(2, "Category must be at least 2 characters")
    .max(40, "Category cannot exceed 40 characters")
    .optional(),
  packSize: z
    .string()
    .trim()
    .min(1, "Pack size must be at least 1 character")
    .max(30, "Pack size cannot exceed 30 characters")
    .optional(),
  price: z
    .number()
    .int("Price must be a whole integer")
    .min(0, "Price cannot be negative")
    .max(1000000, "Price cannot exceed 1,000,000"),
  discountPercent: z
    .number()
    .int("Discount percent must be a whole integer")
    .min(0, "Discount percent cannot be negative")
    .max(90, "Discount percent cannot exceed 90")
    .optional(),
  stock: z
    .number()
    .int("Stock must be a whole integer")
    .min(0, "Stock cannot be negative")
    .max(1000000, "Stock cannot exceed 1,000,000"),
  shown: z.boolean().optional(),
};

export const createProductSchema = {
  body: z.object(productBodyFields),
};

export const updateProductSchema = {
  params: getProductByIdSchema.params,
  body: z
    .object({
      name: productBodyFields.name.optional(),
      description: productBodyFields.description,
      category: productBodyFields.category,
      packSize: productBodyFields.packSize,
      price: productBodyFields.price.optional(),
      discountPercent: productBodyFields.discountPercent,
      stock: productBodyFields.stock.optional(),
      shown: productBodyFields.shown,
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: "At least one updatable field is required",
    }),
};

/**
 * Create public and admin product controllers with injectable services for testing.
 */
export function createProductController({
  listProducts = listPublicProducts,
  getProductById = getPublicProductById,
  listAdmin = listAdminProducts,
  createProduct = createAdminProduct,
  updateProduct = updateAdminProduct,
  deleteProduct = deleteAdminProduct,
  uploadProductImageHandler = replaceAdminProductImage,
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

    async listAdmin(_req, res, next) {
      try {
        const products = await listAdmin();
        return sendSuccess(res, products, 200);
      } catch (err) {
        return next(err);
      }
    },

    async create(req, res, next) {
      try {
        const product = await createProduct(req.body);
        return sendSuccess(res, product, 201);
      } catch (err) {
        return next(err);
      }
    },

    async update(req, res, next) {
      try {
        const product = await updateProduct(req.params.id, req.body);
        return sendSuccess(res, product, 200);
      } catch (err) {
        return next(err);
      }
    },

    async remove(req, res, next) {
      try {
        const result = await deleteProduct(req.params.id);
        return sendSuccess(res, result, 200);
      } catch (err) {
        return next(err);
      }
    },

    async uploadImage(req, res, next) {
      try {
        const product = await uploadProductImageHandler(req.params.id, {
          buffer: req.file.buffer,
          mimeType: req.validatedImage?.mimeType || req.file.mimetype,
        });
        return sendSuccess(res, product, 200);
      } catch (err) {
        return next(err);
      }
    },
  };
}
