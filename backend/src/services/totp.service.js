import { authenticator } from "otplib";
import QRCode from "qrcode";
import { decryptTotpSecret } from "./totp-encryption.service.js";

export const TOTP_ISSUER = "Nutrigram";
export const TOTP_DIGITS = 6;
export const TOTP_STEP_SECONDS = 30;
export const TOTP_WINDOW_STEPS = 1;
const SIX_DIGIT_TOKEN_REGEX = /^\d{6}$/;

/**
 * Generate a cryptographically secure Base32 TOTP secret (RFC 6238).
 */
export function generateTotpSecret() {
  return authenticator.generateSecret();
}

/**
 * Build a Google Authenticator-compatible otpauth:// provisioning URI.
 */
export function generateTotpUri({
  secret,
  identifier,
  issuer = TOTP_ISSUER,
} = {}) {
  const cleanSecret = typeof secret === "string" ? secret.trim() : "";
  const cleanIdentifier =
    typeof identifier === "string" ? identifier.trim() : "";
  const cleanIssuer = typeof issuer === "string" ? issuer.trim() : "";

  if (!cleanSecret) {
    throw new Error("TOTP secret is required to generate provisioning URI.");
  }
  if (!cleanIdentifier) {
    throw new Error(
      "Account identifier is required to generate provisioning URI."
    );
  }
  if (!cleanIssuer) {
    throw new Error("Issuer is required to generate provisioning URI.");
  }

  return authenticator.keyuri(cleanIdentifier, cleanIssuer, cleanSecret);
}

/**
 * Render an otpauth:// provisioning URI as a PNG QR code data URL.
 */
export async function generateQrCodeDataUrl(otpauthUrl) {
  const cleanUrl = typeof otpauthUrl === "string" ? otpauthUrl.trim() : "";
  if (!cleanUrl || !cleanUrl.startsWith("otpauth://")) {
    throw new Error("A valid otpauth:// URI is required to generate QR code.");
  }

  return QRCode.toDataURL(cleanUrl);
}

/**
 * Create a complete TOTP enrollment bundle (secret, otpauthUrl, qrCodeDataUrl).
 * Sensitive: never log the returned values.
 */
export async function createTotpEnrollment({ identifier } = {}) {
  const secret = generateTotpSecret();
  const otpauthUrl = generateTotpUri({
    secret,
    identifier,
    issuer: TOTP_ISSUER,
  });
  const qrCodeDataUrl = await generateQrCodeDataUrl(otpauthUrl);

  return {
    secret,
    otpauthUrl,
    qrCodeDataUrl,
  };
}

/**
 * Verify a 6-digit TOTP code against an AES-256-GCM encrypted secret payload
 * using RFC 6238 settings (SHA-1, 6 digits, 30s step, ±1 step window).
 *
 * Fails closed on any malformed input, decryption error, or invalid token.
 * Never logs or returns secret material.
 */
export function verifyTotpCode({
  token,
  encryptedSecret,
  now = Date.now(),
  encryptionKey,
} = {}) {
  const cleanToken = typeof token === "string" ? token.trim() : "";
  if (!SIX_DIGIT_TOKEN_REGEX.test(cleanToken)) {
    return {
      valid: false,
      matchedStep: null,
      reason: "INVALID_TOKEN_FORMAT",
    };
  }

  if (!Number.isFinite(now) || now < 0) {
    return {
      valid: false,
      matchedStep: null,
      reason: "INVALID_TIMESTAMP",
    };
  }

  if (!encryptedSecret || typeof encryptedSecret !== "object") {
    return {
      valid: false,
      matchedStep: null,
      reason: "MISSING_SECRET",
    };
  }

  let secret;
  try {
    secret = decryptTotpSecret(encryptedSecret, { key: encryptionKey });
  } catch {
    return {
      valid: false,
      matchedStep: null,
      reason: "DECRYPTION_FAILED",
    };
  }

  try {
    const isolatedAuth = authenticator.clone({
      algorithm: "sha1",
      digits: TOTP_DIGITS,
      step: TOTP_STEP_SECONDS,
      window: TOTP_WINDOW_STEPS,
      epoch: now,
    });

    const delta = isolatedAuth.checkDelta(cleanToken, secret);
    if (delta === null || !Number.isInteger(delta)) {
      return {
        valid: false,
        matchedStep: null,
        reason: "INVALID_CODE",
      };
    }

    const currentStep = Math.floor(now / (TOTP_STEP_SECONDS * 1000));
    return {
      valid: true,
      matchedStep: currentStep + delta,
      delta,
    };
  } catch {
    return {
      valid: false,
      matchedStep: null,
      reason: "VERIFICATION_FAILED",
    };
  }
}
