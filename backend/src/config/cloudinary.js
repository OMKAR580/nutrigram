import { v2 as cloudinary } from "cloudinary";
import { env, parseCloudinaryCredentials } from "./env.js";

let cachedClient = null;
let cachedUrl = null;

/**
 * Parse a Cloudinary connection URL into credentials without logging secrets.
 */
export const parseCloudinaryUrl = parseCloudinaryCredentials;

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
