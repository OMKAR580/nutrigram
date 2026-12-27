import mongoose from "mongoose";
import {
  Order,
  MAX_ORDER_ITEMS,
  MAX_ITEM_QUANTITY,
  isValidDeliveryPhone,
} from "../models/Order.js";
import { Product, calculateFinalPrice } from "../models/Product.js";
import { AppError } from "../utils/appError.js";

const OBJECT_ID_HEX_REGEX = /^[a-fA-F0-9]{24}$/;
const MAX_ORDER_NUMBER_ATTEMPTS = 5;

function isValidObjectId(value) {
  return (
    typeof value === "string" &&
    OBJECT_ID_HEX_REGEX.test(value) &&
    mongoose.Types.ObjectId.isValid(value)
  );
}

/**
 * Generate a unique-format order number: "NG" + base-36 uppercase timestamp.
 */
export function generateOrderNumber({ now = Date.now(), attempt = 0 } = {}) {
  const ts = Math.max(0, Math.floor(now) + attempt);
  return `NG${ts.toString(36).toUpperCase()}`;
}

function isOrderNumberDuplicateKeyError(err) {
  if (err?.code !== 11000) {
    return false;
  }
  if (err.keyPattern && typeof err.keyPattern === "object") {
    return Object.hasOwn(err.keyPattern, "orderNumber");
  }
  if (err.keyValue && typeof err.keyValue === "object") {
    return Object.hasOwn(err.keyValue, "orderNumber");
  }
  const msg = typeof err.message === "string" ? err.message : "";
  return /\borderNumber\b/i.test(msg);
}

function validateAndMergeCartItems(rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length < 1) {
    throw new AppError(
      400,
      "INVALID_CART",
      "Order must contain at least 1 item"
    );
  }

  if (rawItems.length > MAX_ORDER_ITEMS) {
    throw new AppError(
      400,
      "INVALID_CART",
      `Order cannot contain more than ${MAX_ORDER_ITEMS} items`
    );
  }

  const mergedByProduct = new Map();

  for (const rawLine of rawItems) {
    if (!rawLine || typeof rawLine !== "object") {
      throw new AppError(400, "INVALID_CART", "Invalid cart item");
    }

    const rawProductId =
      typeof rawLine.productId === "string"
        ? rawLine.productId.trim()
        : typeof rawLine.product === "string"
          ? rawLine.product.trim()
          : "";

    if (!isValidObjectId(rawProductId)) {
      throw new AppError(400, "INVALID_PRODUCT_ID", "Invalid product ID");
    }

    const normalizedProductId = rawProductId.toLowerCase();

    const quantity = rawLine.quantity;
    if (
      typeof quantity !== "number" ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > MAX_ITEM_QUANTITY
    ) {
      throw new AppError(
        400,
        "INVALID_QUANTITY",
        `Quantity must be a whole integer between 1 and ${MAX_ITEM_QUANTITY}`
      );
    }

    const prevQty = mergedByProduct.get(normalizedProductId) || 0;
    const nextQty = prevQty + quantity;
    if (nextQty > MAX_ITEM_QUANTITY) {
      throw new AppError(
        400,
        "INVALID_QUANTITY",
        `Merged quantity for a product cannot exceed ${MAX_ITEM_QUANTITY}`
      );
    }
    mergedByProduct.set(normalizedProductId, nextQty);
  }

  return Array.from(mergedByProduct.entries()).map(([productId, quantity]) => ({
    productId,
    quantity,
  }));
}

function validateDeliveryDetails(rawDelivery) {
  if (!rawDelivery || typeof rawDelivery !== "object") {
    throw new AppError(
      400,
      "INVALID_DELIVERY_DETAILS",
      "Delivery details are required"
    );
  }

  const name = typeof rawDelivery.name === "string" ? rawDelivery.name.trim() : "";
  if (name.length < 2 || name.length > 80) {
    throw new AppError(
      400,
      "INVALID_DELIVERY_DETAILS",
      "Name must be between 2 and 80 characters"
    );
  }

  const phone =
    typeof rawDelivery.phone === "string" ? rawDelivery.phone.trim() : "";
  if (!isValidDeliveryPhone(phone)) {
    throw new AppError(
      400,
      "INVALID_DELIVERY_DETAILS",
      "Enter a valid phone number (9 to 15 digits)"
    );
  }

  const address =
    typeof rawDelivery.address === "string" ? rawDelivery.address.trim() : "";
  if (address.length < 8 || address.length > 300) {
    throw new AppError(
      400,
      "INVALID_DELIVERY_DETAILS",
      "Full address must be between 8 and 300 characters"
    );
  }

  const result = { name, phone, address };

  if (rawDelivery.note !== undefined && rawDelivery.note !== null) {
    if (typeof rawDelivery.note !== "string") {
      throw new AppError(
        400,
        "INVALID_DELIVERY_DETAILS",
        "Delivery note must be text"
      );
    }
    const note = rawDelivery.note.trim();
    if (note.length > 200) {
      throw new AppError(
        400,
        "INVALID_DELIVERY_DETAILS",
        "Note cannot exceed 200 characters"
      );
    }
    if (note.length > 0) {
      result.note = note;
    }
  }

  return result;
}

function serializeOrder(doc) {
  if (typeof doc?.toSafeJSON === "function") {
    return doc.toSafeJSON();
  }
  const plain = typeof doc?.toObject === "function" ? doc.toObject() : { ...doc };
  delete plain.__v;
  delete plain.id;
  return plain;
}

async function restoreReservedStock(reservedLines, productModel) {
  let rollbackFailed = false;

  for (const line of reservedLines) {
    try {
      const restored = await productModel.findByIdAndUpdate(
        line.product,
        { $inc: { stock: line.quantity } },
        { new: true }
      );
      if (!restored) {
        rollbackFailed = true;
      }
    } catch {
      rollbackFailed = true;
    }
  }

  return !rollbackFailed;
}

/**
 * Create a customer order with server-side pricing, atomic stock reservation,
 * compensating stock rollback on failure, and NG base-36 order number generation.
 */
export async function createOrder(
  { customerId, items, deliveryDetails },
  {
    productModel = Product,
    orderModel = Order,
    generateOrderNumberFn = generateOrderNumber,
    calculateFinalPriceFn = calculateFinalPrice,
    nowFn = Date.now,
  } = {}
) {
  const cleanCustomerId =
    customerId !== undefined && customerId !== null ? String(customerId).trim() : "";
  if (!isValidObjectId(cleanCustomerId)) {
    throw new AppError(401, "UNAUTHORIZED", "Please log in");
  }

  const mergedItems = validateAndMergeCartItems(items);
  const cleanDelivery = validateDeliveryDetails(deliveryDetails);

  const reservedLines = [];
  let orderPersisted = false;
  let createdOrder = null;

  try {
    for (const line of mergedItems) {
      let updatedProduct;
      try {
        updatedProduct = await productModel.findOneAndUpdate(
          {
            _id: line.productId,
            shown: true,
            stock: { $gte: line.quantity },
          },
          { $inc: { stock: -line.quantity } },
          { new: true }
        );
      } catch {
        throw new AppError(
          503,
          "DATABASE_UNAVAILABLE",
          "Database is unavailable"
        );
      }

      if (!updatedProduct) {
        let currentProduct;
        try {
          currentProduct = await productModel.findById(line.productId);
        } catch {
          throw new AppError(
            503,
            "DATABASE_UNAVAILABLE",
            "Database is unavailable"
          );
        }

        if (!currentProduct || !currentProduct.shown || currentProduct.stock <= 0) {
          throw new AppError(
            409,
            "PRODUCT_UNAVAILABLE",
            "An item in your cart is no longer available"
          );
        }

        throw new AppError(
          409,
          "INSUFFICIENT_STOCK",
          `Only ${currentProduct.stock} of ${currentProduct.name} left`
        );
      }

      const reservation = {
        product: updatedProduct._id ?? line.productId,
        quantity: line.quantity,
      };
      reservedLines.push(reservation);

      const unitFinalPrice = calculateFinalPriceFn(
        updatedProduct.price,
        updatedProduct.discountPercent ?? 0
      );

      reservation.name = updatedProduct.name;
      reservation.packSize = updatedProduct.packSize;
      reservation.price = unitFinalPrice;
    }

    const total = reservedLines.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0
    );

    const baseNow = nowFn();

    for (let attempt = 0; attempt < MAX_ORDER_NUMBER_ATTEMPTS; attempt += 1) {
      const orderNumber = generateOrderNumberFn({ now: baseNow, attempt });

      try {
        createdOrder = await orderModel.create({
          orderNumber,
          customer: cleanCustomerId,
          items: reservedLines,
          total,
          deliveryDetails: cleanDelivery,
          status: "pending",
        });
        orderPersisted = true;
        break;
      } catch (err) {
        if (
          isOrderNumberDuplicateKeyError(err) &&
          attempt < MAX_ORDER_NUMBER_ATTEMPTS - 1
        ) {
          continue;
        }
        if (isOrderNumberDuplicateKeyError(err)) {
          throw new AppError(
            503,
            "ORDER_NUMBER_CONFLICT",
            "Unable to generate a unique order number. Try again."
          );
        }
        if (err?.name === "ValidationError") {
          throw new AppError(400, "VALIDATION_ERROR", "Invalid order data");
        }
        throw new AppError(
          503,
          "DATABASE_UNAVAILABLE",
          "Database is unavailable"
        );
      }
    }

  } catch (err) {
    if (!orderPersisted && reservedLines.length > 0) {
      const rollbackOk = await restoreReservedStock(reservedLines, productModel);
      if (!rollbackOk) {
        throw new AppError(
          500,
          "STOCK_ROLLBACK_FAILED",
          "Something went wrong"
        );
      }
    }
    throw err;
  }

  return serializeOrder(createdOrder);
}

