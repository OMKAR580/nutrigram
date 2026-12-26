import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { Writable } from "node:stream";
import { v2 as cloudinarySdk } from "cloudinary";
import {
  configureCloudinary,
  parseCloudinaryUrl,
  resetCloudinaryConfig,
} from "../src/config/cloudinary.js";
import {
  PRODUCT_IMAGE_FOLDER,
  PRODUCT_IMAGE_MAX_HEIGHT,
  PRODUCT_IMAGE_MAX_WIDTH,
  getCloudinaryClient,
  isCloudinaryConfigured,
  uploadProductImage,
  deleteProductImage,
} from "../src/services/cloudinary.service.js";

const TEST_CLOUDINARY_URL = "cloudinary://testkey123:testsecret456@demo-cloud";

describe("Cloudinary configuration & service foundation", () => {
  beforeEach(() => {
    resetCloudinaryConfig();
  });

  it("parses valid CLOUDINARY_URL and decodes valid percent-encoded credentials", () => {
    const parsed = parseCloudinaryUrl(TEST_CLOUDINARY_URL);
    assert.deepEqual(parsed, {
      apiKey: "testkey123",
      apiSecret: "testsecret456",
      cloudName: "demo-cloud",
    });

    const encoded = parseCloudinaryUrl(
      "cloudinary://key%2B1:sec%2Fret%3D@demo-cloud"
    );
    assert.deepEqual(encoded, {
      apiKey: "key+1",
      apiSecret: "sec/ret=",
      cloudName: "demo-cloud",
    });
  });

  it("configures the Cloudinary SDK with secure=true using injected SDK mock", () => {
    const configCalls = [];
    const mockSdk = {
      config(opts) {
        configCalls.push(opts);
      },
    };

    const client = configureCloudinary({
      cloudinaryUrl: TEST_CLOUDINARY_URL,
      sdk: mockSdk,
    });

    assert.equal(client, mockSdk);
    assert.equal(configCalls.length, 1);
    assert.deepEqual(configCalls[0], {
      cloud_name: "demo-cloud",
      api_key: "testkey123",
      api_secret: "testsecret456",
      secure: true,
    });
  });

  it("reuses cached Cloudinary client on repeated calls with the same URL", () => {
    const first = getCloudinaryClient({ cloudinaryUrl: TEST_CLOUDINARY_URL });
    const second = getCloudinaryClient({ cloudinaryUrl: TEST_CLOUDINARY_URL });

    assert.equal(first, cloudinarySdk);
    assert.equal(second, first);
    assert.equal(cloudinarySdk.config().cloud_name, "demo-cloud");
    assert.equal(cloudinarySdk.config().secure, true);
  });

  it("fails safely when CLOUDINARY_URL is missing or empty", () => {
    assert.equal(isCloudinaryConfigured({ cloudinaryUrl: "" }), false);
    assert.equal(isCloudinaryConfigured({ cloudinaryUrl: TEST_CLOUDINARY_URL }), true);

    assert.throws(
      () => getCloudinaryClient({ cloudinaryUrl: "" }),
      /Cloudinary is not configured/
    );
    assert.throws(
      () => getCloudinaryClient({ cloudinaryUrl: "   " }),
      /Cloudinary is not configured/
    );
  });

  it("rejects invalid CLOUDINARY_URL and malformed percent-encoding without leaking credentials", () => {
    const badUrls = [
      "http://mykey123:mysecret456@bad-cloud/extra",
      "cloudinary://mykey123%ZZ:mysecret456@demo-cloud",
      "cloudinary://mykey123:mysecret456%E0%A4%A@demo-cloud",
    ];

    for (const badUrl of badUrls) {
      assert.throws(
        () => getCloudinaryClient({ cloudinaryUrl: badUrl }),
        (err) => {
          assert.match(err.message, /Invalid Cloudinary configuration format/);
          assert.equal(err.message.includes("mykey123"), false);
          assert.equal(err.message.includes("mysecret456"), false);
          assert.equal(err.message.includes(badUrl), false);
          return true;
        }
      );
    }
  });
});

function createMockUploadClient({ callbackArgs = null, throwSync = false, emitStreamError = null } = {}) {
  const calls = [];
  const writtenChunks = [];

  const client = {
    uploader: {
      upload_stream(options, cb) {
        calls.push(options);
        if (throwSync) {
          throw new Error("Simulated secret-containing sync error api_secret=xyz");
        }

        const writable = new Writable({
          write(chunk, _encoding, next) {
            writtenChunks.push(chunk);
            next();
          },
          final(next) {
            next();
            if (emitStreamError) {
              writable.emit("error", emitStreamError);
            } else if (callbackArgs) {
              cb(...callbackArgs);
            }
          },
        });
        return writable;
      },
    },
  };

  return { client, calls, writtenChunks };
}

describe("Cloudinary product image upload service", () => {
  const sampleBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

  it("uploads buffer to nutrigram/products with 1200x1200 limit transformation and returns only url and publicId", async () => {
    const { client, calls, writtenChunks } = createMockUploadClient({
      callbackArgs: [
        null,
        {
          secure_url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/products/atta.webp",
          public_id: "nutrigram/products/atta",
          api_key: "should-not-leak",
          signature: "internal-sig",
        },
      ],
    });

    const result = await uploadProductImage(sampleBuffer, "image/jpeg", {
      client,
    });

    assert.deepEqual(result, {
      url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/products/atta.webp",
      publicId: "nutrigram/products/atta",
    });
    assert.deepEqual(Object.keys(result).sort(), ["publicId", "url"]);
    assert.equal(Buffer.concat(writtenChunks).equals(sampleBuffer), true);

    assert.equal(calls.length, 1);
    assert.equal(calls[0].folder, PRODUCT_IMAGE_FOLDER);
    assert.equal(calls[0].resource_type, "image");
    assert.equal(calls[0].transformation[0].width, PRODUCT_IMAGE_MAX_WIDTH);
    assert.equal(calls[0].transformation[0].height, PRODUCT_IMAGE_MAX_HEIGHT);
    assert.equal(calls[0].transformation[0].crop, "limit");
  });

  it("rejects invalid buffer and unsupported MIME arguments", async () => {
    const { client } = createMockUploadClient();

    await assert.rejects(
      () => uploadProductImage(null, "image/jpeg", { client }),
      (err) => err.statusCode === 400 && err.code === "INVALID_IMAGE_BUFFER"
    );
    await assert.rejects(
      () => uploadProductImage(Buffer.alloc(0), "image/jpeg", { client }),
      (err) => err.statusCode === 400 && err.code === "INVALID_IMAGE_BUFFER"
    );
    await assert.rejects(
      () => uploadProductImage(sampleBuffer, "application/pdf", { client }),
      (err) => err.statusCode === 400 && err.code === "UNSUPPORTED_IMAGE_TYPE"
    );
  });

  it("handles Cloudinary callback errors, stream errors, and sync throws without leaking credentials", async () => {
    const callbackErrClient = createMockUploadClient({
      callbackArgs: [new Error("Upload failed with api_secret=supersecret123")],
    }).client;
    await assert.rejects(
      () => uploadProductImage(sampleBuffer, "image/png", { client: callbackErrClient }),
      (err) => {
        assert.equal(err.statusCode, 502);
        assert.equal(err.code, "IMAGE_UPLOAD_FAILED");
        assert.equal(err.message.includes("supersecret123"), false);
        return true;
      }
    );

    const streamErrClient = createMockUploadClient({
      emitStreamError: new Error("Stream failed api_key=secretkey"),
    }).client;
    await assert.rejects(
      () => uploadProductImage(sampleBuffer, "image/png", { client: streamErrClient }),
      (err) => err.statusCode === 502 && err.code === "IMAGE_UPLOAD_FAILED"
    );

    const syncErrClient = createMockUploadClient({ throwSync: true }).client;
    await assert.rejects(
      () => uploadProductImage(sampleBuffer, "image/webp", { client: syncErrClient }),
      (err) =>
        err.statusCode === 502 &&
        err.code === "IMAGE_UPLOAD_FAILED" &&
        !err.message.includes("xyz")
    );
  });

  it("rejects missing, non-HTTPS, non-Cloudinary, or incomplete responses", async () => {
    const badResponses = [
      null,
      {},
      {
        secure_url: "http://res.cloudinary.com/demo/image/upload/v1/a.jpg",
        public_id: "nutrigram/products/a",
      },
      {
        secure_url: "https://evil.example.com/a.jpg",
        public_id: "nutrigram/products/a",
      },
      {
        secure_url: "https://res.cloudinary.com/demo/image/upload/v1/a.jpg",
        public_id: "",
      },
    ];

    for (const badResult of badResponses) {
      const { client } = createMockUploadClient({
        callbackArgs: [null, badResult],
      });
      await assert.rejects(
        () => uploadProductImage(sampleBuffer, "image/jpeg", { client }),
        (err) => err.statusCode === 502 && err.code === "INVALID_UPLOAD_RESPONSE"
      );
    }
  });

  it("fails safely when Cloudinary is not configured", async () => {
    await assert.rejects(
      () => uploadProductImage(sampleBuffer, "image/jpeg", { cloudinaryUrl: "" }),
      (err) => err.statusCode === 503 && err.code === "CLOUDINARY_NOT_CONFIGURED"
    );
  });
});

describe("Cloudinary product image delete service", () => {
  function createMockDeleteClient({ callbackArgs = null, throwSync = false } = {}) {
    const calls = [];
    const client = {
      uploader: {
        destroy(publicId, options, cb) {
          calls.push({ publicId, options });
          if (throwSync) {
            throw new Error("Destroy failed with api_secret=topsecret");
          }
          cb(...callbackArgs);
        },
      },
    };
    return { client, calls };
  }

  it("deletes a product image in nutrigram/products/ with resource_type=image and invalidate=true", async () => {
    const { client, calls } = createMockDeleteClient({
      callbackArgs: [null, { result: "ok" }],
    });

    const res = await deleteProductImage("  nutrigram/products/atta-1kg  ", {
      client,
    });

    assert.deepEqual(res, {
      publicId: "nutrigram/products/atta-1kg",
      deleted: true,
      alreadyMissing: false,
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].publicId, "nutrigram/products/atta-1kg");
    assert.deepEqual(calls[0].options, {
      resource_type: "image",
      invalidate: true,
    });
  });

  it("treats 'not found' as an idempotent deletion success", async () => {
    const { client } = createMockDeleteClient({
      callbackArgs: [null, { result: "not found" }],
    });

    const res = await deleteProductImage("nutrigram/products/missing-id", {
      client,
    });

    assert.deepEqual(res, {
      publicId: "nutrigram/products/missing-id",
      deleted: false,
      alreadyMissing: true,
    });
  });

  it("rejects empty, non-string, and out-of-scope publicId values with 400", async () => {
    const { client, calls } = createMockDeleteClient();

    const invalidIds = [
      "",
      "   ",
      null,
      undefined,
      12345,
      "nutrigram/logo/store-logo",
      "nutrigram/products/",
      "nutrigram/products/../logo/store-logo",
      "other-folder/image",
    ];

    for (const id of invalidIds) {
      await assert.rejects(
        () => deleteProductImage(id, { client }),
        (err) => err.statusCode === 400 && err.code === "INVALID_IMAGE_PUBLIC_ID"
      );
    }

    assert.equal(calls.length, 0);
  });

  it("fails safely when Cloudinary is not configured", async () => {
    await assert.rejects(
      () =>
        deleteProductImage("nutrigram/products/atta-1kg", {
          cloudinaryUrl: "",
        }),
      (err) => err.statusCode === 503 && err.code === "CLOUDINARY_NOT_CONFIGURED"
    );
  });

  it("handles callback errors, sync throws, and unexpected responses without leaking secrets", async () => {
    const cbErrClient = createMockDeleteClient({
      callbackArgs: [new Error("Cloudinary error api_key=secret123")],
    }).client;
    await assert.rejects(
      () =>
        deleteProductImage("nutrigram/products/atta-1kg", {
          client: cbErrClient,
        }),
      (err) =>
        err.statusCode === 502 &&
        err.code === "IMAGE_DELETE_FAILED" &&
        !err.message.includes("secret123")
    );

    const syncErrClient = createMockDeleteClient({ throwSync: true }).client;
    await assert.rejects(
      () =>
        deleteProductImage("nutrigram/products/atta-1kg", {
          client: syncErrClient,
        }),
      (err) =>
        err.statusCode === 502 &&
        err.code === "IMAGE_DELETE_FAILED" &&
        !err.message.includes("topsecret")
    );

    for (const badResult of [null, {}, { result: "error" }]) {
      const badResClient = createMockDeleteClient({
        callbackArgs: [null, badResult],
      }).client;
      await assert.rejects(
        () =>
          deleteProductImage("nutrigram/products/atta-1kg", {
            client: badResClient,
          }),
        (err) =>
          err.statusCode === 502 && err.code === "INVALID_DELETE_RESPONSE"
      );
    }
  });
});

