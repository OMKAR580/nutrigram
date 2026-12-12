import { rateLimit } from "express-rate-limit";

/**
 * General API rate limiter (120 requests per minute per visitor IP).
 */
export const generalRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      error: {
        code: "RATE_LIMIT_EXCEEDED",
        message: "Too many attempts. Try again later.",
      },
    });
  },
});
