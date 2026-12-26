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

const VALID_JPEG_BUF = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const VALID_PNG_BUF = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
]);
const VALID_WEBP_BUF = Buffer.concat([
  Buffer.from("RIFF", "ascii"),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from("WEBP", "ascii"),
  Buffer.from("VP8 ", "ascii"),
]);

describe("Image magic-byte & buffer validation", () => {
  it("detects valid JPEG, PNG, and WebP signatures", () => {
    assert.equal(detectImageFormat(VALID_JPEG_BUF), "image/jpeg");
    assert.equal(detectImageFormat(VALID_PNG_BUF), "image/png");
    assert.equal(detectImageFormat(VALID_WEBP_BUF), "image/webp");
  });

  it("rejects empty, truncated, or unrecognized buffers", () => {
    assert.equal(detectImageFormat(Buffer.alloc(0)), null);
    assert.equal(detectImageFormat(Buffer.from([0xff, 0xd8])), null);
    assert.equal(detectImageFormat(VALID_PNG_BUF.subarray(0, 7)), null);
    assert.equal(detectImageFormat(VALID_WEBP_BUF.subarray(0, 11)), null);
    assert.equal(
      detectImageFormat(Buffer.from("RIFF\x00\x00\x00\x00WAVE", "ascii")),
      null
    );
    assert.equal(
      detectImageFormat(Buffer.from("MZ\x90\x00executable", "ascii")),
      null
    );

    assert.throws(
      () => validateImageFile({ mimetype: "image/jpeg", buffer: Buffer.alloc(0) }),
      (err) => err.statusCode === 400 && err.code === "INVALID_IMAGE_BUFFER"
    );
  });

  it("rejects MIME/signature mismatches and invalid signatures", () => {
    assert.throws(
      () => validateImageFile({ mimetype: "image/jpeg", buffer: VALID_PNG_BUF }),
      (err) => err.statusCode === 400 && err.code === "IMAGE_MIME_MISMATCH"
    );

    assert.throws(
      () =>
        validateImageFile({
          mimetype: "image/png",
          buffer: Buffer.from("not-a-png"),
        }),
      (err) => err.statusCode === 400 && err.code === "INVALID_IMAGE_SIGNATURE"
    );

    assert.throws(
      () =>
        validateImageFile({
          mimetype: "image/webp",
          buffer: Buffer.from("RIFF\x00\x00\x00\x00WAVE", "ascii"),
        }),
      (err) => err.statusCode === 400 && err.code === "INVALID_IMAGE_SIGNATURE"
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

  it("accepts valid JPEG, PNG, and WebP uploads in memory without writing to disk", async () => {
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

    // Multiple files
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
    const multiBody = await multiRes.json();
    assert.equal(multiRes.status, 400);
    assert.equal(multiBody.error.code, "TOO_MANY_FILES");

    // Unsupported MIME type even with .jpg filename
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
    const pdfBody = await pdfRes.json();
    assert.equal(pdfRes.status, 400);
    assert.equal(pdfBody.error.code, "UNSUPPORTED_IMAGE_TYPE");

    assert.equal(getNextReachedCount(), 0);
  });

  it("rejects spoofed .jpg file with invalid magic bytes and handles missing files", async () => {
    const { port, getNextReachedCount } = setupUploadApp();

    // Program renamed to .jpg with browser-declared image/jpeg
    const spoofForm = new FormData();
    spoofForm.append(
      "image",
      new Blob([Buffer.from("MZ-not-a-jpeg-file")], { type: "image/jpeg" }),
      "malware.jpg"
    );

    const spoofRes = await fetch(`http://127.0.0.1:${port}/upload`, {
      method: "POST",
      body: spoofForm,
    });
    const spoofBody = await spoofRes.json();
    assert.equal(spoofRes.status, 400);
    assert.equal(spoofBody.error.code, "INVALID_IMAGE_SIGNATURE");
    assert.equal(spoofBody.error.message, BAD_IMAGE_MESSAGE);

    // Missing required image
    const emptyForm = new FormData();
    const missingRes = await fetch(`http://127.0.0.1:${port}/upload`, {
      method: "POST",
      body: emptyForm,
    });
    const missingBody = await missingRes.json();
    assert.equal(missingRes.status, 400);
    assert.equal(missingBody.error.code, "IMAGE_REQUIRED");
    assert.equal(getNextReachedCount(), 0);

    // Optional upload allows missing image
    const optRes = await fetch(`http://127.0.0.1:${port}/upload-optional`, {
      method: "POST",
      body: new FormData(),
    });
    const optBody = await optRes.json();
    assert.equal(optRes.status, 200);
    assert.equal(optBody.data.hasFile, false);
  });
});
