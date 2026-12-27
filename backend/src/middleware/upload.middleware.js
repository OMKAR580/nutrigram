import multer from "multer";
import { AppError } from "../utils/appError.js";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  BAD_IMAGE_MESSAGE,
  MAX_IMAGE_SIZE_BYTES,
  validateImageFile,
} from "../utils/imageValidation.js";

export const IMAGE_FIELD_NAME = "image";

/**
 * Build a Multer instance configured with memory storage, 2 MB limit,
 * single-file limit, and preliminary MIME filtering.
 */
export function createImageUploadMulter() {
  return multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_IMAGE_SIZE_BYTES,
      files: 1,
      parts: 5,
    },
    fileFilter(_req, file, cb) {
      if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype)) {
        return cb(
          new AppError(400, "UNSUPPORTED_IMAGE_TYPE", BAD_IMAGE_MESSAGE)
        );
      }
      return cb(null, true);
    },
  });
}

/**
 * Translate Multer errors into standardized AppError instances.
 */
export function translateMulterError(err) {
  if (err instanceof AppError) {
    return err;
  }

  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return new AppError(413, "IMAGE_TOO_LARGE", BAD_IMAGE_MESSAGE);
    }
    if (
      err.code === "LIMIT_FILE_COUNT" ||
      err.code === "LIMIT_UNEXPECTED_FILE"
    ) {
      return new AppError(400, "TOO_MANY_FILES", BAD_IMAGE_MESSAGE);
    }
  }

  return new AppError(400, "UPLOAD_ERROR", BAD_IMAGE_MESSAGE);
}

/**
 * Reusable Express middleware for uploading and validating a single image
 * in memory using MIME + magic-byte signature verification.
 */
export function createUploadSingleImage({ required = true } = {}) {
  const upload = createImageUploadMulter().single(IMAGE_FIELD_NAME);

  return function uploadSingleImageMiddleware(req, res, next) {
    upload(req, res, (err) => {
      if (err) {
        return next(translateMulterError(err));
      }

      if (!req.file) {
        if (required) {
          return next(new AppError(400, "IMAGE_REQUIRED", BAD_IMAGE_MESSAGE));
        }
        return next();
      }

      try {
        req.validatedImage = validateImageFile(req.file);
        return next();
      } catch (validationErr) {
        return next(validationErr);
      }
    });
  };
}

export const uploadSingleImage = createUploadSingleImage({ required: true });
