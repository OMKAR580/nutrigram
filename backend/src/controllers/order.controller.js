import { z } from "zod";
import {
  ORDER_STATUSES,
  MAX_ORDER_ITEMS,
  MAX_ITEM_QUANTITY,
  isValidDeliveryPhone,
} from "../models/Order.js";
import {
  createCustomerOrder,
  listCustomerOrders,
  listAdminOrders,
  updateAdminOrderStatus,
} from "../services/order.service.js";
import { sendSuccess } from "../utils/apiResponse.js";

const orderItemInputSchema = z
  .object({
    productId: z.string().trim().min(1, "Product ID is required").optional(),
    product: z.string().trim().min(1, "Product ID is required").optional(),
    quantity: z
      .number()
      .int("Quantity must be a whole integer")
      .min(1, "Quantity must be at least 1")
      .max(MAX_ITEM_QUANTITY, `Quantity cannot exceed ${MAX_ITEM_QUANTITY}`),
  })
  .refine((line) => Boolean(line.productId || line.product), {
    message: "Product ID is required",
  });

const deliveryDetailsInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(80, "Name cannot exceed 80 characters"),
  phone: z
    .string()
    .trim()
    .refine(isValidDeliveryPhone, {
      message: "Enter a valid phone number (9 to 15 digits)",
    }),
  address: z
    .string()
    .trim()
    .min(8, "Full address must be at least 8 characters")
    .max(300, "Full address cannot exceed 300 characters"),
  note: z
    .string()
    .trim()
    .max(200, "Note cannot exceed 200 characters")
    .optional()
    .nullable(),
});

export const createOrderSchema = {
  body: z.object({
    items: z
      .array(orderItemInputSchema)
      .min(1, "Order must contain at least 1 item")
      .max(MAX_ORDER_ITEMS, `Order cannot contain more than ${MAX_ORDER_ITEMS} items`),
    deliveryDetails: deliveryDetailsInputSchema,
  }),
};

export const listAdminOrdersSchema = {
  query: z.object({
    status: z.enum(ORDER_STATUSES).optional(),
  }),
};

export const updateAdminOrderStatusSchema = {
  params: z.object({
    id: z.string().trim().min(1, "Order ID is required"),
  }),
  body: z.object({
    status: z.enum(ORDER_STATUSES),
  }),
};

/**
 * Create customer and admin order controllers with injectable services for testing.
 */
export function createOrderController({
  createOrder = createCustomerOrder,
  listMyOrders = listCustomerOrders,
  listAdmin = listAdminOrders,
  updateOrderStatus = updateAdminOrderStatus,
} = {}) {
  return {
    async create(req, res, next) {
      try {
        const order = await createOrder({
          customerId: req.user?._id,
          items: req.body.items,
          deliveryDetails: req.body.deliveryDetails,
        });
        return sendSuccess(res, order, 201);
      } catch (err) {
        return next(err);
      }
    },

    async listMine(req, res, next) {
      try {
        const orders = await listMyOrders(req.user?._id);
        return sendSuccess(res, orders, 200);
      } catch (err) {
        return next(err);
      }
    },

    async listAdmin(req, res, next) {
      try {
        const orders = await listAdmin(req.query);
        return sendSuccess(res, orders, 200);
      } catch (err) {
        return next(err);
      }
    },

    async updateStatus(req, res, next) {
      try {
        const order = await updateOrderStatus(req.params.id, req.body.status);
        return sendSuccess(res, order, 200);
      } catch (err) {
        return next(err);
      }
    },
  };
}

