import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { authenticator } from "otplib";
import { createApp } from "../src/app.js";
import { createAuthRoutes } from "../src/routes/auth.routes.js";
import { createAuthController } from "../src/controllers/auth.controller.js";
import { createAuthRateLimiter } from "../src/middleware/rateLimit.middleware.js";
import { verifyCustomerSignup } from "../src/services/auth.service.js";
import { encryptTotpSecret } from "../src/services/totp-encryption.service.js";
import { verifyAuthToken } from "../src/services/jwt.service.js";
import { SESSION_COOKIE_NAME } from "../src/utils/sessionCookie.js";

const TEST_ENCRYPTION_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const TEST_JWT_SECRET =
  "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
const TEST_TOTP_SECRET = "JBSWY3DPEHPK3PXP";
const FIXED_NOW_MS = 1_700_000_010_000;
const STEP_MS = 30_000;
const EXPECTED_STEP = Math.floor(FIXED_NOW_MS / STEP_MS);

function generateTokenAt(epochMs, secret = TEST_TOTP_SECRET) {
  return authenticator.clone({ epoch: epochMs }).generate(secret);
}

function createInMemoryUserStore(
  initialUsers = [],
  { throwOnUpdate = false } = {}
) {
  const users = initialUsers.map((u) => structuredClone(u));

  return {
    users,
    findOne(query) {
      return {
        async select(fields) {
          assert.ok(fields.includes("+totp.secret"));
          assert.ok(fields.includes("+totp.lastUsedStep"));

          const match = users.find((u) => {
            if (query.email !== undefined) return u.email === query.email;
            if (query.mobile !== undefined) return u.mobile === query.mobile;
            return false;
          });
          return match ? structuredClone(match) : null;
        },
      };
    },
    async findOneAndUpdate(filter, update) {
      if (throwOnUpdate) {
        throw new Error("Simulated database write failure");
      }

      const idx = users.findIndex((u) => u._id === filter._id);
      if (idx === -1) return null;
      const user = users[idx];

      // Replay-prevention atomic filter
      if (
        Array.isArray(filter.$or) &&
        filter.$or.some((c) => "totp.lastUsedStep" in c)
      ) {
        const ltCond = filter.$or.find(
          (c) => c["totp.lastUsedStep"]?.$lt !== undefined
        );
        const requestedStep = ltCond["totp.lastUsedStep"].$lt;
        const current = user.totp?.lastUsedStep;

        if (
          current !== null &&
          current !== undefined &&
          !(current < requestedStep)
        ) {
          return null;
        }
        user.totp.lastUsedStep = update.$set["totp.lastUsedStep"];
        return { _id: user._id };
      }

      // Atomic pending -> verified transition filter
      if (filter["totp.enabled"] === false) {
        if (
          user.totp?.enabled !== false ||
          user.totp?.lastUsedStep !== filter["totp.lastUsedStep"]
        ) {
          return null;
        }
        user.totp.enabled = update.$set["totp.enabled"];
        return {
          _id: user._id,
          name: user.name,
          role: user.role,
        };
      }

      return null;
    },
  };
}

describe("POST /api/auth/register/verify (Signup Verification API)", () => {
  const servers = [];

  after(() => {
    for (const srv of servers) {
      srv.close();
    }
  });

  function setupServer({
    userStore,
    now = FIXED_NOW_MS,
  }) {
    const authController = createAuthController({
      verifySignup: (payload) =>
        verifyCustomerSignup(payload, {
          userModel: userStore,
          now,
          encryptionKey: TEST_ENCRYPTION_KEY,
          jwtSecret: TEST_JWT_SECRET,
        }),
    });

    const app = createApp({
      databaseMiddleware: (_req, _res, next) => next(),
      authRouter: createAuthRoutes({
        authLimiter: createAuthRateLimiter({ limit: 40 }),
        authController,
      }),
    });

    const srv = app.listen(0);
    servers.push(srv);
    return { port: srv.address().port, userStore };
  }

  function makePendingUser(overrides = {}) {
    return {
      _id: "user-pending-1",
      name: "Aarav Sharma",
      email: "aarav@example.com",
      role: "customer",
      status: "active",
      totp: {
        enabled: false,
        secret: encryptTotpSecret(TEST_TOTP_SECRET, { key: TEST_ENCRYPTION_KEY }),
        lastUsedStep: null,
      },
      security: {
        failedAttempts: 0,
        lockUntil: null,
      },
      ...overrides,
    };
  }

  it("verifies pending signup with email, enables totp, consumes step, sets cookie, and omits sensitive data", async () => {
    const userStore = createInMemoryUserStore([makePendingUser()]);
    const { port } = setupServer({ userStore });
    const code = generateTokenAt(FIXED_NOW_MS);

    const res = await fetch(
      `http://127.0.0.1:${port}/api/auth/register/verify`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-requested-with": "nutrigram",
        },
        body: JSON.stringify({
          identifier: "  Aarav@Example.COM ",
          code,
          role: "admin",
          userId: "spoofed-id",
        }),
      }
    );

    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.deepEqual(body.data, { name: "Aarav Sharma", role: "customer" });

    // Verify DB state updated atomically
    const stored = userStore.users[0];
    assert.equal(stored.totp.enabled, true);
    assert.equal(stored.totp.lastUsedStep, EXPECTED_STEP);

    // Verify cookie set and JWT valid, without exposing JWT or secrets in JSON body
    const setCookie = res.headers.get("set-cookie");
    assert.ok(setCookie, "Expected Set-Cookie header");
    assert.ok(setCookie.includes(`${SESSION_COOKIE_NAME}=`));
    assert.ok(setCookie.includes("HttpOnly"));
    assert.ok(setCookie.includes("SameSite=Lax"));
    assert.ok(setCookie.includes("Path=/"));

    const tokenMatch = setCookie.match(
      new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`)
    );
    assert.ok(tokenMatch);
    const verifiedJwt = verifyAuthToken(tokenMatch[1], {
      secret: TEST_JWT_SECRET,
    });
    assert.equal(verifiedJwt.valid, true);
    assert.equal(verifiedJwt.claims.userId, "user-pending-1");
    assert.equal(verifiedJwt.claims.role, "customer");

    const rawBody = JSON.stringify(body);
    assert.equal(rawBody.includes(tokenMatch[1]), false);
    assert.equal(rawBody.includes(TEST_TOTP_SECRET), false);
    assert.equal(rawBody.includes("lastUsedStep"), false);
    assert.equal(rawBody.includes("failedAttempts"), false);
    assert.equal(rawBody.includes("lockUntil"), false);
  });

  it("verifies pending signup using a normalized mobile number", async () => {
    const userStore = createInMemoryUserStore([
      makePendingUser({
        _id: "user-mobile-1",
        name: "Priya Patel",
        email: undefined,
        mobile: "919876543210",
      }),
    ]);
    const { port } = setupServer({ userStore });
    const code = generateTokenAt(FIXED_NOW_MS);

    const res = await fetch(
      `http://127.0.0.1:${port}/api/auth/register/verify`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-requested-with": "nutrigram",
        },
        body: JSON.stringify({
          identifier: "+91 98765-43210",
          code,
        }),
      }
    );

    const body = await res.json();
    assert.equal(res.status, 200);
    assert.deepEqual(body.data, { name: "Priya Patel", role: "customer" });
    assert.equal(userStore.users[0].totp.enabled, true);
  });

  it("rejects invalid or expired TOTP code with exact message and keeps account pending", async () => {
    const userStore = createInMemoryUserStore([makePendingUser()]);
    const { port } = setupServer({ userStore });

    const currentCode = generateTokenAt(FIXED_NOW_MS);
    const wrongCode = currentCode === "000000" ? "111111" : "000000";

    const wrongRes = await fetch(
      `http://127.0.0.1:${port}/api/auth/register/verify`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-requested-with": "nutrigram",
        },
        body: JSON.stringify({
          identifier: "aarav@example.com",
          code: wrongCode,
        }),
      }
    );
    const wrongBody = await wrongRes.json();
    assert.equal(wrongRes.status, 400);
    assert.equal(
      wrongBody.error.message,
      "Invalid or expired code. Check your authenticator app."
    );
    assert.equal(wrongRes.headers.get("set-cookie"), null);
    assert.equal(userStore.users[0].totp.enabled, false);

    // Expired code (-2 steps)
    const expiredCode = generateTokenAt(FIXED_NOW_MS - 2 * STEP_MS);
    const expiredRes = await fetch(
      `http://127.0.0.1:${port}/api/auth/register/verify`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-requested-with": "nutrigram",
        },
        body: JSON.stringify({
          identifier: "aarav@example.com",
          code: expiredCode,
        }),
      }
    );
    const expiredBody = await expiredRes.json();
    assert.equal(expiredRes.status, 400);
    assert.equal(
      expiredBody.error.message,
      "Invalid or expired code. Check your authenticator app."
    );
    assert.equal(userStore.users[0].totp.enabled, false);
  });

  it("rejects replayed TOTP code when step was already consumed", async () => {
    const userStore = createInMemoryUserStore([
      makePendingUser({
        totp: {
          enabled: false,
          secret: encryptTotpSecret(TEST_TOTP_SECRET, {
            key: TEST_ENCRYPTION_KEY,
          }),
          lastUsedStep: EXPECTED_STEP,
        },
      }),
    ]);
    const { port } = setupServer({ userStore });
    const code = generateTokenAt(FIXED_NOW_MS);

    const res = await fetch(
      `http://127.0.0.1:${port}/api/auth/register/verify`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-requested-with": "nutrigram",
        },
        body: JSON.stringify({
          identifier: "aarav@example.com",
          code,
        }),
      }
    );
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(
      body.error.message,
      "Invalid or expired code. Check your authenticator app."
    );
    assert.equal(res.headers.get("set-cookie"), null);
    assert.equal(userStore.users[0].totp.enabled, false);
  });

  it("rejects missing accounts and already-verified accounts", async () => {
    const userStore = createInMemoryUserStore([
      makePendingUser({
        _id: "verified-1",
        email: "verified@example.com",
        totp: {
          enabled: true,
          secret: encryptTotpSecret(TEST_TOTP_SECRET, {
            key: TEST_ENCRYPTION_KEY,
          }),
          lastUsedStep: EXPECTED_STEP - 1,
        },
      }),
    ]);
    const { port } = setupServer({ userStore });
    const code = generateTokenAt(FIXED_NOW_MS);

    const missingRes = await fetch(
      `http://127.0.0.1:${port}/api/auth/register/verify`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-requested-with": "nutrigram",
        },
        body: JSON.stringify({
          identifier: "missing@example.com",
          code,
        }),
      }
    );
    const missingBody = await missingRes.json();
    assert.equal(missingRes.status, 400);
    assert.equal(
      missingBody.error.message,
      "Invalid or expired code. Check your authenticator app."
    );

    const verifiedRes = await fetch(
      `http://127.0.0.1:${port}/api/auth/register/verify`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-requested-with": "nutrigram",
        },
        body: JSON.stringify({
          identifier: "verified@example.com",
          code,
        }),
      }
    );
    const verifiedBody = await verifiedRes.json();
    assert.equal(verifiedRes.status, 409);
    assert.equal(verifiedBody.error.code, "ACCOUNT_EXISTS");
    assert.equal(
      verifiedBody.error.message,
      "Account already exists. Please log in."
    );
    assert.equal(verifiedRes.headers.get("set-cookie"), null);
  });

  it("rejects malformed identifiers, invalid code formats, and missing x-requested-with header", async () => {
    const userStore = createInMemoryUserStore([makePendingUser()]);
    const { port } = setupServer({ userStore });

    // Missing CSRF header
    const noCsrf = await fetch(
      `http://127.0.0.1:${port}/api/auth/register/verify`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: "aarav@example.com",
          code: "123456",
        }),
      }
    );
    assert.equal(noCsrf.status, 403);

    // Invalid identifier & invalid code formats
    const badPayloads = [
      { identifier: "not-valid", code: "123456" },
      { identifier: "", code: "123456" },
      { identifier: "aarav@example.com", code: "12345" },
      { identifier: "aarav@example.com", code: "1234567" },
      { identifier: "aarav@example.com", code: "abcdef" },
      { identifier: "aarav@example.com" },
    ];

    for (const payload of badPayloads) {
      const res = await fetch(
        `http://127.0.0.1:${port}/api/auth/register/verify`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-requested-with": "nutrigram",
          },
          body: JSON.stringify(payload),
        }
      );
      assert.equal(res.status, 400);
      assert.equal(res.headers.get("set-cookie"), null);
    }
  });

  it("does not issue a session cookie when database update fails", async () => {
    const userStore = createInMemoryUserStore([makePendingUser()], {
      throwOnUpdate: true,
    });
    const { port } = setupServer({ userStore });
    const code = generateTokenAt(FIXED_NOW_MS);

    const res = await fetch(
      `http://127.0.0.1:${port}/api/auth/register/verify`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-requested-with": "nutrigram",
        },
        body: JSON.stringify({
          identifier: "aarav@example.com",
          code,
        }),
      }
    );

    const body = await res.json();
    assert.equal(res.status, 503);
    assert.equal(body.error.code, "DATABASE_UNAVAILABLE");
    assert.equal(res.headers.get("set-cookie"), null);
    assert.equal(userStore.users[0].totp.enabled, false);
  });

  it("allows only one concurrent verification request to succeed for the same pending account", async () => {
    const userStore = createInMemoryUserStore([makePendingUser()]);
    const { port } = setupServer({ userStore });
    const code = generateTokenAt(FIXED_NOW_MS);

    const sendVerify = () =>
      fetch(`http://127.0.0.1:${port}/api/auth/register/verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-requested-with": "nutrigram",
        },
        body: JSON.stringify({
          identifier: "aarav@example.com",
          code,
        }),
      });

    const [r1, r2] = await Promise.all([sendVerify(), sendVerify()]);
    const responses = [r1, r2];
    const successes = responses.filter((r) => r.status === 200);
    const failures = responses.filter((r) => r.status === 400 || r.status === 409);

    assert.equal(successes.length, 1);
    assert.equal(failures.length, 1);
    assert.ok(successes[0].headers.get("set-cookie"));
    assert.equal(failures[0].headers.get("set-cookie"), null);
    assert.equal(userStore.users[0].totp.enabled, true);
    assert.equal(userStore.users[0].totp.lastUsedStep, EXPECTED_STEP);
  });
});
