import { describe, it } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import {
  JWT_ALGORITHM,
  signAuthToken,
  verifyAuthToken,
} from "../src/services/jwt.service.js";

const TEST_SECRET =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const OTHER_SECRET =
  "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";

describe("JWT authentication service", () => {
  it("signs an HS256 token with 7-day expiry and verifies minimal identity claims", () => {
    const token = signAuthToken(
      { userId: "user-123", role: "customer" },
      { secret: TEST_SECRET }
    );

    const header = JSON.parse(
      Buffer.from(token.split(".")[0], "base64url").toString("utf8")
    );
    assert.equal(header.alg, JWT_ALGORITHM);

    const result = verifyAuthToken(token, { secret: TEST_SECRET });
    assert.equal(result.valid, true);
    assert.equal(result.claims.userId, "user-123");
    assert.equal(result.claims.role, "customer");
    assert.equal(
      result.claims.exp - result.claims.iat,
      7 * 24 * 60 * 60
    );
  });

  it("supports admin role claims", () => {
    const token = signAuthToken(
      { userId: "admin-1", role: "admin" },
      { secret: TEST_SECRET }
    );
    const result = verifyAuthToken(token, { secret: TEST_SECRET });

    assert.equal(result.valid, true);
    assert.equal(result.claims.role, "admin");
  });

  it("ignores caller-supplied expiry overrides and always uses 7-day lifetime", () => {
    const token = signAuthToken(
      { userId: "user-123", role: "customer" },
      { secret: TEST_SECRET, expiresIn: "1h" }
    );
    const result = verifyAuthToken(token, { secret: TEST_SECRET });

    assert.equal(result.valid, true);
    assert.equal(result.claims.exp - result.claims.iat, 7 * 24 * 60 * 60);
  });

  it("rejects expired tokens", () => {
    const expiredToken = jwt.sign(
      { sub: "user-123", role: "customer" },
      TEST_SECRET,
      { algorithm: "HS256", expiresIn: -10 }
    );

    const result = verifyAuthToken(expiredToken, { secret: TEST_SECRET });
    assert.equal(result.valid, false);
    assert.equal(result.claims, null);
    assert.equal(result.reason, "TOKEN_EXPIRED");
  });

  it("rejects tokens signed with an invalid secret", () => {
    const token = signAuthToken(
      { userId: "user-123", role: "customer" },
      { secret: TEST_SECRET }
    );

    const result = verifyAuthToken(token, { secret: OTHER_SECRET });
    assert.equal(result.valid, false);
    assert.equal(result.claims, null);
    assert.equal(result.reason, "INVALID_TOKEN");
  });

  it("rejects unsigned alg=none or malformed tokens", () => {
    const unsignedToken = jwt.sign(
      { sub: "user-123", role: "admin" },
      null,
      { algorithm: "none", expiresIn: "7d" }
    );

    for (const badToken of [unsignedToken, "not.a.jwt", "", "   ", null]) {
      const result = verifyAuthToken(badToken, { secret: TEST_SECRET });
      assert.equal(result.valid, false);
      assert.equal(result.claims, null);
    }
  });

  it("rejects tokens missing required claims or with invalid roles", () => {
    const missingSub = jwt.sign({ role: "customer" }, TEST_SECRET, {
      algorithm: "HS256",
      expiresIn: "7d",
    });
    const badRole = jwt.sign(
      { sub: "user-123", role: "superadmin" },
      TEST_SECRET,
      { algorithm: "HS256", expiresIn: "7d" }
    );

    const missingIat = jwt.sign(
      { sub: "user-123", role: "customer" },
      TEST_SECRET,
      { algorithm: "HS256", expiresIn: "7d", noTimestamp: true }
    );

    assert.equal(
      verifyAuthToken(missingSub, { secret: TEST_SECRET }).reason,
      "INVALID_CLAIMS"
    );
    assert.equal(
      verifyAuthToken(badRole, { secret: TEST_SECRET }).reason,
      "INVALID_CLAIMS"
    );
    assert.equal(
      verifyAuthToken(missingIat, { secret: TEST_SECRET }).reason,
      "INVALID_CLAIMS"
    );
  });

  it("rejects missing or weak secrets without exposing secret material", () => {
    const weakSecret = "short-secret-value";

    assert.throws(
      () => signAuthToken({ userId: "1", role: "customer" }, { secret: "" }),
      /JWT secret is not configured/
    );

    assert.throws(
      () =>
        signAuthToken(
          { userId: "1", role: "customer" },
          { secret: weakSecret }
        ),
      (err) => {
        assert.match(err.message, /at least 32 characters/);
        assert.equal(err.message.includes(weakSecret), false);
        return true;
      }
    );

    assert.throws(
      () => verifyAuthToken("abc.def.ghi", { secret: weakSecret }),
      (err) => {
        assert.equal(err.message.includes(weakSecret), false);
        return true;
      }
    );
  });

  it("rejects invalid signing inputs", () => {
    assert.throws(
      () =>
        signAuthToken({ userId: "", role: "customer" }, { secret: TEST_SECRET }),
      /User ID is required/
    );
    assert.throws(
      () =>
        signAuthToken(
          { userId: "user-1", role: "guest" },
          { secret: TEST_SECRET }
        ),
      /valid user role is required/
    );
  });
});

