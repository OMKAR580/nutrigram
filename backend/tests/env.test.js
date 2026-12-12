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

  it("accepts valid production configuration", () => {
    const parsed = parseEnv({
      NODE_ENV: "production",
      PORT: "4000",
      MONGODB_URI: "mongodb+srv://user:pass@cluster.mongodb.net/nutrigram",
    });
    assert.equal(parsed.nodeEnv, "production");
    assert.equal(parsed.port, 4000);
    assert.ok(parsed.mongodbUri.startsWith("mongodb+srv://"));
  });
});

