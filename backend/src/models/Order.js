import mongoose from "mongoose";

export const ORDER_STATUSES = Object.freeze([
  "pending",
  "confirmed",
  "delivered",
  "cancelled",
]);
export const MAX_ORDER_ITEMS = 30;
export const MAX_ITEM_QUANTITY = 50;
export const ORDER_NUMBER_REGEX = /^NG[0-9A-Z]+$/;

const DELIVERY_PHONE_CHARS_REGEX = /^\+?[\d\s-]+$/;
const DELIVERY_PHONE_DIGITS_REGEX = /^\d{9,15}$/;

export function isValidDeliveryPhone(value) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!DELIVERY_PHONE_CHARS_REGEX.test(trimmed)) return false;
  const digits = trimmed.replace(/[\s\-+]/g, "");
  return DELIVERY_PHONE_DIGITS_REGEX.test(digits);
}

function sanitizeOrderDoc(_doc, ret) {
  delete ret.__v;
  delete ret.id;
  return ret;
}

const orderItemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: [true, "Product reference is required"],
    },
    name: {
      type: String,
      required: [true, "Item name is required"],
      trim: true,
      minlength: [2, "Item name must be at least 2 characters"],
      maxlength: [120, "Item name cannot exceed 120 characters"],
    },
    packSize: {
      type: String,
      required: [true, "Pack size is required"],
      trim: true,
      minlength: [1, "Pack size must be at least 1 character"],
      maxlength: [30, "Pack size cannot exceed 30 characters"],
    },
    price: {
      type: Number,
      required: [true, "Item price is required"],
      min: [0, "Item price cannot be negative"],
      max: [1000000, "Item price cannot exceed 1,000,000"],
      validate: {
        validator: Number.isInteger,
        message: "Item price must be a whole integer",
      },
    },
    quantity: {
      type: Number,
      required: [true, "Item quantity is required"],
      min: [1, "Item quantity must be at least 1"],
      max: [MAX_ITEM_QUANTITY, `Item quantity cannot exceed ${MAX_ITEM_QUANTITY}`],
      validate: {
        validator: Number.isInteger,
        message: "Item quantity must be a whole integer",
      },
    },
  },
  { _id: false }
);

const deliveryDetailsSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Delivery name is required"],
      trim: true,
      minlength: [2, "Delivery name must be at least 2 characters"],
      maxlength: [80, "Delivery name cannot exceed 80 characters"],
    },
    phone: {
      type: String,
      required: [true, "Delivery phone is required"],
      trim: true,
      validate: {
        validator: isValidDeliveryPhone,
        message:
          "Delivery phone must contain 9 to 15 digits (spaces, dashes, and one leading + allowed)",
      },
    },
    address: {
      type: String,
      required: [true, "Delivery address is required"],
      trim: true,
      minlength: [8, "Delivery address must be at least 8 characters"],
      maxlength: [300, "Delivery address cannot exceed 300 characters"],
    },
    note: {
      type: String,
      trim: true,
      maxlength: [200, "Delivery note cannot exceed 200 characters"],
    },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: {
      type: String,
      required: [true, "Order number is required"],
      trim: true,
      uppercase: true,
      match: [
        ORDER_NUMBER_REGEX,
        "Order number must start with NG followed by uppercase alphanumeric characters",
      ],
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Customer reference is required"],
    },
    items: {
      type: [orderItemSchema],
      required: [true, "Order items are required"],
      validate: [
        {
          validator: (arr) => Array.isArray(arr) && arr.length >= 1,
          message: "Order must contain at least 1 item",
        },
        {
          validator: (arr) =>
            Array.isArray(arr) && arr.length <= MAX_ORDER_ITEMS,
          message: `Order cannot contain more than ${MAX_ORDER_ITEMS} items`,
        },
      ],
    },
    total: {
      type: Number,
      required: [true, "Order total is required"],
      min: [0, "Order total cannot be negative"],
      validate: {
        validator: Number.isInteger,
        message: "Order total must be a whole integer",
      },
    },
    deliveryDetails: {
      type: deliveryDetailsSchema,
      required: [true, "Delivery details are required"],
    },
    status: {
      type: String,
      enum: {
        values: ORDER_STATUSES,
        message: "Order status must be pending, confirmed, delivered, or cancelled",
      },
      default: "pending",
      required: true,
    },
  },
  {
    timestamps: true,
    toJSON: { transform: sanitizeOrderDoc },
    toObject: { transform: sanitizeOrderDoc },
  }
);

orderSchema.methods.toSafeJSON = function toSafeJSON() {
  return this.toJSON();
};

// Unique order number
orderSchema.index({ orderNumber: 1 }, { unique: true });
// Customer's orders sorted newest first (GET /api/orders/mine)
orderSchema.index({ customer: 1, createdAt: -1 });
// Admin orders sorted newest first and optional status filter (GET /api/admin/orders)
orderSchema.index({ createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });

export const Order =
  mongoose.models.Order || mongoose.model("Order", orderSchema);

export default Order;

