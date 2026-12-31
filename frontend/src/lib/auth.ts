import type { UserRole } from "@/types/auth";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_DIGITS_REGEX = /^\d{11,13}$/;
const TOTP_CODE_REGEX = /^\d{6}$/;

export interface NameValidationResult {
  valid: boolean;
  name?: string;
  error?: string;
}

export interface IdentifierValidationResult {
  valid: boolean;
  normalized?: string;
  type?: "email" | "mobile";
  error?: string;
}

export interface TotpValidationResult {
  valid: boolean;
  code?: string;
  error?: string;
}

/**
 * Validate customer name per backend registerSchema (2-80 trimmed characters).
 */
export function validateName(raw: unknown): NameValidationResult {
  if (typeof raw !== "string") {
    return {
      valid: false,
      error: "Name is required.",
    };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      valid: false,
      error: "Name is required.",
    };
  }

  if (trimmed.length < 2) {
    return {
      valid: false,
      error: "Name must be at least 2 characters.",
    };
  }

  if (trimmed.length > 80) {
    return {
      valid: false,
      error: "Name cannot exceed 80 characters.",
    };
  }

  return { valid: true, name: trimmed };
}

/**
 * Validate and normalize an email or mobile identifier per Section 9.1
 * of the Nutrigram Developer Specification.
 */
export function validateIdentifier(raw: unknown): IdentifierValidationResult {
  if (typeof raw !== "string") {
    return {
      valid: false,
      error: "Email or mobile number is required.",
    };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      valid: false,
      error: "Email or mobile number is required.",
    };
  }

  if (trimmed.includes("@")) {
    const email = trimmed.toLowerCase();
    if (email.length > 100 || !EMAIL_REGEX.test(email)) {
      return {
        valid: false,
        error: "Enter a valid email address or mobile number.",
      };
    }
    return { valid: true, normalized: email, type: "email" };
  }

  const cleaned = trimmed.replace(/[\s\-()+]/g, "");
  const normalizedMobile = /^\d{10}$/.test(cleaned) ? `91${cleaned}` : cleaned;

  if (!MOBILE_DIGITS_REGEX.test(normalizedMobile)) {
    return {
      valid: false,
      error: "Enter a valid email address or mobile number.",
    };
  }

  return { valid: true, normalized: normalizedMobile, type: "mobile" };
}

/**
 * Validate a 6-digit Google Authenticator TOTP code.
 */
export function validateTotpCode(raw: unknown): TotpValidationResult {
  if (typeof raw !== "string") {
    return {
      valid: false,
      error: "Authentication code is required.",
    };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      valid: false,
      error: "Authentication code is required.",
    };
  }

  if (!TOTP_CODE_REGEX.test(trimmed)) {
    return {
      valid: false,
      error: "Enter the 6-digit code from your authenticator app.",
    };
  }

  return { valid: true, code: trimmed };
}

/**
 * Check whether a returnTo path is a safe internal relative path.
 * Rejects protocol-relative URLs (//example.com), absolute URLs, backslashes,
 * control characters, and /auth loops.
 */
export function isSafeInternalPath(raw: unknown): raw is string {
  if (typeof raw !== "string") {
    return false;
  }

  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return false;
  }

  if (/[\r\n\t\\]/.test(trimmed) || trimmed.includes("://")) {
    return false;
  }

  return true;
}

/**
 * Resolve post-login destination based strictly on the backend-authenticated role:
 * - Admin always goes to /admin (customer returnTo is ignored).
 * - Customer goes to a safe non-admin returnTo if provided, otherwise /.
 */
export function resolvePostLoginRedirect(
  role: UserRole,
  rawReturnTo?: string | null
): string {
  if (role === "admin") {
    return "/admin";
  }

  if (isSafeInternalPath(rawReturnTo)) {
    const lower = rawReturnTo.toLowerCase();
    const isAdminPath = lower === "/admin" || lower.startsWith("/admin/") || lower.startsWith("/admin?");
    const isAuthPath = lower === "/auth" || lower.startsWith("/auth/") || lower.startsWith("/auth?") || lower === "/login";
    if (!isAdminPath && !isAuthPath) {
      return rawReturnTo;
    }
  }

  return "/";
}

