import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { authenticator } from "otplib";
import { createApp } from "../src/app.js";
import { createAuthRoutes } from "../src/routes/auth.routes.js";
import { createAuthController } from "../src/controllers/auth.controller.js";
import { createAuthRateLimiter } from "../src/middleware/rateLimit.middleware.js";
import { loginUser } from "../src/services/auth.service.js";
import {
  LOCKOUT_DURATION_MS,
  MAX_FAILED_ATTEMPTS,
} from "../src/services/auth-security.service.js";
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

function makeVerifiedUser(overrides = {}) {
  return {
    _id: "user-1",
    name: "Aarav Sharma",
    email: "aarav@example.com",
    role: "customer",
    status: "active",
    totp: {
      enabled: true,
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

function createInMemoryUserStore(
  initialUsers = [],
  { throwOnUpdate = false, onBeforeReset = null } = {}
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
        throw new Error("Simulated database failure");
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

      // Lockout / Conditional Reset atomic filter
      if (
        Array.isArray(filter.$or) &&
        filter.$or.some((c) => "security.lockUntil" in c)
      ) {
        // Optional hook to simulate a concurrent lock applied right before reset
        if (!Array.isArray(update) && typeof onBeforeReset === "function") {
          await onBeforeReset(user);
        }

        const lteCond = filter.$or.find(
          (c) => c["security.lockUntil"]?.$lte !== undefined
        );
        const nowDate = lteCond["security.lockUntil"].$lte;
        const currentLock = user.security?.lockUntil;

        if (currentLock && new Date(currentLock).getTime() > nowDate.getTime()) {
          return null;
        }

        // Conditional reset ($set)
        if (!Array.isArray(update) && update?.$set) {
          user.security.failedAttempts = update.$set["security.failedAttempts"];
          user.security.lockUntil = update.$set["security.lockUntil"];
          return {
            _id: user._id,
            security: structuredClone(user.security),
          };
        }

        // Atomic failed-attempt increment + 5-attempt lock
        const nextAttempts = (user.security?.failedAttempts || 0) + 1;
        if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
          user.security.failedAttempts = 0;
          user.security.lockUntil = new Date(
            nowDate.getTime() + LOCKOUT_DURATION_MS
          );
        } else {
          user.security.failedAttempts = nextAttempts;
          user.security.lockUntil = null;
        }

        return {
          _id: user._id,
          security: structuredClone(user.security),
        };
      }

      return null;
    },
  };
}

describe("POST /api/auth/login (Customer & Admin Login API)", () => {
  const servers = [];

  after(() => {
    for (const srv of servers) {
      srv.close();
    }
  });

  function setupServer({ userStore, getNow = () => FIXED_NOW_MS } = {}) {
    const authController = createAuthController({
      loginAccount: (payload) =>
        loginUser(payload, {
          userModel: userStore,
          now: getNow(),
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

  function postLogin(port, body) {
    return fetch(`http://127.0.0.1:${port}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "nutrigram",
      },
      body: JSON.stringify(body),
    });
  }

  it("logs in with email, sets HTTP-only cookie, resets failedAttempts, and returns only name and role", async () => {
    const userStore = createInMemoryUserStore([
      makeVerifiedUser({
        security: { failedAttempts: 3, lockUntil: null },
      }),
    ]);
    const { port } = setupServer({ userStore });
    const code = generateTokenAt(FIXED_NOW_MS);

    const res = await postLogin(port, {
      identifier: "  Aarav@Example.COM ",
      code,
      extraField: "ignored",
    });
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.deepEqual(body.data, { name: "Aarav Sharma", role: "customer" });
    assert.equal(userStore.users[0].security.failedAttempts, 0);
    assert.equal(userStore.users[0].security.lockUntil, null);
    assert.equal(userStore.users[0].totp.lastUsedStep, EXPECTED_STEP);

    const setCookie = res.headers.get("set-cookie");
    assert.ok(setCookie?.includes(`${SESSION_COOKIE_NAME}=`));
    assert.ok(setCookie.includes("HttpOnly"));
    assert.ok(setCookie.includes("SameSite=Lax"));
    assert.ok(setCookie.includes("Path=/"));

    const tokenMatch = setCookie.match(
      new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`)
    );
    const verified = verifyAuthToken(tokenMatch[1], { secret: TEST_JWT_SECRET });
    assert.equal(verified.valid, true);
    assert.equal(verified.claims.userId, "user-1");

    const rawBody = JSON.stringify(body);
    assert.equal(rawBody.includes(tokenMatch[1]), false);
    assert.equal(rawBody.includes(TEST_TOTP_SECRET), false);
    assert.equal(rawBody.includes("ciphertext"), false);
  });

  it("logs in with normalized mobile number and supports ±1 time-step window", async () => {
    const userStore = createInMemoryUserStore([
      makeVerifiedUser({
        _id: "admin-1",
        name: "Store Owner",
        email: undefined,
        mobile: "919876543210",
        role: "admin",
      }),
    ]);
    const { port } = setupServer({ userStore });
    const prevStepCode = generateTokenAt(FIXED_NOW_MS - STEP_MS);

    const res = await postLogin(port, {
      identifier: "+91 98765-43210",
      code: prevStepCode,
    });
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.deepEqual(body.data, { name: "Store Owner", role: "admin" });
    assert.equal(userStore.users[0].totp.lastUsedStep, EXPECTED_STEP - 1);
  });

  it("returns identical 'Invalid details or code' for unknown, pending, and blocked accounts", async () => {
    const userStore = createInMemoryUserStore([
      makeVerifiedUser({
        _id: "pending-1",
        email: "pending@example.com",
        totp: {
          enabled: false,
          secret: encryptTotpSecret(TEST_TOTP_SECRET, {
            key: TEST_ENCRYPTION_KEY,
          }),
          lastUsedStep: null,
        },
      }),
      makeVerifiedUser({
        _id: "blocked-1",
        email: "blocked@example.com",
        status: "blocked",
      }),
    ]);
    const { port } = setupServer({ userStore });
    const code = generateTokenAt(FIXED_NOW_MS);

    for (const identifier of [
      "unknown@example.com",
      "pending@example.com",
      "blocked@example.com",
    ]) {
      const res = await postLogin(port, { identifier, code });
      const body = await res.json();

      assert.equal(res.status, 401);
      assert.equal(body.error.message, "Invalid details or code");
      assert.equal(res.headers.get("set-cookie"), null);
    }
  });

  it("rejects malformed codes via validation and refuses replayed TOTP codes", async () => {
    const userStore = createInMemoryUserStore([makeVerifiedUser()]);
    const { port } = setupServer({ userStore });

    const malformed = await postLogin(port, {
      identifier: "aarav@example.com",
      code: "12ab56",
    });
    assert.equal(malformed.status, 400);

    // First login succeeds
    const validCode = generateTokenAt(FIXED_NOW_MS);
    const first = await postLogin(port, {
      identifier: "aarav@example.com",
      code: validCode,
    });
    assert.equal(first.status, 200);

    // Immediate second login (e.g. after logout) with the same code is refused
    const replay = await postLogin(port, {
      identifier: "aarav@example.com",
      code: validCode,
    });
    const replayBody = await replay.json();
    assert.equal(replay.status, 401);
    assert.equal(replayBody.error.message, "Invalid details or code");
    assert.equal(replay.headers.get("set-cookie"), null);
  });

  it("locks account for 15 minutes on 5th wrong code, resets counter, refuses valid codes while locked, and unlocks after expiry", async () => {
    let currentNow = FIXED_NOW_MS;
    const userStore = createInMemoryUserStore([makeVerifiedUser()]);
    const { port } = setupServer({
      userStore,
      getNow: () => currentNow,
    });

    const currentCode = generateTokenAt(FIXED_NOW_MS);
    const wrongCode = currentCode === "000000" ? "111111" : "000000";

    // Attempts 1-4 increment counter
    for (let i = 1; i <= 4; i += 1) {
      const res = await postLogin(port, {
        identifier: "aarav@example.com",
        code: wrongCode,
      });
      const body = await res.json();
      assert.equal(res.status, 401);
      assert.equal(body.error.message, "Invalid details or code");
      assert.equal(userStore.users[0].security.failedAttempts, i);
      assert.equal(userStore.users[0].security.lockUntil, null);
    }

    // 5th wrong attempt locks for 15 minutes and resets failedAttempts to 0
    const fifth = await postLogin(port, {
      identifier: "aarav@example.com",
      code: wrongCode,
    });
    const fifthBody = await fifth.json();
    assert.equal(fifth.status, 429);
    assert.equal(
      fifthBody.error.message,
      "Too many wrong codes. Try again in 15 minutes."
    );
    assert.equal(userStore.users[0].security.failedAttempts, 0);
    const lockedUntil = new Date(userStore.users[0].security.lockUntil);
    assert.equal(lockedUntil.getTime(), FIXED_NOW_MS + LOCKOUT_DURATION_MS);

    // Correct TOTP during active lock is rejected and does not modify counter/lock
    currentNow = FIXED_NOW_MS + 60_000;
    const validCodeDuringLock = generateTokenAt(currentNow);
    const lockedRes = await postLogin(port, {
      identifier: "aarav@example.com",
      code: validCodeDuringLock,
    });
    const lockedBody = await lockedRes.json();
    assert.equal(lockedRes.status, 429);
    assert.equal(
      lockedBody.error.message,
      "Too many wrong codes. Try again in 15 minutes."
    );
    assert.equal(lockedRes.headers.get("set-cookie"), null);
    assert.equal(userStore.users[0].security.failedAttempts, 0);
    assert.equal(
      new Date(userStore.users[0].security.lockUntil).getTime(),
      lockedUntil.getTime()
    );

    // After 15 minutes expire, login succeeds with a fresh valid code
    currentNow = FIXED_NOW_MS + LOCKOUT_DURATION_MS + 1000;
    const freshCode = generateTokenAt(currentNow);
    const unlockedRes = await postLogin(port, {
      identifier: "aarav@example.com",
      code: freshCode,
    });
    assert.equal(unlockedRes.status, 200);
    assert.equal(userStore.users[0].security.failedAttempts, 0);
    assert.equal(userStore.users[0].security.lockUntil, null);
  });

  it("enforces 5-attempt lockout under concurrent wrong-code requests", async () => {
    const userStore = createInMemoryUserStore([makeVerifiedUser()]);
    const { port } = setupServer({ userStore });
    const currentCode = generateTokenAt(FIXED_NOW_MS);
    const wrongCode = currentCode === "000000" ? "111111" : "000000";

    const responses = await Promise.all(
      Array.from({ length: 6 }, () =>
        postLogin(port, {
          identifier: "aarav@example.com",
          code: wrongCode,
        })
      )
    );

    assert.ok(responses.some((r) => r.status === 429));
    assert.equal(userStore.users[0].security.failedAttempts, 0);
    assert.ok(userStore.users[0].security.lockUntil !== null);
  });

  it("prevents a concurrent successful login from clearing an active lock applied mid-flight", async () => {
    const userStore = createInMemoryUserStore([makeVerifiedUser()], {
      onBeforeReset: async (user) => {
        // Simulate another concurrent request hitting the 5th failure right before reset
        user.security.failedAttempts = 0;
        user.security.lockUntil = new Date(FIXED_NOW_MS + LOCKOUT_DURATION_MS);
      },
    });
    const { port } = setupServer({ userStore });
    const validCode = generateTokenAt(FIXED_NOW_MS);

    const res = await postLogin(port, {
      identifier: "aarav@example.com",
      code: validCode,
    });
    const body = await res.json();

    assert.equal(res.status, 429);
    assert.equal(
      body.error.message,
      "Too many wrong codes. Try again in 15 minutes."
    );
    assert.equal(res.headers.get("set-cookie"), null);
    assert.ok(userStore.users[0].security.lockUntil !== null);
  });

  it("fails closed on database errors without issuing a session cookie", async () => {
    const userStore = createInMemoryUserStore([makeVerifiedUser()], {
      throwOnUpdate: true,
    });
    const { port } = setupServer({ userStore });
    const validCode = generateTokenAt(FIXED_NOW_MS);

    const res = await postLogin(port, {
      identifier: "aarav@example.com",
      code: validCode,
    });
    const body = await res.json();

    assert.equal(res.status, 503);
    assert.equal(body.error.code, "DATABASE_UNAVAILABLE");
    assert.equal(res.headers.get("set-cookie"), null);
  });
});
