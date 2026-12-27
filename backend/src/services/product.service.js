import mongoose from "mongoose";
import { Product, calculateFinalPrice } from "../models/Product.js";
import {
  PRODUCT_IMAGE_FOLDER,
  uploadProductImage,
  deleteProductImage,
} from "./cloudinary.service.js";
import { AppError } from "../utils/appError.js";

export const MAX_PUBLIC_PRODUCTS = 500;
const OBJECT_ID_HEX_REGEX = /^[a-fA-F0-9]{24}$/;
const ALLOWED_PRODUCT_FIELDS = [
  "name",
  "description",
  "category",
  "packSize",
  "price",
  "discountPercent",
  "stock",
  "shown",
];

/**
 * Serialize a Product document or plain record safely without internal metadata.
 */
function serializeProduct(doc) {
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

function assertValidObjectId(productId) {
  if (
    typeof productId !== "string" ||
    !OBJECT_ID_HEX_REGEX.test(productId) ||
    !mongoose.Types.ObjectId.isValid(productId)
  ) {
    throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
  }
}

function pickAllowedFields(input) {
  const result = {};
  for (const field of ALLOWED_PRODUCT_FIELDS) {
    if (input[field] !== undefined) {
      result[field] = input[field];
    }
  }
  return result;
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

  return docs.map(serializeProduct);
}

/**
 * Retrieve a single publicly visible product by ObjectId.
 * Returns 404 for malformed IDs, nonexistent products, or hidden products.
 */
export async function getPublicProductById(
  productId,
  { productModel = Product } = {}
) {
  assertValidObjectId(productId);

  let doc;
  try {
    doc = await productModel.findOne({ _id: productId, shown: true });
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  if (!doc) {
    throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
  }

  return serializeProduct(doc);
}

/**
 * Retrieve complete admin inventory (including hidden products), newest first.
 */
export async function listAdminProducts({ productModel = Product } = {}) {
  let docs;
  try {
    docs = await productModel.find({}).sort({ createdAt: -1 });
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  return docs.map(serializeProduct);
}

/**
 * Create a new product in the admin inventory.
 */
export async function createAdminProduct(
  input,
  { productModel = Product } = {}
) {
  const payload = pickAllowedFields(input);

  let doc;
  try {
    doc = await productModel.create(payload);
  } catch (err) {
    if (err?.name === "ValidationError") {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid product data");
    }
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  return serializeProduct(doc);
}

/**
 * Partially update an existing product by ObjectId.
 */
export async function updateAdminProduct(
  productId,
  updates,
  { productModel = Product } = {}
) {
  assertValidObjectId(productId);

  const safeUpdates = pickAllowedFields(updates);
  if (Object.keys(safeUpdates).length === 0) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "At least one updatable field is required"
    );
  }

  let doc;
  try {
    doc = await productModel.findByIdAndUpdate(
      productId,
      { $set: safeUpdates },
      { new: true, runValidators: true }
    );
  } catch (err) {
    if (err?.name === "ValidationError") {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid product data");
    }
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  if (!doc) {
    throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
  }

  return serializeProduct(doc);
}

/**
 * Delete an existing product document by ObjectId and perform best-effort
 * Cloudinary cleanup for any in-scope product image after DB deletion succeeds.
 */
export async function deleteAdminProduct(
  productId,
  { productModel = Product, deleteImage = deleteProductImage } = {}
) {
  assertValidObjectId(productId);

  let doc;
  try {
    doc = await productModel.findByIdAndDelete(productId);
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  if (!doc) {
    throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
  }

  const publicId = doc.image?.publicId;
  if (publicId) {
    await safeBestEffortDelete(deleteImage, publicId);
  }

  return { deleted: true, id: String(doc._id) };
}

const PRODUCT_IMAGE_PREFIX = `${PRODUCT_IMAGE_FOLDER}/`;

function isProductFolderPublicId(publicId) {
  return (
    typeof publicId === "string" &&
    publicId.startsWith(PRODUCT_IMAGE_PREFIX) &&
    publicId.length > PRODUCT_IMAGE_PREFIX.length &&
    !publicId.includes("..")
  );
}

async function safeBestEffortDelete(deleteImageFn, publicId) {
  if (!isProductFolderPublicId(publicId)) {
    return;
  }
  try {
    await deleteImageFn(publicId);
  } catch {
    // Best-effort cleanup must never mask primary results or leak provider errors
  }
}

/**
 * Upload or replace a product's image in Cloudinary and persist { url, publicId }.
 * Compensates on DB failure by deleting the newly uploaded asset, and cleans up
 * any previous in-scope product image only after the DB update succeeds.
 */
export async function replaceAdminProductImage(
  productId,
  { buffer, mimeType },
  {
    productModel = Product,
    uploadImage = uploadProductImage,
    deleteImage = deleteProductImage,
  } = {}
) {
  assertValidObjectId(productId);

  let existingProduct;
  try {
    existingProduct = await productModel.findById(productId);
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  if (!existingProduct) {
    throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
  }

  const previousPublicId = existingProduct.image?.publicId || null;
  const uploadedImage = await uploadImage(buffer, mimeType);

  let updatedProduct;
  try {
    updatedProduct = await productModel.findByIdAndUpdate(
      productId,
      {
        $set: {
          image: {
            url: uploadedImage.url,
            publicId: uploadedImage.publicId,
          },
        },
      },
      { new: true, runValidators: true }
    );
  } catch (err) {
    await safeBestEffortDelete(deleteImage, uploadedImage.publicId);
    if (err?.name === "ValidationError") {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid product image data");
    }
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  if (!updatedProduct) {
    await safeBestEffortDelete(deleteImage, uploadedImage.publicId);
    throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
  }

  if (previousPublicId && previousPublicId !== uploadedImage.publicId) {
    await safeBestEffortDelete(deleteImage, previousPublicId);
  }

  return serializeProduct(updatedProduct);
}
