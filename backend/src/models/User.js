import mongoose from "mongoose";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_DIGITS_REGEX = /^\d{11,13}$/;

export const USER_ROLES = Object.freeze(["customer", "admin"]);
export const USER_STATUSES = Object.freeze(["active", "blocked"]);

/**
 * Normalize an email string (trimmed, lowercased), returning undefined if empty.
 */
export function normalizeEmail(value) {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Normalize a mobile number per specification:
 * strip spaces, dashes, brackets, and leading '+', prepend '91' for 10-digit numbers.
 */
export function normalizeMobile(value) {
  if (typeof value !== "string") return undefined;
  const cleaned = value.trim().replace(/[\s\-()+]/g, "");
  if (!cleaned) return undefined;
  if (/^\d{10}$/.test(cleaned)) {
    return `91${cleaned}`;
  }
  return cleaned;
}

/**
 * Strip sensitive TOTP secrets and internal metadata during serialization.
 */
function sanitizeUserDoc(_doc, ret) {
  delete ret.__v;
  if (ret.totp && typeof ret.totp === "object") {
    ret.totp = {
      enabled: Boolean(ret.totp.enabled),
    };
  }
  return ret;
}

const totpSecretSchema = new mongoose.Schema(
  {
    ciphertext: { type: String, select: false },
    iv: { type: String, select: false },
    authTag: { type: String, select: false },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      trim: true,
      minlength: [2, "Name must be at least 2 characters"],
      maxlength: [80, "Name cannot exceed 80 characters"],
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: [100, "Email cannot exceed 100 characters"],
      set: normalizeEmail,
      validate: {
        validator: (value) => value === undefined || EMAIL_REGEX.test(value),
        message: "Invalid email format",
      },
    },
    mobile: {
      type: String,
      trim: true,
      set: normalizeMobile,
      validate: {
        validator: (value) =>
          value === undefined || MOBILE_DIGITS_REGEX.test(value),
        message: "Mobile number must be 10 to 13 digits",
      },
    },
    role: {
      type: String,
      enum: {
        values: USER_ROLES,
        message: "Role must be either customer or admin",
      },
      default: "customer",
      required: true,
    },
    avatarUrl: {
      type: String,
      trim: true,
      maxlength: [150000, "Avatar image data is too large"],
      default: null,
    },
    status: {
      type: String,
      enum: {
        values: USER_STATUSES,
        message: "Status must be either active or blocked",
      },
      default: "active",
      required: true,
    },
    totp: {
      enabled: {
        type: Boolean,
        default: false,
      },
      secret: {
        type: totpSecretSchema,
        select: false,
      },
      lastUsedStep: {
        type: Number,
        default: null,
        select: false,
      },
    },
    security: {
      failedAttempts: {
        type: Number,
        default: 0,
        min: [0, "Failed attempts cannot be negative"],
      },
      lockUntil: {
        type: Date,
        default: null,
      },
    },
  },
  {
    timestamps: true,
    toJSON: { transform: sanitizeUserDoc },
    toObject: { transform: sanitizeUserDoc },
  }
);

userSchema.pre("validate", function requireAtLeastOneIdentifier(next) {
  if (!this.email && !this.mobile) {
    this.invalidate(
      "email",
      "At least one of email or mobile must be provided"
    );
  }
  next();
});

userSchema.methods.toSafeJSON = function toSafeJSON() {
  return this.toJSON();
};

// Partial unique indexes prevent duplicate non-empty identifiers while allowing omitted fields
userSchema.index(
  { email: 1 },
  {
    unique: true,
    partialFilterExpression: { email: { $type: "string" } },
  }
);

userSchema.index(
  { mobile: 1 },
  {
    unique: true,
    partialFilterExpression: { mobile: { $type: "string" } },
  }
);

userSchema.index({ role: 1, status: 1 });

export const User = mongoose.models.User || mongoose.model("User", userSchema);

export default User;

