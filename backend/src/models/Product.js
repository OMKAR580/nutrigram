import mongoose from "mongoose";

export const CLOUDINARY_URL_PREFIX = "https://res.cloudinary.com/";

/**
 * Calculate the discounted final price in whole INR rupees.
 * Never persisted in MongoDB.
 */
export function calculateFinalPrice(price, discountPercent = 0) {
  return Math.round((price * (100 - discountPercent)) / 100);
}

function sanitizeProductDoc(_doc, ret) {
  delete ret.__v;
  delete ret.id;
  return ret;
}

const productImageSchema = new mongoose.Schema(
  {
    url: {
      type: String,
      required: [true, "Image URL is required"],
      trim: true,
      validate: {
        validator: (value) =>
          typeof value === "string" &&
          value.startsWith(CLOUDINARY_URL_PREFIX),
        message: `Image URL must start with ${CLOUDINARY_URL_PREFIX}`,
      },
    },
    publicId: {
      type: String,
      required: [true, "Image publicId is required"],
      trim: true,
      minlength: [1, "Image publicId cannot be empty"],
    },
  },
  { _id: false }
);

const productSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Product name is required"],
      trim: true,
      minlength: [2, "Product name must be at least 2 characters"],
      maxlength: [120, "Product name cannot exceed 120 characters"],
    },
    description: {
      type: String,
      required: [true, "Product description is required"],
      trim: true,
      maxlength: [1000, "Product description cannot exceed 1000 characters"],
    },
    category: {
      type: String,
      trim: true,
      minlength: [2, "Category must be at least 2 characters"],
      maxlength: [40, "Category cannot exceed 40 characters"],
      default: "General",
    },
    packSize: {
      type: String,
      trim: true,
      minlength: [1, "Pack size must be at least 1 character"],
      maxlength: [30, "Pack size cannot exceed 30 characters"],
      default: "1 kg",
    },
    price: {
      type: Number,
      required: [true, "Price is required"],
      min: [0, "Price cannot be negative"],
      max: [1000000, "Price cannot exceed 1,000,000"],
      validate: {
        validator: Number.isInteger,
        message: "Price must be a whole integer",
      },
    },
    discountPercent: {
      type: Number,
      default: 0,
      min: [0, "Discount percent cannot be negative"],
      max: [90, "Discount percent cannot exceed 90"],
      validate: {
        validator: Number.isInteger,
        message: "Discount percent must be a whole integer",
      },
    },
    stock: {
      type: Number,
      required: [true, "Stock is required"],
      min: [0, "Stock cannot be negative"],
      max: [1000000, "Stock cannot exceed 1,000,000"],
      validate: {
        validator: Number.isInteger,
        message: "Stock must be a whole integer",
      },
    },
    image: {
      type: productImageSchema,
      default: undefined,
    },
    shown: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true, transform: sanitizeProductDoc },
    toObject: { virtuals: true, transform: sanitizeProductDoc },
  }
);

productSchema.virtual("finalPrice").get(function getFinalPrice() {
  return calculateFinalPrice(this.price, this.discountPercent ?? 0);
});

productSchema.methods.toSafeJSON = function toSafeJSON() {
  return this.toJSON();
};

// Shown products ordered by newest first
productSchema.index({ shown: 1, createdAt: -1 });
// Category-based product filtering
productSchema.index({ category: 1, shown: 1, createdAt: -1 });

export const Product =
  mongoose.models.Product || mongoose.model("Product", productSchema);

export default Product;

