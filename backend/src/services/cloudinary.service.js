import { configureCloudinary } from "../config/cloudinary.js";
import { env } from "../config/env.js";

/**
 * Return true when CLOUDINARY_URL is configured in the environment.
 */
export function isCloudinaryConfigured({ cloudinaryUrl = env.cloudinaryUrl } = {}) {
  return typeof cloudinaryUrl === "string" && cloudinaryUrl.trim().length > 0;
}

/**
 * Return the configured Cloudinary SDK client for image-management services.
 * Fails safely if Cloudinary is not configured.
 */
export function getCloudinaryClient(options = {}) {
  return configureCloudinary(options);
}
