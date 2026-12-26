import { AppError } from "./appError.js";

export const MAX_IMAGE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB
export const ALLOWED_IMAGE_MIME_TYPES = Object.freeze([
  "image/jpeg",
  "image/png",
  "image/webp",
]);
export const BAD_IMAGE_MESSAGE = "Upload a JPG, PNG or WebP image under 2 MB";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Inspect buffer magic bytes to detect JPEG, PNG, or WebP format.
 * Returns the detected MIME type or null if unrecognized.
 */
export function detectImageFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return null;
  }

  // JPEG: FF D8 FF
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= PNG_SIGNATURE.length &&
    PNG_SIGNATURE.every((byte, idx) => buffer[idx] === byte)
  ) {
    return "image/png";
  }

  // WebP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

/**
 * Validate an uploaded image file's buffer size, MIME type, and magic-byte signature.
 * Never trusts file extensions or client-supplied MIME types alone.
 */
export function validateImageFile(file) {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    throw new AppError(400, "INVALID_IMAGE_BUFFER", BAD_IMAGE_MESSAGE);
  }

  if (file.buffer.length > MAX_IMAGE_SIZE_BYTES) {
    throw new AppError(413, "IMAGE_TOO_LARGE", BAD_IMAGE_MESSAGE);
  }

  if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype)) {
    throw new AppError(400, "UNSUPPORTED_IMAGE_TYPE", BAD_IMAGE_MESSAGE);
  }

  const detectedMime = detectImageFormat(file.buffer);
  if (!detectedMime) {
    throw new AppError(400, "INVALID_IMAGE_SIGNATURE", BAD_IMAGE_MESSAGE);
  }

  if (detectedMime !== file.mimetype) {
    throw new AppError(400, "IMAGE_MIME_MISMATCH", BAD_IMAGE_MESSAGE);
  }

  return {
    mimeType: detectedMime,
    size: file.buffer.length,
  };
}
