import crypto from "node:crypto";
import { env } from "../config/env.js";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const KEY_BYTES = 32;
const HEX_64_REGEX = /^[0-9a-fA-F]{64}$/;
const BASE64_REGEX = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * Resolve and validate the 32-byte AES-256-GCM key from options or env.
 * Never exposes the key value in error messages.
 */
function resolveEncryptionKey(explicitKey) {
  const rawKey =
    explicitKey !== undefined ? explicitKey : env.totpEncryptionKey;

  if (typeof rawKey !== "string" || !rawKey.trim()) {
    throw new Error("TOTP encryption key is not configured.");
  }

  const trimmed = rawKey.trim();
  if (!HEX_64_REGEX.test(trimmed)) {
    throw new Error(
      "TOTP encryption key must be a 64-character hexadecimal string."
    );
  }

  const keyBuffer = Buffer.from(trimmed, "hex");
  if (keyBuffer.length !== KEY_BYTES) {
    throw new Error("TOTP encryption key must decode to 32 bytes.");
  }

  return keyBuffer;
}

function decodeStrictBase64(value, fieldName) {
  if (
    typeof value !== "string" ||
    !value ||
    value.length % 4 !== 0 ||
    !BASE64_REGEX.test(value)
  ) {
    throw new Error(`Invalid TOTP encrypted payload: malformed ${fieldName}.`);
  }
  return Buffer.from(value, "base64");
}

/**
 * Encrypt a plaintext TOTP secret using AES-256-GCM with a fresh 12-byte IV.
 * Returns Base64-encoded { ciphertext, iv, authTag } matching User.totp.secret.
 */
export function encryptTotpSecret(secret, options = {}) {
  if (typeof secret !== "string" || !secret.trim()) {
    throw new Error("TOTP secret must be a non-empty string.");
  }

  const key = resolveEncryptionKey(options.key);
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(secret, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    ciphertext: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
  };
}

/**
 * Decrypt and authenticate an AES-256-GCM encrypted TOTP secret payload.
 */
export function decryptTotpSecret(encryptedPayload, options = {}) {
  if (!encryptedPayload || typeof encryptedPayload !== "object") {
    throw new Error("Invalid TOTP encrypted payload.");
  }

  const key = resolveEncryptionKey(options.key);
  const { ciphertext, iv, authTag } = encryptedPayload;

  const ciphertextBuf = decodeStrictBase64(ciphertext, "ciphertext");
  const ivBuf = decodeStrictBase64(iv, "iv");
  const authTagBuf = decodeStrictBase64(authTag, "authTag");

  if (ivBuf.length !== IV_BYTES) {
    throw new Error("Invalid TOTP encrypted payload: invalid IV length.");
  }
  if (authTagBuf.length !== AUTH_TAG_BYTES) {
    throw new Error(
      "Invalid TOTP encrypted payload: invalid authentication tag length."
    );
  }
  if (ciphertextBuf.length === 0) {
    throw new Error("Invalid TOTP encrypted payload: empty ciphertext.");
  }

  try {
    const decipher = crypto.createDecipheriv(ALGORITHM, key, ivBuf);
    decipher.setAuthTag(authTagBuf);

    const decrypted = Buffer.concat([
      decipher.update(ciphertextBuf),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    throw new Error("Failed to decrypt TOTP secret.");
  }
}
