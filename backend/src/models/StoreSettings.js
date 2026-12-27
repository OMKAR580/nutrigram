import mongoose from "mongoose";
import { CLOUDINARY_URL_PREFIX } from "./Product.js";

export const STORE_SETTINGS_SINGLETON_KEY = "store_settings";

function sanitizeStoreSettingsDoc(_doc, ret) {
  delete ret.__v;
  delete ret.id;
  delete ret.singletonKey;
  if (ret.logo && typeof ret.logo === "object") {
    ret.logo = ret.logo.url ? { url: ret.logo.url } : null;
  } else {
    ret.logo = null;
  }
  return ret;
}

const storeLogoSchema = new mongoose.Schema(
  {
    url: {
      type: String,
      required: [true, "Store logo URL is required"],
      trim: true,
      validate: {
        validator: (value) =>
          typeof value === "string" &&
          value.startsWith(CLOUDINARY_URL_PREFIX),
        message: `Store logo URL must start with ${CLOUDINARY_URL_PREFIX}`,
      },
    },
    publicId: {
      type: String,
      required: [true, "Store logo publicId is required"],
      trim: true,
      minlength: [1, "Store logo publicId cannot be empty"],
    },
  },
  { _id: false }
);

const storeSettingsSchema = new mongoose.Schema(
  {
    singletonKey: {
      type: String,
      required: true,
      default: STORE_SETTINGS_SINGLETON_KEY,
      immutable: true,
      enum: [STORE_SETTINGS_SINGLETON_KEY],
    },
    logo: {
      type: storeLogoSchema,
      default: undefined,
    },
  },
  {
    timestamps: true,
    toJSON: { transform: sanitizeStoreSettingsDoc },
    toObject: { transform: sanitizeStoreSettingsDoc },
  }
);

storeSettingsSchema.index({ singletonKey: 1 }, { unique: true });

storeSettingsSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    logo: this.logo?.url ? { url: this.logo.url } : null,
  };
};

export const StoreSettings =
  mongoose.models.StoreSettings ||
  mongoose.model("StoreSettings", storeSettingsSchema);

export default StoreSettings;
