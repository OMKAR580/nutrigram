import jwt from "jsonwebtoken";
import { z } from "zod";
import { env } from "../config/env.js";
import { USER_ROLES } from "../models/User.js";

export const JWT_ALGORITHM = "HS256";
export const JWT_EXPIRES_IN = "7d";
const MIN_SECRET_LENGTH = 32;

const verifiedClaimsSchema = z.object({
  sub: z.string().trim().min(1),
  role: z.enum(USER_ROLES),
  iat: z.number().int().optional(),
  exp: z.number().int(),
});

/**
 * Resolve and validate the HMAC signing secret without exposing it in errors.
 */
function resolveJwtSecret(explicitSecret) {
  const rawSecret =
    explicitSecret !== undefined ? explicitSecret : env.jwtSecret;

  if (typeof rawSecret !== "string" || !rawSecret.trim()) {
    throw new Error("JWT secret is not configured.");
  }

  const trimmed = rawSecret.trim();
  if (trimmed.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `JWT secret must be at least ${MIN_SECRET_LENGTH} characters.`
    );
  }

  return trimmed;
}

/**
 * Sign an HS256 JWT containing only user identity (sub) and role.
 * Never logs tokens or secrets.
 */
export function signAuthToken({ userId, role } = {}, options = {}) {
  const cleanUserId =
    userId !== undefined && userId !== null ? String(userId).trim() : "";

  if (!cleanUserId) {
    throw new Error("User ID is required to sign an authentication token.");
  }

  if (!USER_ROLES.includes(role)) {
    throw new Error("A valid user role is required to sign a token.");
  }

  const secret = resolveJwtSecret(options.secret);

  return jwt.sign({ sub: cleanUserId, role }, secret, {
    algorithm: JWT_ALGORITHM,
    expiresIn: options.expiresIn ?? JWT_EXPIRES_IN,
  });
}

/**
 * Verify an HS256 JWT and validate its required claims.
 * Fails closed on invalid, expired, or malformed tokens without leaking secrets.
 */
export function verifyAuthToken(token, options = {}) {
  const secret = resolveJwtSecret(options.secret);

  const cleanToken = typeof token === "string" ? token.trim() : "";
  if (!cleanToken) {
    return {
      valid: false,
      claims: null,
      reason: "MISSING_TOKEN",
    };
  }

  let decoded;
  try {
    decoded = jwt.verify(cleanToken, secret, {
      algorithms: [JWT_ALGORITHM],
    });
  } catch (err) {
    const reason =
      err?.name === "TokenExpiredError" ? "TOKEN_EXPIRED" : "INVALID_TOKEN";
    return {
      valid: false,
      claims: null,
      reason,
    };
  }

  const parsedClaims = verifiedClaimsSchema.safeParse(decoded);
  if (!parsedClaims.success) {
    return {
      valid: false,
      claims: null,
      reason: "INVALID_CLAIMS",
    };
  }

  return {
    valid: true,
    claims: {
      userId: parsedClaims.data.sub,
      role: parsedClaims.data.role,
      iat: parsedClaims.data.iat,
      exp: parsedClaims.data.exp,
    },
  };
}
