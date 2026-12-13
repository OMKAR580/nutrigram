import { User, normalizeEmail, normalizeMobile } from "../models/User.js";
import { env } from "../config/env.js";
import { createTotpEnrollment } from "./totp.service.js";
import { encryptTotpSecret } from "./totp-encryption.service.js";
import { verifyAndConsumeTotp } from "./auth-security.service.js";
import { signAuthToken } from "./jwt.service.js";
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
      409,
      "ACCOUNT_EXISTS",
      "Account already exists. Please log in."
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

const INVALID_SIGNUP_CODE_MESSAGE =
  "Invalid or expired code. Check your authenticator app.";

/**
 * Step 2 of customer signup (POST /api/auth/register/verify):
 * Verify the first 6-digit TOTP code, consume the matched step,
 * atomically mark the pending account verified (totp.enabled = true),
 * and sign a 7-day JWT session token.
 */
export async function verifyCustomerSignup(
  { identifier, code },
  {
    userModel = User,
    verifyTotpAndConsume = verifyAndConsumeTotp,
    signToken = signAuthToken,
    now = Date.now(),
    encryptionKey,
    jwtSecret,
  } = {}
) {
  const parsed = parseIdentifier(identifier);

  let existingUser;
  try {
    existingUser = await userModel
      .findOne(parsed.query)
      .select("_id name role status totp.enabled +totp.secret +totp.lastUsedStep");
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  if (!existingUser) {
    throw new AppError(400, "INVALID_SIGNUP_CODE", INVALID_SIGNUP_CODE_MESSAGE);
  }

  if (existingUser.totp?.enabled === true) {
    throw new AppError(
      409,
      "ACCOUNT_EXISTS",
      "Account already exists. Please log in."
    );
  }

  if (existingUser.status === "blocked") {
    throw new AppError(403, "ACCOUNT_BLOCKED", "Account is blocked");
  }

  const verification = await verifyTotpAndConsume({
    userId: existingUser._id,
    token: code,
    encryptedSecret: existingUser.totp?.secret,
    now,
    encryptionKey,
    userModel,
  });

  if (!verification.valid) {
    throw new AppError(400, "INVALID_SIGNUP_CODE", INVALID_SIGNUP_CODE_MESSAGE);
  }

  let verifiedUser;
  try {
    verifiedUser = await userModel.findOneAndUpdate(
      {
        _id: existingUser._id,
        "totp.enabled": false,
        "totp.lastUsedStep": verification.matchedStep,
      },
      {
        $set: { "totp.enabled": true },
      },
      {
        new: true,
        select: "_id name role",
      }
    );
  } catch {
    throw new AppError(503, "DATABASE_UNAVAILABLE", "Database is unavailable");
  }

  if (!verifiedUser) {
    throw new AppError(
      409,
      "ACCOUNT_EXISTS",
      "Account already exists. Please log in."
    );
  }

  const token = signToken(
    { userId: verifiedUser._id, role: verifiedUser.role },
    { secret: jwtSecret }
  );

  return {
    user: {
      name: verifiedUser.name,
      role: verifiedUser.role,
    },
    token,
  };
}

