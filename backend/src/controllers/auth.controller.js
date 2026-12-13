import { z } from "zod";
import { registerCustomer } from "../services/auth.service.js";
import { sendSuccess } from "../utils/apiResponse.js";

export const registerSchema = {
  body: z.object({
    name: z
      .string({ required_error: "Name is required" })
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(80, "Name cannot exceed 80 characters"),
    identifier: z
      .string({ required_error: "Email or mobile number is required" })
      .trim()
      .min(1, "Email or mobile number is required")
      .max(100, "Identifier cannot exceed 100 characters"),
  }),
};

/**
 * Create authentication route controllers with injectable services for testing.
 */
export function createAuthController({ registerUser = registerCustomer } = {}) {
  return {
    async register(req, res, next) {
      try {
        const result = await registerUser(req.body);
        return sendSuccess(res, result, 201);
      } catch (err) {
        return next(err);
      }
    },
  };
}
