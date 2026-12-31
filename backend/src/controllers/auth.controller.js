import { z } from "zod";
import {
  registerCustomer,
  verifyCustomerSignup,
  loginUser,
} from "../services/auth.service.js";
import { User } from "../models/User.js";
import { AppError } from "../utils/appError.js";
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

const AVATAR_PRESET_REGEX =
  /^avatar:(sprout|wheat|leaf|sun|teddy-1|teddy-2|teddy-3|teddy-4)$/;
const AVATAR_DATA_URL_REGEX =
  /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;

export const avatarSchema = {
  body: z.object({
    avatarUrl: z
      .string()
      .trim()
      .max(150000, "Avatar image is too large")
      .refine(
        (val) =>
          AVATAR_PRESET_REGEX.test(val) || AVATAR_DATA_URL_REGEX.test(val),
        "Invalid avatar format"
      )
      .nullable(),
  }),
};

/**
 * Create authentication route controllers with injectable services for testing.
 */
export function createAuthController({
  registerUser = registerCustomer,
  verifySignup = verifyCustomerSignup,
  loginAccount = loginUser,
  userModel = User,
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
          ...(req.user.avatarUrl ? { avatarUrl: req.user.avatarUrl } : {}),
        },
        200
      );
    },

    async updateAvatar(req, res, next) {
      try {
        if (!req.user?._id) {
          throw new AppError(401, "UNAUTHORIZED", "Please log in");
        }

        const updated = await userModel.findByIdAndUpdate(
          req.user._id,
          { $set: { avatarUrl: req.body.avatarUrl ?? null } },
          {
            new: true,
            select: "_id name email mobile role avatarUrl",
          }
        );

        if (!updated) {
          throw new AppError(401, "UNAUTHORIZED", "Please log in");
        }

        return sendSuccess(
          res,
          {
            name: updated.name ?? null,
            email: updated.email ?? null,
            phone: updated.mobile ?? null,
            role: updated.role,
            avatarUrl: updated.avatarUrl ?? null,
          },
          200
        );
      } catch (err) {
        return next(err);
      }
    },

    logout(_req, res) {
      clearCookie(res);
      return sendSuccess(res, null, 200);
    },
  };
}
