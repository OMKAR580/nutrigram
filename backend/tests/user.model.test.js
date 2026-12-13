import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { User } from "../src/models/User.js";

describe("User Mongoose model", () => {
  it("validates a customer with email and applies default role and status", async () => {
    const user = new User({ email: "customer@example.com" });
    await user.validate();

    assert.equal(user.email, "customer@example.com");
    assert.equal(user.role, "customer");
    assert.equal(user.status, "active");
    assert.equal(user.totp.enabled, false);
    assert.equal(user.security.failedAttempts, 0);
    assert.equal(user.security.lockUntil, null);
  });

  it("validates a customer with mobile and normalizes 10-digit numbers to 91 prefix", async () => {
    const user = new User({ mobile: "98765-43210" });
    await user.validate();

    assert.equal(user.mobile, "919876543210");
    assert.equal(user.role, "customer");
    assert.equal(user.status, "active");
  });

  it("rejects a user with neither email nor mobile", async () => {
    const emptyUser = new User({});
    await assert.rejects(() => emptyUser.validate(), (err) => {
      assert.equal(err.name, "ValidationError");
      assert.ok(err.errors.email);
      return true;
    });

    const whitespaceUser = new User({ email: "   ", mobile: "   " });
    await assert.rejects(() => whitespaceUser.validate(), (err) => {
      assert.equal(err.name, "ValidationError");
      return true;
    });
  });

  it("rejects an invalid role", async () => {
    const user = new User({
      email: "user@example.com",
      role: "superadmin",
    });

    await assert.rejects(() => user.validate(), (err) => {
      assert.equal(err.name, "ValidationError");
      assert.ok(err.errors.role);
      return true;
    });
  });

  it("rejects an invalid account status", async () => {
    const user = new User({
      email: "user@example.com",
      status: "suspended",
    });

    await assert.rejects(() => user.validate(), (err) => {
      assert.equal(err.name, "ValidationError");
      assert.ok(err.errors.status);
      return true;
    });
  });

  it("normalizes email by trimming whitespace and lowercasing", async () => {
    const user = new User({ email: "  User.Name@Example.COM  " });
    await user.validate();

    assert.equal(user.email, "user.name@example.com");
  });

  it("supports encrypted TOTP fields and login security state", async () => {
    const lockDate = new Date(Date.now() + 15 * 60 * 1000);
    const user = new User({
      mobile: "+91 98765 43210",
      role: "admin",
      totp: {
        enabled: true,
        secret: {
          ciphertext: "encrypted-cipher-hex",
          iv: "iv-hex-value",
          authTag: "auth-tag-hex",
        },
        lastUsedStep: 58492011,
      },
      security: {
        failedAttempts: 3,
        lockUntil: lockDate,
      },
    });

    await user.validate();

    assert.equal(user.mobile, "919876543210");
    assert.equal(user.role, "admin");
    assert.equal(user.totp.enabled, true);
    assert.equal(user.totp.secret.ciphertext, "encrypted-cipher-hex");
    assert.equal(user.totp.secret.iv, "iv-hex-value");
    assert.equal(user.totp.secret.authTag, "auth-tag-hex");
    assert.equal(user.totp.lastUsedStep, 58492011);
    assert.equal(user.security.failedAttempts, 3);
    assert.equal(user.security.lockUntil.getTime(), lockDate.getTime());
  });

  it("excludes sensitive TOTP fields from select and safe serialization", () => {
    const secretPath = User.schema.path("totp.secret");
    const lastUsedStepPath = User.schema.path("totp.lastUsedStep");
    assert.equal(secretPath.options.select, false);
    assert.equal(lastUsedStepPath.options.select, false);

    const user = new User({
      email: "safe@example.com",
      totp: {
        enabled: true,
        secret: {
          ciphertext: "secret-cipher",
          iv: "secret-iv",
          authTag: "secret-tag",
        },
        lastUsedStep: 123456,
      },
    });

    const serialized = JSON.stringify(user.toSafeJSON());
    assert.equal(serialized.includes("secret-cipher"), false);
    assert.equal(serialized.includes("secret-iv"), false);
    assert.equal(serialized.includes("secret-tag"), false);
    assert.equal(serialized.includes("lastUsedStep"), false);

    const safeObj = user.toJSON();
    assert.deepEqual(safeObj.totp, { enabled: true });
    assert.equal(safeObj.email, "safe@example.com");
  });

  it("defines partial unique indexes for email and mobile", () => {
    const indexes = User.schema.indexes();

    const emailIndex = indexes.find(([fields]) => fields.email === 1);
    assert.ok(emailIndex, "Expected an index on email");
    assert.equal(emailIndex[1].unique, true);
    assert.deepEqual(emailIndex[1].partialFilterExpression, {
      email: { $type: "string" },
    });

    const mobileIndex = indexes.find(([fields]) => fields.mobile === 1);
    assert.ok(mobileIndex, "Expected an index on mobile");
    assert.equal(mobileIndex[1].unique, true);
    assert.deepEqual(mobileIndex[1].partialFilterExpression, {
      mobile: { $type: "string" },
    });
  });
});

