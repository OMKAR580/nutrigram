import mongoose from "mongoose";
import { Product, calculateFinalPrice } from "../models/Product.js";
import { AppError } from "../utils/appError.js";

export const MAX_PUBLIC_PRODUCTS = 500;
const OBJECT_ID_HEX_REGEX = /^[a-fA-F0-9]{24}$/;

/**
 * Serialize a Product document or plain record safely without internal metadata.
 */
function serializePublicProduct(doc) {
  if (typeof doc.toSafeJSON === "function") {
    return doc.toSafeJSON();
  }

  const plain = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  delete plain.__v;
  delete plain.id;

  return {
    ...plain,
    finalPrice: calculateFinalPrice(plain.price, plain.discountPercent ?? 0),
  };
}

/**
 * Retrieve publicly visible products (shown: true), newest first, max 500.
 */
export async function listPublicProducts(
  { category } = {},
  { productModel = Product } = {}
) {
  const filter = { shown: true };
  if (category) {
    filter.category = String(category);
  }

  let docs;
  try {
    docs = await productModel
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(MAX_PUBLIC_PRODUCTS);
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  return docs.map(serializePublicProduct);
}

/**
 * Retrieve a single publicly visible product by ObjectId.
 * Returns 404 for malformed IDs, nonexistent products, or hidden products.
 */
export async function getPublicProductById(
  productId,
  { productModel = Product } = {}
) {
  if (
    typeof productId !== "string" ||
    !OBJECT_ID_HEX_REGEX.test(productId) ||
    !mongoose.Types.ObjectId.isValid(productId)
  ) {
    throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
  }

  let doc;
  try {
    doc = await productModel.findOne({ _id: productId, shown: true });
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  if (!doc) {
    throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
  }

  return serializePublicProduct(doc);
}
