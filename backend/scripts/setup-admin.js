import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { User } from "../src/models/User.js";
import { parseIdentifier } from "../src/services/auth.service.js";
import { createTotpEnrollment } from "../src/services/totp.service.js";
import { encryptTotpSecret } from "../src/services/totp-encryption.service.js";

export const DEFAULT_ADMIN_NAME = "Nutrigram Admin";
export const DEFAULT_QR_FILENAME = "admin-setup-qr.png";

const HEX_64_REGEX = /^[0-9a-fA-F]{64}$/;
const MONGO_URI_REGEX = /^mongodb(\+srv)?:\/\/.+/;
const PNG_DATA_URL_PREFIX = "data:image/png;base64,";
const STRICT_BASE64_REGEX = /^[A-Za-z0-9+/]+={0,2}$/;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Validate required environment settings for admin setup without exposing values.
 */
export function validateAdminSetupEnv({
  mongodbUri,
  adminIdentifier,
  totpEncryptionKey,
} = {}) {
  const cleanUri = typeof mongodbUri === "string" ? mongodbUri.trim() : "";
  if (!cleanUri || !MONGO_URI_REGEX.test(cleanUri)) {
    throw new Error(
      "MONGODB_URI must be configured with a valid mongodb:// or mongodb+srv:// connection string."
    );
  }

  const cleanIdentifier =
    typeof adminIdentifier === "string" ? adminIdentifier.trim() : "";
  if (!cleanIdentifier) {
    throw new Error("ADMIN_IDENTIFIER is required for admin setup.");
  }

  const cleanKey =
    typeof totpEncryptionKey === "string" ? totpEncryptionKey.trim() : "";
  if (!cleanKey || !HEX_64_REGEX.test(cleanKey)) {
    throw new Error(
      "TOTP_ENCRYPTION_KEY must be configured as exactly 64 hexadecimal characters."
    );
  }

  return {
    mongodbUri: cleanUri,
    adminIdentifier: cleanIdentifier,
    totpEncryptionKey: cleanKey,
  };
}

/**
 * Strictly decode a PNG data URL into a validated PNG Buffer.
 * Rejects malformed Base64 and non-PNG signatures without logging input data.
 */
export function parseDataUrlToPngBuffer(qrCodeDataUrl) {
  if (
    typeof qrCodeDataUrl !== "string" ||
    !qrCodeDataUrl.startsWith(PNG_DATA_URL_PREFIX)
  ) {
    throw new Error("Failed to generate a valid PNG QR code.");
  }

  const base64Data = qrCodeDataUrl.slice(PNG_DATA_URL_PREFIX.length).trim();
  if (
    !base64Data ||
    base64Data.length % 4 !== 0 ||
    !STRICT_BASE64_REGEX.test(base64Data)
  ) {
    throw new Error("Generated QR code contains invalid Base64 data.");
  }

  const buffer = Buffer.from(base64Data, "base64");
  if (buffer.toString("base64") !== base64Data) {
    throw new Error("Generated QR code contains invalid Base64 data.");
  }

  if (
    buffer.length < PNG_SIGNATURE.length ||
    !buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)
  ) {
    throw new Error("Generated QR code does not have a valid PNG signature.");
  }

  return buffer;
}

async function safeUnlink(unlinkFn, filePath) {
  if (!filePath) return;
  try {
    await unlinkFn(filePath);
  } catch {
    // Ignore cleanup errors for absent or already-moved temp files
  }
}

function buildRollbackUpdate(existingUser) {
  const plainUser =
    typeof existingUser?.toObject === "function"
      ? existingUser.toObject({ transform: false })
      : existingUser;

  const $set = {
    role: plainUser.role,
    status: plainUser.status,
  };
  const $unset = {};

  if (plainUser.name !== undefined) {
    $set.name = plainUser.name;
  } else {
    $unset.name = 1;
  }

  const hasTotpObj = plainUser.totp !== undefined && plainUser.totp !== null;

  if (
    hasTotpObj &&
    Object.hasOwn(plainUser.totp, "enabled") &&
    plainUser.totp.enabled !== undefined
  ) {
    $set["totp.enabled"] = plainUser.totp.enabled;
  } else {
    $unset["totp.enabled"] = 1;
  }

  if (
    hasTotpObj &&
    Object.hasOwn(plainUser.totp, "lastUsedStep") &&
    plainUser.totp.lastUsedStep !== undefined
  ) {
    $set["totp.lastUsedStep"] = plainUser.totp.lastUsedStep;
  } else {
    $unset["totp.lastUsedStep"] = 1;
  }

  if (
    plainUser.totp?.secret !== undefined &&
    plainUser.totp?.secret !== null
  ) {
    $set["totp.secret"] = plainUser.totp.secret;
  } else {
    $unset["totp.secret"] = 1;
  }

  if (plainUser.security !== undefined && plainUser.security !== null) {
    if (plainUser.security.failedAttempts !== undefined) {
      $set["security.failedAttempts"] = plainUser.security.failedAttempts;
    } else {
      $unset["security.failedAttempts"] = 1;
    }

    if (plainUser.security.lockUntil !== undefined) {
      $set["security.lockUntil"] = plainUser.security.lockUntil;
    } else {
      $unset["security.lockUntil"] = 1;
    }
  } else {
    $unset.security = 1;
  }

  return Object.keys($unset).length > 0 ? { $set, $unset } : { $set };
}

async function rollbackDatabase({
  userModel,
  createdDocId,
  existingUser,
  rollbackUpdate,
}) {
  if (createdDocId) {
    try {
      const deletedDoc = await userModel.findByIdAndDelete(createdDocId);
      return Boolean(deletedDoc);
    } catch {
      return false;
    }
  }

  if (existingUser && rollbackUpdate) {
    try {
      const restoredDoc = await userModel.findByIdAndUpdate(
        existingUser._id,
        rollbackUpdate,
        { new: true }
      );
      return Boolean(restoredDoc);
    } catch {
      return false;
    }
  }

  return false;
}

/**
 * Create or refresh the administrator account using ADMIN_IDENTIFIER
 * and atomically stage/promote the TOTP enrollment QR PNG locally.
 * Rolls back DB mutations if QR promotion fails, preserving existing accounts and QR files.
 */
export async function runAdminSetup({
  config,
  userModel = User,
  connectDb,
  disconnectDb = () => mongoose.disconnect(),
  createEnrollment = createTotpEnrollment,
  encryptSecret = encryptTotpSecret,
  readFileFn = fs.readFile,
  statFn = fs.stat,
  writeFileFn = fs.writeFile,
  renameFn = fs.rename,
  chmodFn = fs.chmod,
  unlinkFn = fs.unlink,
  qrOutputPath = path.resolve(__dirname, "..", DEFAULT_QR_FILENAME),
  logger = console,
} = {}) {
  const resolvedConfig =
    config ?? (await import("../src/config/env.js")).env;
  const resolvedConnectDb =
    connectDb ?? (await import("../src/config/db.js")).connectDatabase;

  const validated = validateAdminSetupEnv(resolvedConfig);
  const parsed = parseIdentifier(validated.adminIdentifier);

  let tempQrPath = null;

  try {
    const connection = await resolvedConnectDb(validated.mongodbUri);
    if (!connection) {
      throw new Error("Unable to connect to MongoDB.");
    }

    const enrollment = await createEnrollment({ identifier: parsed.value });
    const pngBuffer = parseDataUrlToPngBuffer(enrollment.qrCodeDataUrl);
    const encryptedSecret = encryptSecret(enrollment.secret, {
      key: validated.totpEncryptionKey,
    });

    // Stage QR PNG to an exclusively created cryptographically unique temp file
    // before mutating MongoDB so write errors leave DB and existing QR untouched.
    const candidateTempPath = `${qrOutputPath}.tmp-${crypto.randomUUID()}`;
    await writeFileFn(candidateTempPath, pngBuffer, {
      mode: 0o600,
      flag: "wx",
    });
    tempQrPath = candidateTempPath;

    // Capture any existing QR file bytes and permissions before any DB mutation.
    // Only ENOENT means no previous QR exists; any other read/stat error aborts safely.
    let previousQrBuffer = null;
    let previousQrMode = 0o600;
    try {
      previousQrBuffer = await readFileFn(qrOutputPath);
    } catch (readErr) {
      if (readErr?.code !== "ENOENT") {
        throw new Error("Failed to read existing QR code file.", {
          cause: readErr,
        });
      }
    }

    if (previousQrBuffer !== null) {
      let stats;
      try {
        stats = await statFn(qrOutputPath);
      } catch (statErr) {
        throw new Error("Failed to inspect existing QR code file permissions.", {
          cause: statErr,
        });
      }
      if (typeof stats?.mode !== "number") {
        throw new Error("Failed to inspect existing QR code file permissions.");
      }
      previousQrMode = stats.mode & 0o777;
    }

    let existingUser;
    try {
      existingUser = await userModel
        .findOne(parsed.query)
        .select("_id name role status totp.enabled +totp.secret +totp.lastUsedStep security");
    } catch {
      throw new Error("Database query failed while looking up admin account.");
    }

    let action;
    let createdDocId = null;
    let rollbackUpdate = null;

    if (existingUser) {
      rollbackUpdate = buildRollbackUpdate(existingUser);

      const preservedName =
        typeof existingUser.name === "string" && existingUser.name.trim()
          ? existingUser.name.trim()
          : DEFAULT_ADMIN_NAME;

      let updatedDoc;
      try {
        updatedDoc = await userModel.findByIdAndUpdate(
          existingUser._id,
          {
            $set: {
              name: preservedName,
              role: "admin",
              status: "active",
              "totp.enabled": true,
              "totp.secret": encryptedSecret,
              "totp.lastUsedStep": null,
              "security.failedAttempts": 0,
              "security.lockUntil": null,
            },
          },
          { new: true, runValidators: true }
        );
      } catch (err) {
        if (err?.code === 11000) {
          throw new Error("Duplicate account conflict during admin refresh.");
        }
        throw new Error("Database update failed while refreshing admin account.");
      }

      if (!updatedDoc) {
        throw new Error("Admin account refresh failed: target account no longer exists.");
      }
      action = "refreshed";
    } else {
      let createdDoc;
      try {
        createdDoc = await userModel.create({
          name: DEFAULT_ADMIN_NAME,
          [parsed.type]: parsed.value,
          role: "admin",
          status: "active",
          totp: {
            enabled: true,
            secret: encryptedSecret,
            lastUsedStep: null,
          },
          security: {
            failedAttempts: 0,
            lockUntil: null,
          },
        });
      } catch (err) {
        if (err?.code === 11000) {
          throw new Error("Admin account already exists (duplicate identifier).");
        }
        throw new Error("Database insert failed while creating admin account.");
      }
      if (!createdDoc || !createdDoc._id) {
        throw new Error(
          "Admin account creation failed: database did not return a valid account."
        );
      }
      createdDocId = createdDoc._id;
      action = "created";
    }

    try {
      await renameFn(tempQrPath, qrOutputPath);
      tempQrPath = null;
    } catch (renameErr) {
      const rollbackSucceeded = await rollbackDatabase({
        userModel,
        createdDocId,
        existingUser,
        rollbackUpdate,
      });

      if (rollbackSucceeded) {
        throw new Error(
          "Failed to save QR code file; database changes were rolled back.",
          { cause: renameErr }
        );
      }

      throw new Error(
        "Failed to save QR code file; database rollback also failed.",
        { cause: renameErr }
      );
    }

    try {
      await chmodFn(qrOutputPath, 0o600);
    } catch (chmodErr) {
      let qrRecovered = false;
      if (previousQrBuffer !== null) {
        try {
          await writeFileFn(qrOutputPath, previousQrBuffer, {
            mode: previousQrMode,
          });
          qrRecovered = true;
        } catch {
          qrRecovered = false;
        }
      } else {
        try {
          await unlinkFn(qrOutputPath);
          qrRecovered = true;
        } catch {
          qrRecovered = false;
        }
      }

      const rollbackSucceeded = await rollbackDatabase({
        userModel,
        createdDocId,
        existingUser,
        rollbackUpdate,
      });

      if (qrRecovered && rollbackSucceeded) {
        throw new Error(
          "Failed to set permissions on QR code file; QR file and database changes were rolled back.",
          { cause: chmodErr }
        );
      }
      if (!qrRecovered && rollbackSucceeded) {
        throw new Error(
          "Failed to set permissions on QR code file; QR file recovery failed, database changes were rolled back.",
          { cause: chmodErr }
        );
      }
      if (qrRecovered && !rollbackSucceeded) {
        throw new Error(
          "Failed to set permissions on QR code file; QR file was recovered, database rollback failed.",
          { cause: chmodErr }
        );
      }

      throw new Error(
        "Failed to set permissions on QR code file; QR file recovery and database rollback both failed.",
        { cause: chmodErr }
      );
    }

    logger.info(
      `Admin account ${action} for ${parsed.type} identifier (${parsed.value}).`
    );
    logger.info(
      `QR code saved to ${qrOutputPath}. Scan it with Google Authenticator and delete the file.`
    );

    return {
      action,
      identifierType: parsed.type,
      identifier: parsed.value,
      qrOutputPath,
    };
  } finally {
    await safeUnlink(unlinkFn, tempQrPath);
    try {
      await disconnectDb();
    } catch {
      // Ignore disconnect cleanup errors so primary errors are preserved
    }
  }
}

const isMainModule =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule) {
  runAdminSetup()
    .then(() => {
      process.exitCode = 0;
    })
    .catch((err) => {
      console.error("Admin setup failed:", err?.message || "Unknown error");
      process.exitCode = 1;
    });
}
