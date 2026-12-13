import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  TOTP_ISSUER,
  generateTotpSecret,
  generateTotpUri,
  generateQrCodeDataUrl,
  createTotpEnrollment,
} from "../src/services/totp.service.js";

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
      () => generateTotpUri({ secret: "JBSWY3DPEHPK3PXP", identifier: "   " }),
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
