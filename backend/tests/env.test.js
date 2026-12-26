import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseEnv } from "../src/config/env.js";

describe("Environment configuration validation", () => {
  it("uses safe defaults in development when optional vars are omitted", () => {
    const parsed = parseEnv({});
    assert.equal(parsed.nodeEnv, "development");
    assert.equal(parsed.port, 4000);
    assert.equal(parsed.mongodbUri, "");
  });

  it("coerces PORT string to an integer", () => {
    const parsed = parseEnv({ PORT: "5050" });
    assert.equal(parsed.port, 5050);
  });

  it("fails fast in production when MONGODB_URI is missing", () => {
    assert.throws(
      () => parseEnv({ NODE_ENV: "production" }),
      /MONGODB_URI is required in production/
    );
  });

  it("rejects invalid MONGODB_URI schemes", () => {
    assert.throws(
      () => parseEnv({ MONGODB_URI: "http://localhost:27017/nutrigram" }),
      /MONGODB_URI must start with mongodb:\/\/ or mongodb\+srv:\/\//
    );
  });

  it("rejects out-of-range PORT values", () => {
    assert.throws(() => parseEnv({ PORT: "99999" }), /Invalid environment/);
  });

  it("fails fast in production when TOTP_ENCRYPTION_KEY is missing", () => {
    assert.throws(
      () =>
        parseEnv({
          NODE_ENV: "production",
          MONGODB_URI: "mongodb+srv://user:pass@cluster.mongodb.net/nutrigram",
        }),
      /TOTP_ENCRYPTION_KEY is required in production/
    );
  });

  it("rejects TOTP_ENCRYPTION_KEY that is not 64 hex characters without leaking the value", () => {
    const badKey = "not-a-valid-hex-secret-value";
    assert.throws(
      () => parseEnv({ TOTP_ENCRYPTION_KEY: badKey }),
      (err) => {
        assert.match(
          err.message,
          /TOTP_ENCRYPTION_KEY must be exactly 64 hexadecimal characters/
        );
        assert.equal(err.message.includes(badKey), false);
        return true;
      }
    );
  });

  it("fails fast in production when JWT_SECRET is missing", () => {
    assert.throws(
      () =>
        parseEnv({
          NODE_ENV: "production",
          MONGODB_URI: "mongodb+srv://user:pass@cluster.mongodb.net/nutrigram",
          TOTP_ENCRYPTION_KEY: "a".repeat(64),
        }),
      /JWT_SECRET is required in production/
    );
  });

  it("rejects weak JWT_SECRET shorter than 32 characters without leaking the value", () => {
    const weakSecret = "too-short-secret";
    assert.throws(
      () => parseEnv({ JWT_SECRET: weakSecret }),
      (err) => {
        assert.match(err.message, /JWT_SECRET must be at least 32 characters/);
        assert.equal(err.message.includes(weakSecret), false);
        return true;
      }
    );
  });

  it("allows empty CLOUDINARY_URL in development and test environments", () => {
    const devEnv = parseEnv({ NODE_ENV: "development", CLOUDINARY_URL: "" });
    const testEnv = parseEnv({ NODE_ENV: "test", CLOUDINARY_URL: "" });

    assert.equal(devEnv.cloudinaryUrl, "");
    assert.equal(testEnv.cloudinaryUrl, "");
  });

  it("fails fast in production when CLOUDINARY_URL is missing", () => {
    assert.throws(
      () =>
        parseEnv({
          NODE_ENV: "production",
          MONGODB_URI: "mongodb+srv://user:pass@cluster.mongodb.net/nutrigram",
          TOTP_ENCRYPTION_KEY: "a".repeat(64),
          JWT_SECRET: "b".repeat(64),
        }),
      /CLOUDINARY_URL is required in production/
    );
  });

  it("rejects invalid CLOUDINARY_URL and malformed percent-encoding without leaking credentials", () => {
    const badUrls = [
      "https://secretkey:secretpass@res.cloudinary.com/cloud",
      "cloudinary://secretkey%ZZ:secretpass@demo-cloud",
      "cloudinary://secretkey:secretpass%E0%A4%A@demo-cloud",
    ];
    for (const badUrl of badUrls) {
      assert.throws(
        () => parseEnv({ CLOUDINARY_URL: badUrl }),
        (err) => {
          assert.match(err.message, /CLOUDINARY_URL must match/);
          assert.equal(err.message.includes("secretkey"), false);
          assert.equal(err.message.includes("secretpass"), false);
          return true;
        }
      );
    }
  });

  it("accepts valid percent-encoded credentials in CLOUDINARY_URL", () => {
    const encodedUrl = "cloudinary://key%2B1:sec%2Fret%3D@demo-cloud";
    const parsed = parseEnv({ CLOUDINARY_URL: encodedUrl });
    assert.equal(parsed.cloudinaryUrl, encodedUrl);
  });

  it("fails fast in production when OWNER_WHATSAPP_NUMBER is missing", () => {
    assert.throws(
      () =>
        parseEnv({
          NODE_ENV: "production",
          MONGODB_URI: "mongodb+srv://user:pass@cluster.mongodb.net/nutrigram",
          TOTP_ENCRYPTION_KEY: "a".repeat(64),
          JWT_SECRET: "b".repeat(64),
          CLOUDINARY_URL: "cloudinary://testkey123:testsecret456@demo-cloud",
          ADMIN_IDENTIFIER: "owner@nutrigram.in",
        }),
      /OWNER_WHATSAPP_NUMBER is required in production/
    );
  });

  it("rejects malformed OWNER_WHATSAPP_NUMBER without leaking the value", () => {
    for (const badPhone of ["+919876543210", "98765 43210", "12345", "91abcdef1234"]) {
      assert.throws(
        () => parseEnv({ OWNER_WHATSAPP_NUMBER: badPhone }),
        (err) => {
          assert.match(err.message, /OWNER_WHATSAPP_NUMBER must contain 10 to 15 digits/);
          assert.equal(err.message.includes(badPhone), false);
          return true;
        }
      );
    }
  });

  it("fails fast in production when ADMIN_IDENTIFIER is missing and rejects invalid format without leaking", () => {
    assert.throws(
      () =>
        parseEnv({
          NODE_ENV: "production",
          MONGODB_URI: "mongodb+srv://user:pass@cluster.mongodb.net/nutrigram",
          TOTP_ENCRYPTION_KEY: "a".repeat(64),
          JWT_SECRET: "b".repeat(64),
          CLOUDINARY_URL: "cloudinary://testkey123:testsecret456@demo-cloud",
          OWNER_WHATSAPP_NUMBER: "919876543210",
        }),
      /ADMIN_IDENTIFIER is required in production/
    );

    const badAdmin = "not-an-email-or-phone";
    assert.throws(
      () => parseEnv({ ADMIN_IDENTIFIER: badAdmin }),
      (err) => {
        assert.match(err.message, /ADMIN_IDENTIFIER must be a valid email address or mobile number/);
        assert.equal(err.message.includes(badAdmin), false);
        return true;
      }
    );
  });

  it("accepts valid production configuration with email or mobile ADMIN_IDENTIFIER", () => {
    const testHexKey = "a".repeat(64);
    const testJwtSecret = "b".repeat(64);
    const testCloudinaryUrl = "cloudinary://testkey123:testsecret456@demo-cloud";
    const parsed = parseEnv({
      NODE_ENV: "production",
      PORT: "4000",
      MONGODB_URI: "mongodb+srv://user:pass@cluster.mongodb.net/nutrigram",
      TOTP_ENCRYPTION_KEY: testHexKey,
      JWT_SECRET: testJwtSecret,
      CLOUDINARY_URL: testCloudinaryUrl,
      OWNER_WHATSAPP_NUMBER: "919876543210",
      ADMIN_IDENTIFIER: "owner@nutrigram.in",
    });
    assert.equal(parsed.nodeEnv, "production");
    assert.equal(parsed.port, 4000);
    assert.ok(parsed.mongodbUri.startsWith("mongodb+srv://"));
    assert.equal(parsed.totpEncryptionKey, testHexKey);
    assert.equal(parsed.jwtSecret, testJwtSecret);
    assert.equal(parsed.cloudinaryUrl, testCloudinaryUrl);
    assert.equal(parsed.ownerWhatsappNumber, "919876543210");
    assert.equal(parsed.adminIdentifier, "owner@nutrigram.in");

    const parsedMobileAdmin = parseEnv({
      NODE_ENV: "production",
      MONGODB_URI: "mongodb+srv://user:pass@cluster.mongodb.net/nutrigram",
      TOTP_ENCRYPTION_KEY: testHexKey,
      JWT_SECRET: testJwtSecret,
      CLOUDINARY_URL: testCloudinaryUrl,
      OWNER_WHATSAPP_NUMBER: "919876543210",
      ADMIN_IDENTIFIER: "+91 98765 43210",
    });
    assert.equal(parsedMobileAdmin.adminIdentifier, "+91 98765 43210");
  });
});

