import { rateLimit } from "express-rate-limit";

function rateLimitExceededHandler(_req, res) {
  res.status(429).json({
    success: false,
    error: {
      code: "RATE_LIMIT_EXCEEDED",
      message: "Too many attempts. Try again later.",
    },
  });
}

/**
 * General API rate limiter (120 requests per minute per visitor IP).
 */
export const generalRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: rateLimitExceededHandler,
});

/**
 * Create a stricter rate limiter for authentication/signup endpoints
 * (40 requests per 15 minutes per visitor IP per Section 14).
 */
export function createAuthRateLimiter({
  windowMs = 15 * 60 * 1000,
  limit = 40,
} = {}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: rateLimitExceededHandler,
  });
}

export const authRateLimiter = createAuthRateLimiter();
