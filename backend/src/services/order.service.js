import mongoose from "mongoose";
import {
  Order,
  ORDER_STATUSES,
  MAX_ORDER_ITEMS,
  MAX_ITEM_QUANTITY,
  isValidDeliveryPhone,
} from "../models/Order.js";
import { Product, calculateFinalPrice } from "../models/Product.js";
import { env } from "../config/env.js";
import { AppError } from "../utils/appError.js";

export const MAX_CUSTOMER_ORDERS = 50;
export const MAX_ADMIN_ORDERS = 200;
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


function assertValidOrderId(orderId) {
  const cleanId =
    orderId !== undefined && orderId !== null ? String(orderId).trim() : "";
  if (!isValidObjectId(cleanId)) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
  }
  return cleanId;
}

/**
 * Build the plain-text WhatsApp order summary per Section 10.3.
 */
export function buildWhatsAppOrderMessage(order) {
  const lines = [];
  lines.push(`*Order ${order.orderNumber}*`);
  lines.push("");

  const items = Array.isArray(order.items) ? order.items : [];
  items.forEach((item, index) => {
    const lineAmount = item.price * item.quantity;
    lines.push(
      `${index + 1}. ${item.name} (${item.packSize}) x ${item.quantity} - \u20B9${lineAmount}`
    );
  });

  lines.push("");
  lines.push(`*Total: \u20B9${order.total}*`);
  lines.push("");

  const delivery = order.deliveryDetails || {};
  lines.push(`Name: ${delivery.name || ""}`);
  lines.push(`Phone: ${delivery.phone || ""}`);
  lines.push(`Address: ${delivery.address || ""}`);
  if (delivery.note) {
    lines.push(`Note: ${delivery.note}`);
  }

  return lines.join("\n");
}

/**
 * Build the https://wa.me/<digits>?text=... link for an order, or null if not configured.
 */
export function buildWhatsAppOrderLink(
  order,
  ownerWhatsappNumber = env.ownerWhatsappNumber
) {
  const cleanNumber =
    typeof ownerWhatsappNumber === "string"
      ? ownerWhatsappNumber.replace(/\D/g, "")
      : "";
  if (!cleanNumber) {
    return null;
  }

  const message = buildWhatsAppOrderMessage(order);
  return `https://wa.me/${cleanNumber}?text=${encodeURIComponent(message)}`;
}

/**
 * Create an order for an authenticated customer and attach its WhatsApp handoff link.
 */
export async function createCustomerOrder(
  input,
  { ownerWhatsappNumber = env.ownerWhatsappNumber, ...createOptions } = {}
) {
  const order = await createOrder(input, createOptions);
  return {
    ...order,
    whatsappLink: buildWhatsAppOrderLink(order, ownerWhatsappNumber),
  };
}

/**
 * List the authenticated customer's latest 50 orders, newest first,
 * each with its WhatsApp link.
 */
export async function listCustomerOrders(
  customerId,
  { orderModel = Order, ownerWhatsappNumber = env.ownerWhatsappNumber } = {}
) {
  const cleanCustomerId =
    customerId !== undefined && customerId !== null
      ? String(customerId).trim()
      : "";
  if (!isValidObjectId(cleanCustomerId)) {
    throw new AppError(401, "UNAUTHORIZED", "Please log in");
  }

  let docs;
  try {
    docs = await orderModel
      .find({ customer: cleanCustomerId })
      .sort({ createdAt: -1 })
      .limit(MAX_CUSTOMER_ORDERS);
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  return docs.map((doc) => {
    const serialized = serializeOrder(doc);
    return {
      ...serialized,
      whatsappLink: buildWhatsAppOrderLink(serialized, ownerWhatsappNumber),
    };
  });
}

/**
 * List the latest 200 orders for admin review, newest first, with optional status filter.
 */
export async function listAdminOrders(
  { status } = {},
  { orderModel = Order } = {}
) {
  const filter = {};
  if (status !== undefined) {
    if (typeof status !== "string" || !ORDER_STATUSES.includes(status)) {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "Invalid order status filter"
      );
    }
    filter.status = status;
  }

  let docs;
  try {
    docs = await orderModel
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(MAX_ADMIN_ORDERS);
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  return docs.map(serializeOrder);
}

/**
 * Update an order's status as admin.
 * Cancelled orders are final (cannot be modified).
 * Transitioning to cancelled uses a MongoDB transaction to atomically update
 * the order status and return item quantities to product stock once only,
 * quietly ignoring products that were deleted meanwhile.
 */
export async function updateAdminOrderStatus(
  orderId,
  nextStatus,
  { orderModel = Order, productModel = Product, startSessionFn } = {}
) {
  const cleanOrderId = assertValidOrderId(orderId);

  if (typeof nextStatus !== "string" || !ORDER_STATUSES.includes(nextStatus)) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Order status must be pending, confirmed, delivered, or cancelled"
    );
  }

  if (nextStatus !== "cancelled") {
    let updatedOrder;
    try {
      updatedOrder = await orderModel.findOneAndUpdate(
        { _id: cleanOrderId, status: { $ne: "cancelled" } },
        { $set: { status: nextStatus } },
        { new: true, runValidators: true }
      );
    } catch (err) {
      if (err?.name === "ValidationError") {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid order status");
      }
      throw new AppError(
        503,
        "DATABASE_UNAVAILABLE",
        "Database is unavailable"
      );
    }

    if (!updatedOrder) {
      let existingOrder;
      try {
        existingOrder = await orderModel.findById(cleanOrderId);
      } catch {
        throw new AppError(
          503,
          "DATABASE_UNAVAILABLE",
          "Database is unavailable"
        );
      }

      if (!existingOrder) {
        throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
      }

      throw new AppError(
        409,
        "ORDER_ALREADY_CANCELLED",
        "Cancelled orders cannot be updated"
      );
    }

    return serializeOrder(updatedOrder);
  }

  const createSession =
    startSessionFn ||
    (() =>
      typeof orderModel?.db?.startSession === "function"
        ? orderModel.db.startSession()
        : mongoose.startSession());

  let session;
  let cancelledOrder = null;

  try {
    session = await createSession();
    await session.withTransaction(async () => {
      const updatedOrder = await orderModel.findOneAndUpdate(
        { _id: cleanOrderId, status: { $ne: "cancelled" } },
        { $set: { status: "cancelled" } },
        { new: true, runValidators: true, session }
      );

      if (!updatedOrder) {
        const existingOrder = await orderModel.findById(cleanOrderId, null, {
          session,
        });
        if (!existingOrder) {
          throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
        }
        throw new AppError(
          409,
          "ORDER_ALREADY_CANCELLED",
          "Cancelled orders cannot be updated"
        );
      }

      for (const item of updatedOrder.items || []) {
        await productModel.findByIdAndUpdate(
          item.product,
          { $inc: { stock: item.quantity } },
          { new: true, session }
        );
      }

      cancelledOrder = updatedOrder;
    });
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    if (err?.name === "ValidationError") {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid order status");
    }
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  } finally {
    if (session) {
      await session.endSession();
    }
  }

  return serializeOrder(cancelledOrder);
}
