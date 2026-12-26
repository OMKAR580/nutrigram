import { configureCloudinary } from "../config/cloudinary.js";
import { env } from "../config/env.js";
import { CLOUDINARY_URL_PREFIX } from "../models/Product.js";
import { AppError } from "../utils/appError.js";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  BAD_IMAGE_MESSAGE,
} from "../utils/imageValidation.js";

export const PRODUCT_IMAGE_FOLDER = "nutrigram/products";
export const PRODUCT_IMAGE_MAX_WIDTH = 1200;
export const PRODUCT_IMAGE_MAX_HEIGHT = 1200;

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

/**
 * Upload a validated in-memory image buffer to Cloudinary's nutrigram/products folder.
 * Returns only { url, publicId } matching Product.image.
 */
export async function uploadProductImage(fileBuffer, mimeType, options = {}) {
  if (!Buffer.isBuffer(fileBuffer) || fileBuffer.length === 0) {
    throw new AppError(
      400,
      "INVALID_IMAGE_BUFFER",
      "Valid image buffer is required."
    );
  }

  if (
    typeof mimeType !== "string" ||
    !ALLOWED_IMAGE_MIME_TYPES.includes(mimeType)
  ) {
    throw new AppError(400, "UNSUPPORTED_IMAGE_TYPE", BAD_IMAGE_MESSAGE);
  }

  let client;
  try {
    client =
      options.client ||
      getCloudinaryClient({
        cloudinaryUrl: options.cloudinaryUrl,
        sdk: options.sdk,
      });
  } catch {
    throw new AppError(
      503,
      "CLOUDINARY_NOT_CONFIGURED",
      "Image storage is not configured."
    );
  }

  const uploadOptions = {
    folder: PRODUCT_IMAGE_FOLDER,
    resource_type: "image",
    transformation: [
      {
        width: PRODUCT_IMAGE_MAX_WIDTH,
        height: PRODUCT_IMAGE_MAX_HEIGHT,
        crop: "limit",
        quality: "auto",
        fetch_format: "auto",
      },
    ],
  };

  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (appError) => {
      if (!settled) {
        settled = true;
        reject(appError);
      }
    };

    try {
      const stream = client.uploader.upload_stream(
        uploadOptions,
        (err, result) => {
          if (err) {
            return fail(
              new AppError(502, "IMAGE_UPLOAD_FAILED", "Failed to upload image.")
            );
          }

          const secureUrl =
            typeof result?.secure_url === "string"
              ? result.secure_url.trim()
              : "";
          const publicId =
            typeof result?.public_id === "string"
              ? result.public_id.trim()
              : "";

          if (
            !secureUrl.startsWith(CLOUDINARY_URL_PREFIX) ||
            publicId.length === 0
          ) {
            return fail(
              new AppError(
                502,
                "INVALID_UPLOAD_RESPONSE",
                "Invalid response from image storage."
              )
            );
          }

          if (!settled) {
            settled = true;
            resolve({ url: secureUrl, publicId });
          }
          return undefined;
        }
      );

      if (typeof stream?.on === "function") {
        stream.on("error", () => {
          fail(
            new AppError(502, "IMAGE_UPLOAD_FAILED", "Failed to upload image.")
          );
        });
      }

      if (typeof stream?.end !== "function") {
        fail(
          new AppError(502, "IMAGE_UPLOAD_FAILED", "Failed to upload image.")
        );
        return;
      }

      stream.end(fileBuffer);
    } catch {
      fail(new AppError(502, "IMAGE_UPLOAD_FAILED", "Failed to upload image."));
    }
  });
}
