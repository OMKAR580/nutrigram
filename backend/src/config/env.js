import dotenv from "dotenv";
import { z } from "zod";

if (process.env.NODE_ENV !== "test" && !process.env.NODE_TEST_CONTEXT) {
  dotenv.config();
}

const mongoUriPattern = /^mongodb(\+srv)?:\/\/.+/;
const hex64Pattern = /^[0-9a-fA-F]{64}$/;
const cloudinaryUrlPattern = /^cloudinary:\/\/([^:@\s]+):([^:@\s]+)@([^:@\s/]+)$/;
const whatsappNumberPattern = /^\d{10,15}$/;
const adminEmailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const adminMobileDigitsPattern = /^\d{11,13}$/;

function isValidAdminIdentifier(value) {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.includes("@")) {
    return trimmed.length <= 100 && adminEmailPattern.test(trimmed.toLowerCase());
  }
  const cleaned = trimmed.replace(/[\s\-()+]/g, "");
  const normalized = /^\d{10}$/.test(cleaned) ? `91${cleaned}` : cleaned;
  return adminMobileDigitsPattern.test(normalized);
}

/**
 * Parse and validate a Cloudinary URL including percent-encoded credentials,
 * without ever exposing credentials in error messages.
 */
export function parseCloudinaryCredentials(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    throw new Error("Cloudinary is not configured.");
  }

  const match = cloudinaryUrlPattern.exec(rawUrl.trim());
  if (!match) {
    throw new Error("Invalid Cloudinary configuration format.");
  }

  let apiKey;
  let apiSecret;
  try {
    apiKey = decodeURIComponent(match[1]);
    apiSecret = decodeURIComponent(match[2]);
  } catch {
    throw new Error("Invalid Cloudinary configuration format.");
  }

  if (!apiKey || !apiSecret) {
    throw new Error("Invalid Cloudinary configuration format.");
  }

  return {
    apiKey,
    apiSecret,
    cloudName: match[3],
  };
}

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    MONGODB_URI: z.string().trim().optional().default(""),
    JWT_SECRET: z.string().trim().optional().default(""),
    TOTP_ENCRYPTION_KEY: z.string().trim().optional().default(""),
    CLOUDINARY_URL: z.string().trim().optional().default(""),
    OWNER_WHATSAPP_NUMBER: z.string().trim().optional().default(""),
    ADMIN_IDENTIFIER: z.string().trim().optional().default(""),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production" && !data.MONGODB_URI) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["MONGODB_URI"],
        message: "MONGODB_URI is required in production",
      });
    }

    if (data.MONGODB_URI && !mongoUriPattern.test(data.MONGODB_URI)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["MONGODB_URI"],
        message: "MONGODB_URI must start with mongodb:// or mongodb+srv://",
      });
    }

    if (data.NODE_ENV === "production" && !data.TOTP_ENCRYPTION_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["TOTP_ENCRYPTION_KEY"],
        message: "TOTP_ENCRYPTION_KEY is required in production",
      });
    }

    if (
      data.TOTP_ENCRYPTION_KEY &&
      !hex64Pattern.test(data.TOTP_ENCRYPTION_KEY)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["TOTP_ENCRYPTION_KEY"],
        message:
          "TOTP_ENCRYPTION_KEY must be exactly 64 hexadecimal characters",
      });
    }

    if (data.NODE_ENV === "production" && !data.JWT_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["JWT_SECRET"],
        message: "JWT_SECRET is required in production",
      });
    }

    if (data.JWT_SECRET && data.JWT_SECRET.length < 32) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["JWT_SECRET"],
        message: "JWT_SECRET must be at least 32 characters",
      });
    }

    if (data.NODE_ENV === "production" && !data.CLOUDINARY_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["CLOUDINARY_URL"],
        message: "CLOUDINARY_URL is required in production",
      });
    }

    if (data.CLOUDINARY_URL) {
      try {
        parseCloudinaryCredentials(data.CLOUDINARY_URL);
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["CLOUDINARY_URL"],
          message:
            "CLOUDINARY_URL must match cloudinary://<api_key>:<api_secret>@<cloud_name>",
        });
      }
    }

    if (data.NODE_ENV === "production" && !data.OWNER_WHATSAPP_NUMBER) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["OWNER_WHATSAPP_NUMBER"],
        message: "OWNER_WHATSAPP_NUMBER is required in production",
      });
    }

    if (
      data.OWNER_WHATSAPP_NUMBER &&
      !whatsappNumberPattern.test(data.OWNER_WHATSAPP_NUMBER)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["OWNER_WHATSAPP_NUMBER"],
        message:
          "OWNER_WHATSAPP_NUMBER must contain 10 to 15 digits with country code and no + sign",
      });
    }

    if (data.NODE_ENV === "production" && !data.ADMIN_IDENTIFIER) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["ADMIN_IDENTIFIER"],
        message: "ADMIN_IDENTIFIER is required in production",
      });
    }

    if (data.ADMIN_IDENTIFIER && !isValidAdminIdentifier(data.ADMIN_IDENTIFIER)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["ADMIN_IDENTIFIER"],
        message:
          "ADMIN_IDENTIFIER must be a valid email address or mobile number",
      });
    }
  });

/**
 * Parse and validate environment variables using Zod.
 * Fails fast with clear configuration errors without exposing secret values.
 */
export function parseEnv(rawEnv = process.env) {
  const result = envSchema.safeParse(rawEnv);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `- ${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${details}`);
  }

  return {
    nodeEnv: result.data.NODE_ENV,
    port: result.data.PORT,
    mongodbUri: result.data.MONGODB_URI,
    jwtSecret: result.data.JWT_SECRET,
    totpEncryptionKey: result.data.TOTP_ENCRYPTION_KEY,
    cloudinaryUrl: result.data.CLOUDINARY_URL,
    ownerWhatsappNumber: result.data.OWNER_WHATSAPP_NUMBER,
    adminIdentifier: result.data.ADMIN_IDENTIFIER,
  };
}

export const env = parseEnv(process.env);
