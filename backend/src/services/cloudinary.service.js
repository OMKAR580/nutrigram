import { configureCloudinary } from "../config/cloudinary.js";
import { env } from "../config/env.js";
import { CLOUDINARY_URL_PREFIX } from "../models/Product.js";
import { AppError } from "../utils/appError.js";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  BAD_IMAGE_MESSAGE,
} from "../utils/imageValidation.js";

export const PRODUCT_IMAGE_FOLDER = "nutrigram/products";
export const STORE_LOGO_FOLDER = "nutrigram/logo";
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

function resolveCloudinaryClient(options = {}) {
  try {
    return (
      options.client ||
      getCloudinaryClient({
        cloudinaryUrl: options.cloudinaryUrl,
        sdk: options.sdk,
      })
    );
  } catch {
    throw new AppError(
      503,
      "CLOUDINARY_NOT_CONFIGURED",
      "Image storage is not configured."
    );
  }
}

async function uploadImageToFolder(fileBuffer, mimeType, folder, options = {}) {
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

  const client = resolveCloudinaryClient(options);

  const uploadOptions = {
    folder,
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

/**
 * Upload a validated in-memory image buffer to Cloudinary's nutrigram/products folder.
 * Returns only { url, publicId } matching Product.image.
 */
export async function uploadProductImage(fileBuffer, mimeType, options = {}) {
  return uploadImageToFolder(fileBuffer, mimeType, PRODUCT_IMAGE_FOLDER, options);
}

/**
 * Upload a validated in-memory image buffer to Cloudinary's nutrigram/logo folder.
 * Returns only { url, publicId }.
 */
export async function uploadStoreLogo(fileBuffer, mimeType, options = {}) {
  return uploadImageToFolder(fileBuffer, mimeType, STORE_LOGO_FOLDER, options);
}

const PRODUCT_IMAGE_PREFIX = `${PRODUCT_IMAGE_FOLDER}/`;
const STORE_LOGO_PREFIX = `${STORE_LOGO_FOLDER}/`;

async function deleteImageFromFolder(
  publicId,
  folderPrefix,
  invalidIdMessage,
  options = {}
) {
  const cleanPublicId = typeof publicId === "string" ? publicId.trim() : "";

  if (
    !cleanPublicId ||
    !cleanPublicId.startsWith(folderPrefix) ||
    cleanPublicId.length <= folderPrefix.length ||
    cleanPublicId.includes("..")
  ) {
    throw new AppError(400, "INVALID_IMAGE_PUBLIC_ID", invalidIdMessage);
  }

  const client = resolveCloudinaryClient(options);

  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (appError) => {
      if (!settled) {
        settled = true;
        reject(appError);
      }
    };

    try {
      const maybePromise = client.uploader.destroy(
        cleanPublicId,
        {
          resource_type: "image",
          invalidate: true,
        },
        (err, result) => {
          if (err) {
            return fail(
              new AppError(
                502,
                "IMAGE_DELETE_FAILED",
                "Failed to delete image."
              )
            );
          }

          if (result?.result === "ok") {
            if (!settled) {
              settled = true;
              resolve({
                publicId: cleanPublicId,
                deleted: true,
                alreadyMissing: false,
              });
            }
            return undefined;
          }

          if (result?.result === "not found") {
            if (!settled) {
              settled = true;
              resolve({
                publicId: cleanPublicId,
                deleted: false,
                alreadyMissing: true,
              });
            }
            return undefined;
          }

          return fail(
            new AppError(
              502,
              "INVALID_DELETE_RESPONSE",
              "Invalid response from image storage."
            )
          );
        }
      );

      if (maybePromise && typeof maybePromise.catch === "function") {
        maybePromise.catch(() => {
          fail(
            new AppError(502, "IMAGE_DELETE_FAILED", "Failed to delete image.")
          );
        });
      }
    } catch {
      fail(new AppError(502, "IMAGE_DELETE_FAILED", "Failed to delete image."));
    }
  });
}

/**
 * Delete a product image from Cloudinary's nutrigram/products/ folder.
 * Treats "not found" as an idempotent success.
 */
export async function deleteProductImage(publicId, options = {}) {
  return deleteImageFromFolder(
    publicId,
    PRODUCT_IMAGE_PREFIX,
    "Invalid product image identifier.",
    options
  );
}

/**
 * Delete a store logo image from Cloudinary's nutrigram/logo/ folder.
 * Treats "not found" as an idempotent success.
 */
export async function deleteStoreLogo(publicId, options = {}) {
  return deleteImageFromFolder(
    publicId,
    STORE_LOGO_PREFIX,
    "Invalid store logo identifier.",
    options
  );
}
