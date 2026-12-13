import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { authenticator } from "otplib";
import { createApp } from "../src/app.js";
import { createAuthRoutes } from "../src/routes/auth.routes.js";
import { createAuthController } from "../src/controllers/auth.controller.js";
import { createAuthRateLimiter } from "../src/middleware/rateLimit.middleware.js";
import {
  createRequireAuth,
  createOptionalAuth,
  requireAdmin,
} from "../src/middleware/auth.middleware.js";
import {
  registerCustomer,
  verifyCustomerSignup,
  loginUser,
} from "../src/services/auth.service.js";
import {
  LOCKOUT_DURATION_MS,
  MAX_FAILED_ATTEMPTS,
} from "../src/services/auth-security.service.js";
import { verifyAuthToken } from "../src/services/jwt.service.js";
import {
  SESSION_COOKIE_NAME,
  setSessionCookie,
  clearSessionCookie,
} from "../src/utils/sessionCookie.js";
import { sendSuccess } from "../src/utils/apiResponse.js";

const TEST_ENCRYPTION_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const TEST_JWT_SECRET =
  "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
const STEP_MS = 30_000;

function extractSessionCookie(res) {
  const header = res.headers.get("set-cookie");
  if (!header) return null;
  const match = header.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`));
  return match ? `${SESSION_COOKIE_NAME}=${match[1]}` : null;
}

function createFullInMemoryUserModel() {
  const users = [];
  let nextId = 1;

  return {
    users,
    findById(id) {
      return {
        async select() {
          const user = users.find((u) => String(u._id) === String(id));
          if (!user) return null;
          return {
            ...structuredClone(user),
            toSafeJSON() {
              return {
                _id: user._id,
                name: user.name,
                email: user.email,
                mobile: user.mobile,
                role: user.role,
                status: user.status,
                totp: { enabled: Boolean(user.totp?.enabled) },
              };
            },
          };
        },
      };
    },
    findOne(query) {
      return {
        async select() {
          const user = users.find((u) => {
            if (query.email !== undefined) return u.email === query.email;
            if (query.mobile !== undefined) return u.mobile === query.mobile;
            return false;
          });
          return user ? structuredClone(user) : null;
        },
      };
    },
    async create(doc) {
      const created = {
        _id: `user-${nextId++}`,
        security: { failedAttempts: 0, lockUntil: null },
        ...structuredClone(doc),
      };
      users.push(created);
      return structuredClone(created);
    },
    async findOneAndUpdate(filter, update) {
      const user = users.find((u) => String(u._id) === String(filter._id));
      if (!user) return null;

      // 1. Replay-prevention atomic update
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

      // 2. Lockout / Conditional security reset
      if (
        Array.isArray(filter.$or) &&
        filter.$or.some((c) => "security.lockUntil" in c)
      ) {
        const lteCond = filter.$or.find(
          (c) => c["security.lockUntil"]?.$lte !== undefined
        );
        const nowDate = lteCond["security.lockUntil"].$lte;
        const currentLock = user.security?.lockUntil;

        if (currentLock && new Date(currentLock).getTime() > nowDate.getTime()) {
          return null;
        }

        if (!Array.isArray(update) && update?.$set) {
          user.security.failedAttempts = update.$set["security.failedAttempts"];
          user.security.lockUntil = update.$set["security.lockUntil"];
          return { _id: user._id, security: structuredClone(user.security) };
        }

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
        return { _id: user._id, security: structuredClone(user.security) };
      }

      // 3. Pending account replacement (register) or verification (register/verify)
      if (filter["totp.enabled"] === false) {
        if (user.totp?.enabled !== false) return null;
        if (
          "totp.lastUsedStep" in filter &&
          user.totp?.lastUsedStep !== filter["totp.lastUsedStep"]
        ) {
          return null;
        }

        if (update.$set.name !== undefined) user.name = update.$set.name;
        if (update.$set["totp.secret"] !== undefined) {
          user.totp.secret = update.$set["totp.secret"];
        }
        if (update.$set["totp.lastUsedStep"] !== undefined) {
          user.totp.lastUsedStep = update.$set["totp.lastUsedStep"];
        }
        if (update.$set["totp.enabled"] !== undefined) {
          user.totp.enabled = update.$set["totp.enabled"];
        }

        return { _id: user._id, name: user.name, role: user.role };
      }

      return null;
    },
  };
}

describe("Phase 3 End-to-End Authentication Integration", () => {
  const servers = [];

  after(() => {
    for (const srv of servers) {
      srv.close();
    }
  });

  function setupIntegrationServer() {
    let nowMs = 1_700_000_010_000;
    const userModel = createFullInMemoryUserModel();

    const authController = createAuthController({
      registerUser: (payload) =>
        registerCustomer(payload, {
          userModel,
          adminIdentifier: "owner@nutrigram.in",
          encryptionKey: TEST_ENCRYPTION_KEY,
        }),
      verifySignup: (payload) =>
        verifyCustomerSignup(payload, {
          userModel,
          now: nowMs,
          encryptionKey: TEST_ENCRYPTION_KEY,
          jwtSecret: TEST_JWT_SECRET,
        }),
      loginAccount: (payload) =>
        loginUser(payload, {
          userModel,
          now: nowMs,
          encryptionKey: TEST_ENCRYPTION_KEY,
          jwtSecret: TEST_JWT_SECRET,
        }),
      setCookie: (res, token) =>
        setSessionCookie(res, token, { nodeEnv: "development" }),
      clearCookie: (res) => clearSessionCookie(res, { nodeEnv: "development" }),
    });

    const optionalAuth = createOptionalAuth({
      userModel,
      verifyToken: (token) => verifyAuthToken(token, { secret: TEST_JWT_SECRET }),
    });
    const requireAuth = createRequireAuth({
      userModel,
      verifyToken: (token) => verifyAuthToken(token, { secret: TEST_JWT_SECRET }),
    });

    const authRouter = createAuthRoutes({
      authLimiter: createAuthRateLimiter({ limit: 100 }),
      authController,
      optionalAuthMiddleware: optionalAuth,
    });

    // Mount sample protected & admin routes on the same router to test end-to-end authorization
    const protectedRouter = express.Router();
    protectedRouter.get("/protected/profile", requireAuth, (req, res) =>
      sendSuccess(res, { role: req.user.role })
    );
    protectedRouter.get(
      "/protected/admin",
      requireAuth,
      requireAdmin,
      (req, res) => sendSuccess(res, { admin: true, role: req.user.role })
    );

    const app = createApp({
      databaseMiddleware: (_req, _res, next) => next(),
      authRouter: [authRouter, protectedRouter],
    });

    const srv = app.listen(0);
    servers.push(srv);

    return {
      port: srv.address().port,
      userModel,
      advanceTime: (ms) => {
        nowMs += ms;
      },
      getNow: () => nowMs,
    };
  }

  it("completes the full signup -> verify -> session -> logout -> login -> lockout -> role/block lifecycle", async () => {
    const { port, userModel, advanceTime, getNow } = setupIntegrationServer();
    const baseUrl = `http://127.0.0.1:${port}`;

    // 1. Guest /api/auth/me returns null
    const guestMe = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(guestMe.status, 200);
    assert.deepEqual(await guestMe.json(), { success: true, data: null });

    // 2. Admin identifier cannot register publicly (409 ACCOUNT_EXISTS)
    const adminReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "nutrigram",
      },
      body: JSON.stringify({
        name: "Fake Owner",
        identifier: "owner@nutrigram.in",
      }),
    });
    assert.equal(adminReg.status, 409);

    // 3. Initial signup & abandoned re-signup replaces secret
    const reg1 = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "nutrigram",
      },
      body: JSON.stringify({
        name: "Aarav",
        identifier: "aarav@example.com",
      }),
    });
    const reg1Body = await reg1.json();
    assert.equal(reg1.status, 201);
    const oldSecret = reg1Body.data.manualKey;

    const reg2 = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "nutrigram",
      },
      body: JSON.stringify({
        name: "Aarav Sharma",
        identifier: "aarav@example.com",
      }),
    });
    const reg2Body = await reg2.json();
    assert.equal(reg2.status, 201);
    const activeSecret = reg2Body.data.manualKey;
    assert.notEqual(activeSecret, oldSecret);
    assert.equal(userModel.users.length, 1);

    // 4. Old secret's code fails verification; new secret's code verifies and logs in
    const oldCode = authenticator.clone({ epoch: getNow() }).generate(oldSecret);
    const badVerify = await fetch(`${baseUrl}/api/auth/register/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "nutrigram",
      },
      body: JSON.stringify({
        identifier: "aarav@example.com",
        code: oldCode,
      }),
    });
    assert.equal(badVerify.status, 400);

    const signupCode = authenticator
      .clone({ epoch: getNow() })
      .generate(activeSecret);
    const goodVerify = await fetch(`${baseUrl}/api/auth/register/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "nutrigram",
      },
      body: JSON.stringify({
        identifier: "aarav@example.com",
        code: signupCode,
      }),
    });
    assert.equal(goodVerify.status, 200);
    assert.deepEqual((await goodVerify.json()).data, {
      name: "Aarav Sharma",
      role: "customer",
    });
    const sessionCookie1 = extractSessionCookie(goodVerify);
    assert.ok(sessionCookie1);

    // 5. Authenticated /api/auth/me & protected/admin route checks
    const authMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: sessionCookie1 },
    });
    assert.deepEqual((await authMe.json()).data, {
      name: "Aarav Sharma",
      email: "aarav@example.com",
      phone: null,
      role: "customer",
    });

    const custProtected = await fetch(`${baseUrl}/api/protected/profile`, {
      headers: { Cookie: sessionCookie1 },
    });
    assert.equal(custProtected.status, 200);

    const custAdmin = await fetch(`${baseUrl}/api/protected/admin`, {
      headers: { Cookie: sessionCookie1 },
    });
    assert.equal(custAdmin.status, 403);

    // 6. Logout clears cookie
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: {
        "x-requested-with": "nutrigram",
        Cookie: sessionCookie1,
      },
    });
    assert.equal(logoutRes.status, 200);
    assert.ok(
      logoutRes.headers.get("set-cookie")?.includes(`${SESSION_COOKIE_NAME}=;`)
    );

    // 7. Replay of signup code on login is refused; next step succeeds
    const replayLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "nutrigram",
      },
      body: JSON.stringify({
        identifier: "aarav@example.com",
        code: signupCode,
      }),
    });
    assert.equal(replayLogin.status, 401);

    advanceTime(STEP_MS);
    const loginCode = authenticator
      .clone({ epoch: getNow() })
      .generate(activeSecret);
    const goodLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "nutrigram",
      },
      body: JSON.stringify({
        identifier: "aarav@example.com",
        code: loginCode,
      }),
    });
    assert.equal(goodLogin.status, 200);
    const sessionCookie2 = extractSessionCookie(goodLogin);
    assert.ok(sessionCookie2);

    // 8. Role promotion in DB takes effect immediately without new JWT
    userModel.users[0].role = "admin";
    const promotedAdmin = await fetch(`${baseUrl}/api/protected/admin`, {
      headers: { Cookie: sessionCookie2 },
    });
    assert.equal(promotedAdmin.status, 200);

    // 9. Blocking user in DB takes effect immediately on /api/auth/me & protected routes
    userModel.users[0].status = "blocked";
    const blockedMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: sessionCookie2 },
    });
    assert.equal(blockedMe.status, 403);

    // Unblock for lockout test
    userModel.users[0].status = "active";

    // 10. 5 wrong codes trigger 15-minute lockout, then expiry allows fresh login
    advanceTime(STEP_MS);
    const currentValid = authenticator
      .clone({ epoch: getNow() })
      .generate(activeSecret);
    const wrongCode = currentValid === "000000" ? "111111" : "000000";

    for (let i = 0; i < 4; i += 1) {
      const failRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-requested-with": "nutrigram",
        },
        body: JSON.stringify({
          identifier: "aarav@example.com",
          code: wrongCode,
        }),
      });
      assert.equal(failRes.status, 401);
    }

    const fifthFail = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "nutrigram",
      },
      body: JSON.stringify({
        identifier: "aarav@example.com",
        code: wrongCode,
      }),
    });
    assert.equal(fifthFail.status, 429);

    // Valid code during active lock is refused
    const lockedLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "nutrigram",
      },
      body: JSON.stringify({
        identifier: "aarav@example.com",
        code: currentValid,
      }),
    });
    assert.equal(lockedLogin.status, 429);

    // Advance past 15-minute lockout
    advanceTime(LOCKOUT_DURATION_MS + STEP_MS);
    const recoveredCode = authenticator
      .clone({ epoch: getNow() })
      .generate(activeSecret);
    const recoveredLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "nutrigram",
      },
      body: JSON.stringify({
        identifier: "aarav@example.com",
        code: recoveredCode,
      }),
    });
    assert.equal(recoveredLogin.status, 200);
  });
});
