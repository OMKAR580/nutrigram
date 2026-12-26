import { AppError } from "./appError.js";

export const MAX_IMAGE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB
export const ALLOWED_IMAGE_MIME_TYPES = Object.freeze([
  "image/jpeg",
  "image/png",
  "image/webp",
]);
export const BAD_IMAGE_MESSAGE = "Upload a JPG, PNG or WebP image under 2 MB";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_IHDR_LENGTH = 13;
const PNG_MIN_LENGTH = 8 + 4 + 4 + PNG_IHDR_LENGTH + 4; // 33 bytes
const PNG_ALLOWED_BIT_DEPTHS_BY_COLOR_TYPE = new Map([
  [0, new Set([1, 2, 4, 8, 16])],
  [2, new Set([8, 16])],
  [3, new Set([1, 2, 4, 8])],
  [4, new Set([8, 16])],
  [6, new Set([8, 16])],
]);
const WEBP_VALID_CHUNKS = new Set(["VP8 ", "VP8L", "VP8X"]);

function isValidJpegStructure(buffer) {
  if (
    buffer.length < 6 ||
    buffer[0] !== 0xff ||
    buffer[1] !== 0xd8 ||
    buffer[2] !== 0xff
  ) {
    return false;
  }

  let offset = 2;
  let hasValidSegment = false;

  while (offset < buffer.length) {
    if (buffer[offset] !== 0xff) {
      return hasValidSegment;
    }

    while (offset < buffer.length && buffer[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= buffer.length) {
      return false;
    }

    const marker = buffer[offset];
    offset += 1;

    if (marker === 0x00 || marker === 0xd8) {
      return false;
    }

    // Standalone markers (RST0-RST7, TEM, EOI) have no 2-byte length field
    if (
      marker === 0x01 ||
      marker === 0xd9 ||
      (marker >= 0xd0 && marker <= 0xd7)
    ) {
      if (marker === 0xd9) {
        return hasValidSegment;
      }
      continue;
    }

    // Variable-length marker segment requires 2-byte big-endian length >= 2
    if (offset + 2 > buffer.length) {
      return false;
    }
    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buffer.length) {
      return false;
    }

    hasValidSegment = true;
    offset += segmentLength;

    // SOS (0xDA) marks start of entropy-coded scan data
    if (marker === 0xda) {
      return true;
    }
  }

  return hasValidSegment;
}

function isValidPngStructure(buffer) {
  if (buffer.length < PNG_MIN_LENGTH) {
    return false;
  }

  if (!PNG_SIGNATURE.every((byte, idx) => buffer[idx] === byte)) {
    return false;
  }

  const ihdrLength = buffer.readUInt32BE(8);
  const chunkType = buffer.subarray(12, 16).toString("ascii");
  if (ihdrLength !== PNG_IHDR_LENGTH || chunkType !== "IHDR") {
    return false;
  }

  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  const bitDepth = buffer[24];
  const colorType = buffer[25];
  const compression = buffer[26];
  const filter = buffer[27];
  const interlace = buffer[28];

  const allowedBitDepths = PNG_ALLOWED_BIT_DEPTHS_BY_COLOR_TYPE.get(colorType);

  return (
    width > 0 &&
    height > 0 &&
    Boolean(allowedBitDepths?.has(bitDepth)) &&
    compression === 0 &&
    filter === 0 &&
    (interlace === 0 || interlace === 1)
  );
}

function isValidWebpStructure(buffer) {
  if (buffer.length < 20) {
    return false;
  }

  if (
    buffer.subarray(0, 4).toString("ascii") !== "RIFF" ||
    buffer.subarray(8, 12).toString("ascii") !== "WEBP"
  ) {
    return false;
  }

  const riffSize = buffer.readUInt32LE(4);
  if (riffSize < 12 || riffSize + 8 !== buffer.length) {
    return false;
  }

  const firstChunkType = buffer.subarray(12, 16).toString("ascii");
  if (!WEBP_VALID_CHUNKS.has(firstChunkType)) {
    return false;
  }

  const firstChunkSize = buffer.readUInt32LE(16);
  return firstChunkSize > 0 && 20 + firstChunkSize <= buffer.length;
}

/**
 * Inspect buffer magic bytes and structural headers to detect JPEG, PNG, or WebP.
 * Returns the detected MIME type or null if unrecognized or structurally invalid.
 */
export function detectImageFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return null;
  }

  if (isValidJpegStructure(buffer)) {
    return "image/jpeg";
  }

  if (isValidPngStructure(buffer)) {
    return "image/png";
  }

  if (isValidWebpStructure(buffer)) {
    return "image/webp";
  }

  return null;
}

/**
 * Validate an uploaded image file's buffer size, MIME type, and structural signature.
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
