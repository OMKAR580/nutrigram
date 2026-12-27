import mongoose from "mongoose";
import { User, USER_STATUSES } from "../models/User.js";
import { Order } from "../models/Order.js";
import { createTotpEnrollment } from "./totp.service.js";
import { encryptTotpSecret } from "./totp-encryption.service.js";
import { AppError } from "../utils/appError.js";

export const MAX_ADMIN_CUSTOMERS = 500;
const OBJECT_ID_HEX_REGEX = /^[a-fA-F0-9]{24}$/;
const SAFE_CUSTOMER_SELECT = "_id name email mobile status createdAt";

function assertValidCustomerId(customerId) {
  const cleanId =
    customerId !== undefined && customerId !== null
      ? String(customerId).trim()
      : "";
  if (
    !OBJECT_ID_HEX_REGEX.test(cleanId) ||
    !mongoose.Types.ObjectId.isValid(cleanId)
  ) {
    throw new AppError(404, "CUSTOMER_NOT_FOUND", "Customer not found");
  }
  return cleanId;
}

function serializeCustomerBase(customer) {
  return {
    _id: customer._id,
    name: customer.name ?? null,
    email: customer.email ?? null,
    mobile: customer.mobile ?? null,
    status: customer.status,
    createdAt: customer.createdAt,
  };
}

function serializeAdminCustomer(customer, stats) {
  return {
    ...serializeCustomerBase(customer),
    orderCount: stats?.orderCount ?? 0,
    totalSpent: stats?.totalSpent ?? 0,
  };
}

/**
 * Retrieve up to 500 verified customer accounts, newest first,
 * enriched with non-cancelled orderCount and totalSpent.
 */
export async function listAdminCustomers({
  userModel = User,
  orderModel = Order,
} = {}) {
  let customers;
  try {
    customers = await userModel
      .find({ role: "customer", "totp.enabled": true })
      .select(SAFE_CUSTOMER_SELECT)
      .sort({ createdAt: -1 })
      .limit(MAX_ADMIN_CUSTOMERS);
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  if (!Array.isArray(customers) || customers.length === 0) {
    return [];
  }

  const customerIds = customers.map((customer) => customer._id);

  let orderStats;
  try {
    orderStats = await orderModel.aggregate([
      {
        $match: {
          customer: { $in: customerIds },
          status: { $ne: "cancelled" },
        },
      },
      {
        $group: {
          _id: "$customer",
          orderCount: { $sum: 1 },
          totalSpent: { $sum: "$total" },
        },
      },
    ]);
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  const statsByCustomerId = new Map();
  for (const row of orderStats || []) {
    statsByCustomerId.set(String(row._id), {
      orderCount: row.orderCount ?? 0,
      totalSpent: row.totalSpent ?? 0,
    });
  }

  return customers.map((customer) =>
    serializeAdminCustomer(customer, statsByCustomerId.get(String(customer._id)))
  );
}


/**
 * Atomically block or unblock a verified customer account.
 * Rejects admin accounts, pending signups, and nonexistent/malformed IDs with 404.
 */
export async function updateAdminCustomerStatus(
  customerId,
  status,
  { userModel = User } = {}
) {
  const cleanCustomerId = assertValidCustomerId(customerId);

  if (typeof status !== "string" || !USER_STATUSES.includes(status)) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Status must be active or blocked"
    );
  }

  let updatedCustomer;
  try {
    updatedCustomer = await userModel.findOneAndUpdate(
      {
        _id: cleanCustomerId,
        role: "customer",
        "totp.enabled": true,
      },
      { $set: { status } },
      {
        new: true,
        runValidators: true,
        select: SAFE_CUSTOMER_SELECT,
      }
    );
  } catch (err) {
    if (err?.name === "ValidationError") {
      throw new AppError(400, "VALIDATION_ERROR", "Invalid customer status");
    }
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  if (!updatedCustomer) {
    throw new AppError(404, "CUSTOMER_NOT_FOUND", "Customer not found");
  }

  return serializeCustomerBase(updatedCustomer);
}

/**
 * Reset a verified customer's 2FA authenticator secret, lastUsedStep, and lockout state.
 * Generates and encrypts the new secret before mutating MongoDB.
 * Returns one-time QR data URL, manual key, and safe WhatsApp chat link (if mobile exists).
 */
export async function resetAdminCustomer2fa(
  customerId,
  {
    userModel = User,
    createEnrollment = createTotpEnrollment,
    encryptSecret = encryptTotpSecret,
    encryptionKey,
  } = {}
) {
  const cleanCustomerId = assertValidCustomerId(customerId);

  let existingCustomer;
  try {
    existingCustomer = await userModel
      .findOne({
        _id: cleanCustomerId,
        role: "customer",
        "totp.enabled": true,
      })
      .select("_id name email mobile +totp.secret");
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  if (!existingCustomer) {
    throw new AppError(404, "CUSTOMER_NOT_FOUND", "Customer not found");
  }

  const identifier = existingCustomer.email || existingCustomer.mobile;
  if (!identifier) {
    throw new AppError(500, "TOTP_RESET_FAILED", "Something went wrong");
  }

  const oldSecret = existingCustomer.totp?.secret;
  const hasOldSecret =
    oldSecret &&
    typeof oldSecret.ciphertext === "string" &&
    typeof oldSecret.iv === "string" &&
    typeof oldSecret.authTag === "string";

  let enrollment;
  try {
    enrollment = await createEnrollment({ identifier });
  } catch {
    throw new AppError(500, "TOTP_RESET_FAILED", "Something went wrong");
  }

  let encryptedSecret;
  try {
    encryptedSecret = encryptSecret(enrollment.secret, { key: encryptionKey });
  } catch {
    throw new AppError(500, "TOTP_RESET_FAILED", "Something went wrong");
  }

  const updateFilter = {
    _id: cleanCustomerId,
    role: "customer",
    "totp.enabled": true,
  };

  if (hasOldSecret) {
    updateFilter["totp.secret.ciphertext"] = oldSecret.ciphertext;
    updateFilter["totp.secret.iv"] = oldSecret.iv;
    updateFilter["totp.secret.authTag"] = oldSecret.authTag;
  } else {
    updateFilter["totp.secret"] = { $exists: false };
  }

  let updatedCustomer;
  try {
    updatedCustomer = await userModel.findOneAndUpdate(
      updateFilter,
      {
        $set: {
          "totp.secret": encryptedSecret,
          "totp.lastUsedStep": null,
          "security.failedAttempts": 0,
          "security.lockUntil": null,
        },
      },
      {
        new: true,
        runValidators: true,
        select: SAFE_CUSTOMER_SELECT,
      }
    );
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  if (!updatedCustomer) {
    let stillExists;
    try {
      stillExists = await userModel
        .findOne({
          _id: cleanCustomerId,
          role: "customer",
          "totp.enabled": true,
        })
        .select("_id");
    } catch {
      throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
    }

    if (!stillExists) {
      throw new AppError(404, "CUSTOMER_NOT_FOUND", "Customer not found");
    }

    throw new AppError(
      409,
      "TOTP_RESET_CONFLICT",
      "2FA reset is already in progress. Please try again."
    );
  }

  const cleanMobile =
    typeof updatedCustomer.mobile === "string"
      ? updatedCustomer.mobile.replace(/\D/g, "")
      : "";

  return {
    customer: serializeCustomerBase(updatedCustomer),
    qrCodeDataUrl: enrollment.qrCodeDataUrl,
    manualKey: enrollment.secret,
    whatsappUrl: cleanMobile ? `https://wa.me/${cleanMobile}` : null,
  };
}
