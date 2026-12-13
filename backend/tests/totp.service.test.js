import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { authenticator } from "otplib";
import {
  TOTP_ISSUER,
  TOTP_STEP_SECONDS,
  generateTotpSecret,
  generateTotpUri,
  generateQrCodeDataUrl,
  createTotpEnrollment,
  verifyTotpCode,
} from "../src/services/totp.service.js";
import { encryptTotpSecret } from "../src/services/totp-encryption.service.js";

const TEST_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const OTHER_KEY =
  "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
const TEST_SECRET = "JBSWY3DPEHPK3PXP";
const FIXED_NOW_MS = 1_700_000_010_000;
const STEP_MS = TOTP_STEP_SECONDS * 1000;
const EXPECTED_CURRENT_STEP = Math.floor(FIXED_NOW_MS / STEP_MS);

function generateTokenAt(epochMs, secret = TEST_SECRET) {
  return authenticator.clone({ epoch: epochMs }).generate(secret);
}

describe("TOTP enrollment service", () => {
  it("generates unique Base32 secrets", () => {
    const s1 = generateTotpSecret();
    const s2 = generateTotpSecret();

    assert.equal(typeof s1, "string");
    assert.ok(s1.length >= 16);
    assert.match(s1, /^[A-Z2-7]+$/);
    assert.notEqual(s1, s2);
  });

  it("generates an otpauth:// provisioning URI with Nutrigram issuer and identifier", () => {
    const secret = generateTotpSecret();
    const uri = generateTotpUri({
      secret,
      identifier: "customer@example.com",
    });

    assert.ok(uri.startsWith("otpauth://totp/"));
    assert.ok(uri.includes(`issuer=${TOTP_ISSUER}`));
    assert.ok(uri.includes(`secret=${secret}`));
    assert.ok(
      uri.includes("customer%40example.com") ||
        uri.includes("customer@example.com")
    );
  });

  it("generates a PNG QR code data URL from an otpauth URI", async () => {
    const secret = generateTotpSecret();
    const uri = generateTotpUri({
      secret,
      identifier: "919876543210",
    });
    const dataUrl = await generateQrCodeDataUrl(uri);

    assert.ok(dataUrl.startsWith("data:image/png;base64,"));
  });

  it("creates a complete enrollment bundle", async () => {
    const bundle = await createTotpEnrollment({
      identifier: "buyer@nutrigram.in",
    });

    assert.match(bundle.secret, /^[A-Z2-7]+$/);
    assert.ok(bundle.otpauthUrl.startsWith("otpauth://totp/"));
    assert.ok(bundle.otpauthUrl.includes("Nutrigram"));
    assert.ok(bundle.qrCodeDataUrl.startsWith("data:image/png;base64,"));
  });

  it("rejects invalid or missing inputs", async () => {
    assert.throws(
      () => generateTotpUri({ secret: "", identifier: "a@b.com" }),
      /TOTP secret is required/
    );
    assert.throws(
      () => generateTotpUri({ secret: TEST_SECRET, identifier: "   " }),
      /Account identifier is required/
    );
    await assert.rejects(
      () => generateQrCodeDataUrl("https://example.com/not-otpauth"),
      /valid otpauth:\/\/ URI/
    );
    await assert.rejects(
      () => createTotpEnrollment({ identifier: "" }),
      /Account identifier is required/
    );
  });
});

describe("TOTP login verification service", () => {
  const encryptedSecret = encryptTotpSecret(TEST_SECRET, { key: TEST_KEY });

  it("verifies a valid token for the current time step and computes matchedStep", () => {
    const token = generateTokenAt(FIXED_NOW_MS);
    const result = verifyTotpCode({
      token,
      encryptedSecret,
      now: FIXED_NOW_MS,
      encryptionKey: TEST_KEY,
    });

    assert.equal(result.valid, true);
    assert.equal(result.delta, 0);
    assert.equal(result.matchedStep, EXPECTED_CURRENT_STEP);
  });

  it("verifies a valid token from the previous time step (-1)", () => {
    const token = generateTokenAt(FIXED_NOW_MS - STEP_MS);
    const result = verifyTotpCode({
      token,
      encryptedSecret,
      now: FIXED_NOW_MS,
      encryptionKey: TEST_KEY,
    });

    assert.equal(result.valid, true);
    assert.equal(result.delta, -1);
    assert.equal(result.matchedStep, EXPECTED_CURRENT_STEP - 1);
  });

  it("verifies a valid token from the next time step (+1)", () => {
    const token = generateTokenAt(FIXED_NOW_MS + STEP_MS);
    const result = verifyTotpCode({
      token,
      encryptedSecret,
      now: FIXED_NOW_MS,
      encryptionKey: TEST_KEY,
    });

    assert.equal(result.valid, true);
    assert.equal(result.delta, 1);
    assert.equal(result.matchedStep, EXPECTED_CURRENT_STEP + 1);
  });

  it("rejects tokens outside the accepted ±1 time-step window", () => {
    const twoStepsBack = generateTokenAt(FIXED_NOW_MS - 2 * STEP_MS);
    const twoStepsForward = generateTokenAt(FIXED_NOW_MS + 2 * STEP_MS);

    const resBack = verifyTotpCode({
      token: twoStepsBack,
      encryptedSecret,
      now: FIXED_NOW_MS,
      encryptionKey: TEST_KEY,
    });
    const resForward = verifyTotpCode({
      token: twoStepsForward,
      encryptedSecret,
      now: FIXED_NOW_MS,
      encryptionKey: TEST_KEY,
    });

    assert.equal(resBack.valid, false);
    assert.equal(resBack.matchedStep, null);
    assert.equal(resForward.valid, false);
    assert.equal(resForward.matchedStep, null);
  });

  it("rejects an invalid six-digit token", () => {
    const currentToken = generateTokenAt(FIXED_NOW_MS);
    const wrongToken = currentToken === "000000" ? "111111" : "000000";

    const result = verifyTotpCode({
      token: wrongToken,
      encryptedSecret,
      now: FIXED_NOW_MS,
      encryptionKey: TEST_KEY,
    });

    assert.equal(result.valid, false);
    assert.equal(result.matchedStep, null);
    assert.equal(result.reason, "INVALID_CODE");
  });

  it("rejects malformed tokens safely", () => {
    const malformedInputs = ["", "   ", undefined, null, "12345", "1234567", "abcdef", "12 345"];

    for (const token of malformedInputs) {
      const result = verifyTotpCode({
        token,
        encryptedSecret,
        now: FIXED_NOW_MS,
        encryptionKey: TEST_KEY,
      });

      assert.equal(result.valid, false);
      assert.equal(result.matchedStep, null);
      assert.equal(result.reason, "INVALID_TOKEN_FORMAT");
    }
  });

  it("fails closed when encryptedSecret is missing or invalid", () => {
    const token = generateTokenAt(FIXED_NOW_MS);

    const missingResult = verifyTotpCode({
      token,
      encryptedSecret: null,
      now: FIXED_NOW_MS,
      encryptionKey: TEST_KEY,
    });
    assert.equal(missingResult.valid, false);
    assert.equal(missingResult.matchedStep, null);
    assert.equal(missingResult.reason, "MISSING_SECRET");

    const invalidPayloadResult = verifyTotpCode({
      token,
      encryptedSecret: { ciphertext: "bad", iv: "bad", authTag: "bad" },
      now: FIXED_NOW_MS,
      encryptionKey: TEST_KEY,
    });
    assert.equal(invalidPayloadResult.valid, false);
    assert.equal(invalidPayloadResult.matchedStep, null);
    assert.equal(invalidPayloadResult.reason, "DECRYPTION_FAILED");
  });

  it("fails closed on tampered ciphertext, tampered authTag, or wrong key", () => {
    const token = generateTokenAt(FIXED_NOW_MS);

    const cipherBuf = Buffer.from(encryptedSecret.ciphertext, "base64");
    cipherBuf[0] ^= 0xff;
    const tamperedCipher = verifyTotpCode({
      token,
      encryptedSecret: {
        ...encryptedSecret,
        ciphertext: cipherBuf.toString("base64"),
      },
      now: FIXED_NOW_MS,
      encryptionKey: TEST_KEY,
    });
    assert.equal(tamperedCipher.valid, false);
    assert.equal(tamperedCipher.reason, "DECRYPTION_FAILED");

    const tagBuf = Buffer.from(encryptedSecret.authTag, "base64");
    tagBuf[0] ^= 0xff;
    const tamperedTag = verifyTotpCode({
      token,
      encryptedSecret: {
        ...encryptedSecret,
        authTag: tagBuf.toString("base64"),
      },
      now: FIXED_NOW_MS,
      encryptionKey: TEST_KEY,
    });
    assert.equal(tamperedTag.valid, false);
    assert.equal(tamperedTag.reason, "DECRYPTION_FAILED");

    const wrongKeyResult = verifyTotpCode({
      token,
      encryptedSecret,
      now: FIXED_NOW_MS,
      encryptionKey: OTHER_KEY,
    });
    assert.equal(wrongKeyResult.valid, false);
    assert.equal(wrongKeyResult.reason, "DECRYPTION_FAILED");
  });

  it("never exposes plaintext secret or encryption key in verification results", () => {
    const token = generateTokenAt(FIXED_NOW_MS);
    const successResult = verifyTotpCode({
      token,
      encryptedSecret,
      now: FIXED_NOW_MS,
      encryptionKey: TEST_KEY,
    });
    const failedResult = verifyTotpCode({
      token: "000000",
      encryptedSecret,
      now: FIXED_NOW_MS,
      encryptionKey: OTHER_KEY,
    });

    const combined = JSON.stringify({ successResult, failedResult });
    assert.equal(combined.includes(TEST_SECRET), false);
    assert.equal(combined.includes(TEST_KEY), false);
    assert.equal(combined.includes(OTHER_KEY), false);
    assert.equal("secret" in successResult, false);
    assert.equal("secret" in failedResult, false);
  });
});
