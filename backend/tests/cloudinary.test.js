import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { v2 as cloudinarySdk } from "cloudinary";
import {
  configureCloudinary,
  parseCloudinaryUrl,
  resetCloudinaryConfig,
} from "../src/config/cloudinary.js";
import {
  getCloudinaryClient,
  isCloudinaryConfigured,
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

