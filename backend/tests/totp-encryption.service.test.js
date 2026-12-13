import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  encryptTotpSecret,
  decryptTotpSecret,
} from "../src/services/totp-encryption.service.js";

const TEST_KEY_1 =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const TEST_KEY_2 =
  "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";

describe("TOTP AES-256-GCM encryption service", () => {
  it("encrypts and decrypts a TOTP secret using a 64-hex key", () => {
    const plaintext = "JBSWY3DPEHPK3PXP";
    const encrypted = encryptTotpSecret(plaintext, { key: TEST_KEY_1 });

    assert.equal(typeof encrypted.ciphertext, "string");
    assert.equal(typeof encrypted.iv, "string");
    assert.equal(typeof encrypted.authTag, "string");
    assert.equal(Buffer.from(encrypted.iv, "base64").length, 12);
    assert.equal(Buffer.from(encrypted.authTag, "base64").length, 16);
    assert.notEqual(encrypted.ciphertext, plaintext);

    const decrypted = decryptTotpSecret(encrypted, { key: TEST_KEY_1 });
    assert.equal(decrypted, plaintext);
  });

  it("uses a fresh 12-byte IV for every encryption operation", () => {
    const plaintext = "JBSWY3DPEHPK3PXP";
    const first = encryptTotpSecret(plaintext, { key: TEST_KEY_1 });
    const second = encryptTotpSecret(plaintext, { key: TEST_KEY_1 });

    assert.notEqual(first.iv, second.iv);
    assert.notEqual(first.ciphertext, second.ciphertext);
  });

  it("rejects decryption with an incorrect key", () => {
    const encrypted = encryptTotpSecret("JBSWY3DPEHPK3PXP", {
      key: TEST_KEY_1,
    });

    assert.throws(
      () => decryptTotpSecret(encrypted, { key: TEST_KEY_2 }),
      /Failed to decrypt TOTP secret/
    );
  });

  it("rejects modified ciphertext", () => {
    const encrypted = encryptTotpSecret("JBSWY3DPEHPK3PXP", {
      key: TEST_KEY_1,
    });
    const buf = Buffer.from(encrypted.ciphertext, "base64");
    buf[0] = buf[0] ^ 0xff;
    const tampered = { ...encrypted, ciphertext: buf.toString("base64") };

    assert.throws(
      () => decryptTotpSecret(tampered, { key: TEST_KEY_1 }),
      /Failed to decrypt TOTP secret/
    );
  });

  it("rejects modified authentication tags", () => {
    const encrypted = encryptTotpSecret("JBSWY3DPEHPK3PXP", {
      key: TEST_KEY_1,
    });
    const tagBuf = Buffer.from(encrypted.authTag, "base64");
    tagBuf[0] = tagBuf[0] ^ 0xff;
    const tampered = { ...encrypted, authTag: tagBuf.toString("base64") };

    assert.throws(
      () => decryptTotpSecret(tampered, { key: TEST_KEY_1 }),
      /Failed to decrypt TOTP secret/
    );
  });

  it("rejects malformed payloads", () => {
    assert.throws(
      () => decryptTotpSecret(null, { key: TEST_KEY_1 }),
      /Invalid TOTP encrypted payload/
    );
    assert.throws(
      () =>
        decryptTotpSecret(
          { ciphertext: "AAAA", iv: "short", authTag: "AAAA" },
          { key: TEST_KEY_1 }
        ),
      /Invalid TOTP encrypted payload/
    );
    assert.throws(
      () =>
        decryptTotpSecret(
          {
            ciphertext: "not!base64!",
            iv: Buffer.alloc(12).toString("base64"),
            authTag: Buffer.alloc(16).toString("base64"),
          },
          { key: TEST_KEY_1 }
        ),
      /Invalid TOTP encrypted payload/
    );
  });

  it("handles missing or invalid encryption keys safely without leaking key material", () => {
    assert.throws(
      () => encryptTotpSecret("JBSWY3DPEHPK3PXP", { key: "" }),
      /TOTP encryption key is not configured/
    );

    const invalidKey = "bad-secret-key-123";
    assert.throws(
      () => encryptTotpSecret("JBSWY3DPEHPK3PXP", { key: invalidKey }),
      (err) => {
        assert.match(err.message, /64-character hexadecimal string/);
        assert.equal(err.message.includes(invalidKey), false);
        return true;
      }
    );
  });
});
