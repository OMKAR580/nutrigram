import { generateSecret, generateURI } from "otplib";
import QRCode from "qrcode";

export const TOTP_ISSUER = "Nutrigram";

/**
 * Generate a cryptographically secure Base32 TOTP secret (RFC 6238).
 */
export function generateTotpSecret() {
  return generateSecret();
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

  return generateURI({
    issuer: cleanIssuer,
    label: cleanIdentifier,
    secret: cleanSecret,
  });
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
