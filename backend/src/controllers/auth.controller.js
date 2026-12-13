import { z } from "zod";
import {
  registerCustomer,
  verifyCustomerSignup,
  loginUser,
} from "../services/auth.service.js";
import { sendSuccess } from "../utils/apiResponse.js";
import {
  setSessionCookie,
  clearSessionCookie,
} from "../utils/sessionCookie.js";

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

export const verifyRegisterSchema = {
  body: z.object({
    identifier: z
      .string({ required_error: "Email or mobile number is required" })
      .trim()
      .min(1, "Email or mobile number is required")
      .max(100, "Identifier cannot exceed 100 characters"),
    code: z
      .string({ required_error: "Verification code is required" })
      .trim()
      .regex(
        /^\d{6}$/,
        "Invalid or expired code. Check your authenticator app."
      ),
  }),
};

export const loginSchema = {
  body: z.object({
    identifier: z
      .string({ required_error: "Email or mobile number is required" })
      .trim()
      .min(1, "Email or mobile number is required")
      .max(100, "Identifier cannot exceed 100 characters"),
    code: z
      .string({ required_error: "Authentication code is required" })
      .trim()
      .regex(/^\d{6}$/, "Invalid details or code"),
  }),
};

/**
 * Create authentication route controllers with injectable services for testing.
 */
export function createAuthController({
  registerUser = registerCustomer,
  verifySignup = verifyCustomerSignup,
  loginAccount = loginUser,
  setCookie = setSessionCookie,
  clearCookie = clearSessionCookie,
} = {}) {
  return {
    async register(req, res, next) {
      try {
        const result = await registerUser(req.body);
        return sendSuccess(res, result, 201);
      } catch (err) {
        return next(err);
      }
    },

    async verifyRegister(req, res, next) {
      try {
        const { user, token } = await verifySignup(req.body);
        setCookie(res, token);
        return sendSuccess(res, user, 200);
      } catch (err) {
        return next(err);
      }
    },

    async login(req, res, next) {
      try {
        const { user, token } = await loginAccount(req.body);
        setCookie(res, token);
        return sendSuccess(res, user, 200);
      } catch (err) {
        return next(err);
      }
    },

    me(req, res) {
      if (!req.user) {
        return sendSuccess(res, null, 200);
      }

      return sendSuccess(
        res,
        {
          name: req.user.name ?? null,
          email: req.user.email ?? null,
          phone: req.user.mobile ?? null,
          role: req.user.role,
        },
        200
      );
    },

    logout(_req, res) {
      clearCookie(res);
      return sendSuccess(res, null, 200);
    },
  };
}
