import { User, normalizeEmail, normalizeMobile } from "../models/User.js";
import { env } from "../config/env.js";
import { createTotpEnrollment } from "./totp.service.js";
import { encryptTotpSecret } from "./totp-encryption.service.js";
import { AppError } from "../utils/appError.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_DIGITS_REGEX = /^\d{11,13}$/;

/**
 * Normalize and classify an email or mobile identifier per Section 9.1.
 */
export function parseIdentifier(rawIdentifier) {
  const trimmed =
    typeof rawIdentifier === "string" ? rawIdentifier.trim() : "";
  if (!trimmed) {
    throw new AppError(
      400,
      "INVALID_IDENTIFIER",
      "Enter a valid email address or mobile number"
    );
  }

  if (trimmed.includes("@")) {
    const email = normalizeEmail(trimmed);
    if (!email || email.length > 100 || !EMAIL_REGEX.test(email)) {
      throw new AppError(
        400,
        "INVALID_IDENTIFIER",
        "Enter a valid email address or mobile number"
      );
    }
    return { type: "email", value: email, query: { email } };
  }

  const mobile = normalizeMobile(trimmed);
  if (!mobile || !MOBILE_DIGITS_REGEX.test(mobile)) {
    throw new AppError(
      400,
      "INVALID_IDENTIFIER",
      "Enter a valid email address or mobile number"
    );
  }

  return { type: "mobile", value: mobile, query: { mobile } };
}

function matchesAdminIdentifier(parsedIdentifier, rawAdminIdentifier) {
  if (typeof rawAdminIdentifier !== "string" || !rawAdminIdentifier.trim()) {
    return false;
  }

  try {
    const adminParsed = parseIdentifier(rawAdminIdentifier);
    return (
      adminParsed.type === parsedIdentifier.type &&
      adminParsed.value === parsedIdentifier.value
    );
  } catch {
    return false;
  }
}

/**
 * Step 1 of customer signup (POST /api/auth/register):
 * Create or replace a pending customer account with an encrypted TOTP secret
 * and return only the QR code data URL and manual key.
 */
export async function registerCustomer(
  { name, identifier },
  {
    userModel = User,
    adminIdentifier = env.adminIdentifier,
    createEnrollment = createTotpEnrollment,
    encryptSecret = encryptTotpSecret,
    encryptionKey,
  } = {}
) {
  const parsed = parseIdentifier(identifier);

  if (matchesAdminIdentifier(parsed, adminIdentifier)) {
    throw new AppError(
      403,
      "ADMIN_REGISTRATION_FORBIDDEN",
      "This identifier cannot be registered publicly"
    );
  }

  let existingUser;
  try {
    existingUser = await userModel
      .findOne(parsed.query)
      .select("_id totp.enabled");
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  if (existingUser?.totp?.enabled === true) {
    throw new AppError(
      409,
      "ACCOUNT_EXISTS",
      "Account already exists. Please log in."
    );
  }

  const { secret, qrCodeDataUrl } = await createEnrollment({
    identifier: parsed.value,
  });
  const encryptedSecret = encryptSecret(secret, { key: encryptionKey });

  if (existingUser) {
    let updatedUser;
    try {
      updatedUser = await userModel.findOneAndUpdate(
        {
          _id: existingUser._id,
          "totp.enabled": false,
        },
        {
          $set: {
            name,
            "totp.secret": encryptedSecret,
            "totp.lastUsedStep": null,
            "totp.enabled": false,
          },
        },
        {
          new: true,
          runValidators: true,
          select: "_id",
        }
      );
    } catch {
      throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
    }

    if (!updatedUser) {
      throw new AppError(
        409,
        "ACCOUNT_EXISTS",
        "Account already exists. Please log in."
      );
    }

    return {
      qrCodeDataUrl,
      manualKey: secret,
    };
  }

  try {
    await userModel.create({
      name,
      [parsed.type]: parsed.value,
      role: "customer",
      status: "active",
      totp: {
        enabled: false,
        secret: encryptedSecret,
        lastUsedStep: null,
      },
    });
  } catch (err) {
    if (err?.code === 11000) {
      throw new AppError(
        409,
        "ACCOUNT_CONFLICT",
        "Account already exists or registration is in progress. Please try again."
      );
    }
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  return {
    qrCodeDataUrl,
    manualKey: secret,
  };
}
