import { v2 as cloudinary } from "cloudinary";
import { env } from "./env.js";

const CLOUDINARY_URL_REGEX = /^cloudinary:\/\/([^:@\s]+):([^:@\s]+)@([^:@\s/]+)$/;

let cachedClient = null;
let cachedUrl = null;

/**
 * Parse a Cloudinary connection URL into credentials without logging secrets.
 */
export function parseCloudinaryUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    throw new Error("Cloudinary is not configured.");
  }

  const trimmed = rawUrl.trim();
  const match = CLOUDINARY_URL_REGEX.exec(trimmed);
  if (!match) {
    throw new Error("Invalid Cloudinary configuration format.");
  }

  return {
    apiKey: decodeURIComponent(match[1]),
    apiSecret: decodeURIComponent(match[2]),
    cloudName: match[3],
  };
}

/**
 * Configure and return the Cloudinary v2 client.
 * Caches initialization per URL and performs no network requests on import.
 */
export function configureCloudinary({
  cloudinaryUrl = env.cloudinaryUrl,
  sdk = cloudinary,
} = {}) {
  const normalizedUrl =
    typeof cloudinaryUrl === "string" ? cloudinaryUrl.trim() : "";

  if (cachedClient && cachedUrl === normalizedUrl && sdk === cloudinary) {
    return cachedClient;
  }

  const { cloudName, apiKey, apiSecret } = parseCloudinaryUrl(normalizedUrl);

  sdk.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });

  if (sdk === cloudinary) {
    cachedClient = sdk;
    cachedUrl = normalizedUrl;
  }

  return sdk;
}

/**
 * Reset cached Cloudinary client state (intended for unit tests).
 */
export function resetCloudinaryConfig() {
  cachedClient = null;
  cachedUrl = null;
}
