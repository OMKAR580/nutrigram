import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import {
  MAX_IMAGE_SIZE_BYTES,
  BAD_IMAGE_MESSAGE,
  detectImageFormat,
  validateImageFile,
} from "../src/utils/imageValidation.js";
import {
  createUploadSingleImage,
  uploadSingleImage,
} from "../src/middleware/upload.middleware.js";
import { errorHandler } from "../src/middleware/error.middleware.js";
import { sendSuccess } from "../src/utils/apiResponse.js";

// Structurally valid synthetic JPEG: SOI (FF D8) + APP0 segment (FF E0, len 16) + EOI (FF D9)
const VALID_JPEG_BUF = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
]);

// Structurally valid synthetic PNG: 8-byte signature + 13-byte IHDR chunk (1x1 RGBA) + 4-byte CRC
const VALID_PNG_BUF = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, // IHDR
  0x00, 0x00, 0x00, 0x01, // width = 1
  0x00, 0x00, 0x00, 0x01, // height = 1
  0x08, 0x06, 0x00, 0x00, 0x00, // 8-bit RGBA, standard compression/filter/interlace
  0x1f, 0x15, 0xc4, 0x89, // CRC
]);

// Structurally valid synthetic WebP: RIFF (size=16) + WEBP + VP8  chunk (size=4) + 4 bytes payload
const VALID_WEBP_BUF = (() => {
  const buf = Buffer.alloc(24);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(16, 4);
  buf.write("WEBP", 8, "ascii");
  buf.write("VP8 ", 12, "ascii");
  buf.writeUInt32LE(4, 16);
  buf.writeUInt32LE(0x12345678, 20);
  return buf;
})();

describe("Image magic-byte & structural validation", () => {
  it("detects structurally valid JPEG, PNG, and WebP buffers", () => {
    assert.equal(detectImageFormat(VALID_JPEG_BUF), "image/jpeg");
    assert.equal(detectImageFormat(VALID_PNG_BUF), "image/png");
    assert.equal(detectImageFormat(VALID_WEBP_BUF), "image/webp");
  });

  it("rejects JPEG containing only 3 signature bytes or truncated JPEG header", () => {
    // Only FF D8 FF
    assert.equal(detectImageFormat(Buffer.from([0xff, 0xd8, 0xff])), null);
    // Marker with missing length byte
    assert.equal(
      detectImageFormat(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00])),
      null
    );
    // Marker declaring length 16 but truncated at 10 bytes
    assert.equal(
      detectImageFormat(
        Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
      ),
      null
    );

    assert.throws(
      () =>
        validateImageFile({
          mimetype: "image/jpeg",
          buffer: Buffer.from([0xff, 0xd8, 0xff]),
        }),
      (err) => err.statusCode === 400 && err.code === "INVALID_IMAGE_SIGNATURE"
    );
  });

  it("rejects PNG containing only its 8-byte signature or truncated/invalid IHDR", () => {
    // 8-byte signature only
    assert.equal(detectImageFormat(VALID_PNG_BUF.subarray(0, 8)), null);
    // Truncated IHDR (25 bytes instead of 33)
    assert.equal(detectImageFormat(VALID_PNG_BUF.subarray(0, 25)), null);
    // Invalid chunk type (not IHDR)
    const badChunk = Buffer.from(VALID_PNG_BUF);
    badChunk.write("IDAT", 12, "ascii");
    assert.equal(detectImageFormat(badChunk), null);
    // Zero width in IHDR
    const zeroWidth = Buffer.from(VALID_PNG_BUF);
    zeroWidth.writeUInt32BE(0, 16);
    assert.equal(detectImageFormat(zeroWidth), null);

    assert.throws(
      () =>
        validateImageFile({
          mimetype: "image/png",
          buffer: VALID_PNG_BUF.subarray(0, 8),
        }),
      (err) => err.statusCode === 400 && err.code === "INVALID_IMAGE_SIGNATURE"
    );
  });

  it("validates PNG bitDepth and colorType as compatible pairs", () => {
    const validPairs = [
      [0, 1],
      [0, 2],
      [0, 4],
      [0, 8],
      [0, 16],
      [2, 8],
      [2, 16],
      [3, 1],
      [3, 2],
      [3, 4],
      [3, 8],
      [4, 8],
      [4, 16],
      [6, 8],
      [6, 16],
    ];

    for (const [colorType, bitDepth] of validPairs) {
      const buf = Buffer.from(VALID_PNG_BUF);
      buf[24] = bitDepth;
      buf[25] = colorType;
      assert.equal(
        detectImageFormat(buf),
        "image/png",
        `Expected colorType=${colorType}, bitDepth=${bitDepth} to be valid`
      );
    }

    const invalidPairs = [
      [6, 1],
      [6, 4],
      [2, 4],
      [2, 1],
      [3, 16],
      [4, 4],
      [1, 8],
      [5, 8],
    ];

    for (const [colorType, bitDepth] of invalidPairs) {
      const buf = Buffer.from(VALID_PNG_BUF);
      buf[24] = bitDepth;
      buf[25] = colorType;
      assert.equal(
        detectImageFormat(buf),
        null,
        `Expected colorType=${colorType}, bitDepth=${bitDepth} to be rejected`
      );
    }
  });

  it("rejects WebP containing only RIFF/WEBP, invalid RIFF size, or truncated chunk", () => {
    // Only 12-byte RIFF....WEBP
    assert.equal(detectImageFormat(VALID_WEBP_BUF.subarray(0, 12)), null);

    // Invalid RIFF size
    const badRiffSize = Buffer.from(VALID_WEBP_BUF);
    badRiffSize.writeUInt32LE(999, 4);
    assert.equal(detectImageFormat(badRiffSize), null);

    // Truncated WebP chunk (chunkSize claims 100 bytes but buffer only has 4)
    const truncatedChunk = Buffer.from(VALID_WEBP_BUF);
    truncatedChunk.writeUInt32LE(100, 16);
    assert.equal(detectImageFormat(truncatedChunk), null);

    // Non-WEBP RIFF container (WAVE)
    assert.equal(
      detectImageFormat(Buffer.from("RIFF\x10\x00\x00\x00WAVEfmt \x04\x00\x00\x00\x00\x00\x00\x00", "ascii")),
      null
    );

    assert.throws(
      () =>
        validateImageFile({
          mimetype: "image/webp",
          buffer: VALID_WEBP_BUF.subarray(0, 12),
        }),
      (err) => err.statusCode === 400 && err.code === "INVALID_IMAGE_SIGNATURE"
    );
  });

  it("rejects empty buffers and MIME/signature mismatches", () => {
    assert.equal(detectImageFormat(Buffer.alloc(0)), null);
    assert.equal(
      detectImageFormat(Buffer.from("MZ\x90\x00executable", "ascii")),
      null
    );

    assert.throws(
      () => validateImageFile({ mimetype: "image/jpeg", buffer: Buffer.alloc(0) }),
      (err) => err.statusCode === 400 && err.code === "INVALID_IMAGE_BUFFER"
    );

    assert.throws(
      () => validateImageFile({ mimetype: "image/jpeg", buffer: VALID_PNG_BUF }),
      (err) => err.statusCode === 400 && err.code === "IMAGE_MIME_MISMATCH"
    );
  });
});

describe("Image upload Multer middleware", () => {
  const servers = [];

  after(() => {
    for (const srv of servers) {
      srv.close();
    }
  });

  function setupUploadApp() {
    let nextReachedCount = 0;
    const app = express();

    app.post("/upload", uploadSingleImage, (req, res) => {
      nextReachedCount += 1;
      return sendSuccess(res, {
        hasBuffer: Buffer.isBuffer(req.file?.buffer),
        hasDiskPath: req.file?.path !== undefined,
        validatedImage: req.validatedImage,
      });
    });

    app.post(
      "/upload-optional",
      createUploadSingleImage({ required: false }),
      (req, res) => {
        return sendSuccess(res, { hasFile: Boolean(req.file) });
      }
    );

    app.use(errorHandler);

    const srv = app.listen(0);
    servers.push(srv);
    return {
      port: srv.address().port,
      getNextReachedCount: () => nextReachedCount,
    };
  }

  it("accepts structurally valid JPEG, PNG, and WebP uploads in memory", async () => {
    const { port, getNextReachedCount } = setupUploadApp();

    const cases = [
      { buf: VALID_JPEG_BUF, type: "image/jpeg", name: "photo.jpg" },
      { buf: VALID_PNG_BUF, type: "image/png", name: "logo.png" },
      { buf: VALID_WEBP_BUF, type: "image/webp", name: "banner.webp" },
    ];

    for (const c of cases) {
      const form = new FormData();
      form.append("image", new Blob([c.buf], { type: c.type }), c.name);

      const res = await fetch(`http://127.0.0.1:${port}/upload`, {
        method: "POST",
        body: form,
      });
      const body = await res.json();

      assert.equal(res.status, 200);
      assert.equal(body.success, true);
      assert.equal(body.data.hasBuffer, true);
      assert.equal(body.data.hasDiskPath, false);
      assert.equal(body.data.validatedImage.mimeType, c.type);
      assert.equal(body.data.validatedImage.size, c.buf.length);
    }

    assert.equal(getNextReachedCount(), 3);
  });

  it("rejects files exceeding 2 MB with 413 IMAGE_TOO_LARGE", async () => {
    const { port, getNextReachedCount } = setupUploadApp();
    const oversized = Buffer.concat([
      VALID_JPEG_BUF,
      Buffer.alloc(MAX_IMAGE_SIZE_BYTES + 1 - VALID_JPEG_BUF.length),
    ]);

    const form = new FormData();
    form.append("image", new Blob([oversized], { type: "image/jpeg" }), "big.jpg");

    const res = await fetch(`http://127.0.0.1:${port}/upload`, {
      method: "POST",
      body: form,
    });
    const body = await res.json();

    assert.equal(res.status, 413);
    assert.equal(body.success, false);
    assert.equal(body.error.code, "IMAGE_TOO_LARGE");
    assert.equal(body.error.message, BAD_IMAGE_MESSAGE);
    assert.equal(getNextReachedCount(), 0);
  });

  it("rejects multiple files and unsupported MIME types without calling next handler", async () => {
    const { port, getNextReachedCount } = setupUploadApp();

    const multiForm = new FormData();
    multiForm.append(
      "image",
      new Blob([VALID_JPEG_BUF], { type: "image/jpeg" }),
      "one.jpg"
    );
    multiForm.append(
      "image",
      new Blob([VALID_PNG_BUF], { type: "image/png" }),
      "two.png"
    );

    const multiRes = await fetch(`http://127.0.0.1:${port}/upload`, {
      method: "POST",
      body: multiForm,
    });
    assert.equal(multiRes.status, 400);
    assert.equal((await multiRes.json()).error.code, "TOO_MANY_FILES");

    const pdfForm = new FormData();
    pdfForm.append(
      "image",
      new Blob([Buffer.from("%PDF-1.4")], { type: "application/pdf" }),
      "fake.jpg"
    );

    const pdfRes = await fetch(`http://127.0.0.1:${port}/upload`, {
      method: "POST",
      body: pdfForm,
    });
    assert.equal(pdfRes.status, 400);
    assert.equal((await pdfRes.json()).error.code, "UNSUPPORTED_IMAGE_TYPE");

    assert.equal(getNextReachedCount(), 0);
  });

  it("rejects minimal-signature-only spoofed uploads and handles missing files", async () => {
    const { port, getNextReachedCount } = setupUploadApp();

    const spoofForm = new FormData();
    spoofForm.append(
      "image",
      new Blob([Buffer.from([0xff, 0xd8, 0xff])], { type: "image/jpeg" }),
      "minimal.jpg"
    );

    const spoofRes = await fetch(`http://127.0.0.1:${port}/upload`, {
      method: "POST",
      body: spoofForm,
    });
    const spoofBody = await spoofRes.json();
    assert.equal(spoofRes.status, 400);
    assert.equal(spoofBody.error.code, "INVALID_IMAGE_SIGNATURE");
    assert.equal(spoofBody.error.message, BAD_IMAGE_MESSAGE);

    const missingRes = await fetch(`http://127.0.0.1:${port}/upload`, {
      method: "POST",
      body: new FormData(),
    });
    assert.equal(missingRes.status, 400);
    assert.equal((await missingRes.json()).error.code, "IMAGE_REQUIRED");
    assert.equal(getNextReachedCount(), 0);

    const optRes = await fetch(`http://127.0.0.1:${port}/upload-optional`, {
      method: "POST",
      body: new FormData(),
    });
    assert.equal(optRes.status, 200);
    assert.equal((await optRes.json()).data.hasFile, false);
  });
});
