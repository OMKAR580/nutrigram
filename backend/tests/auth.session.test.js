import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { createApp } from "../src/app.js";
import { createAuthRoutes } from "../src/routes/auth.routes.js";
import { createAuthController } from "../src/controllers/auth.controller.js";
import { createOptionalAuth } from "../src/middleware/auth.middleware.js";
import { createAuthRateLimiter } from "../src/middleware/rateLimit.middleware.js";
import { signAuthToken, verifyAuthToken } from "../src/services/jwt.service.js";
import {
  SESSION_COOKIE_NAME,
  clearSessionCookie,
} from "../src/utils/sessionCookie.js";

const TEST_JWT_SECRET =
  "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";

function createMockUserModel(usersMap, { shouldThrow = false } = {}) {
  return {
    findById(id) {
      return {
        async select(fields) {
          if (shouldThrow) {
            throw new Error("Database connection lost");
          }
          const user = usersMap.get(String(id));
          if (!user) return null;

          assert.equal(fields.includes("totp.secret"), false);
          assert.equal(fields.includes("totp.lastUsedStep"), false);

          return {
            ...user,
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
  };
}

describe("GET /api/auth/me & POST /api/auth/logout", () => {
  const servers = [];

  after(() => {
    for (const srv of servers) {
      srv.close();
    }
  });

  function setupServer({
    users = new Map(),
    shouldThrow = false,
    cookieNodeEnv = "development",
  } = {}) {
    const userModel = createMockUserModel(users, { shouldThrow });
    const optionalAuthMiddleware = createOptionalAuth({
      userModel,
      verifyToken: (token) => verifyAuthToken(token, { secret: TEST_JWT_SECRET }),
    });

    const authController = createAuthController({
      clearCookie: (res) => clearSessionCookie(res, { nodeEnv: cookieNodeEnv }),
    });

    const app = createApp({
      databaseMiddleware: (_req, _res, next) => next(),
      authRouter: createAuthRoutes({
        authLimiter: createAuthRateLimiter({ limit: 40 }),
        authController,
        optionalAuthMiddleware,
      }),
    });

    const srv = app.listen(0);
    servers.push(srv);
    return srv.address().port;
  }

  describe("GET /api/auth/me", () => {
    it("returns empty { success: true, data: null } for missing, invalid, expired, or deleted sessions", async () => {
      const users = new Map();
      const port = setupServer({ users });

      const expiredToken = jwt.sign(
        { sub: "user-1", role: "customer" },
        TEST_JWT_SECRET,
        { algorithm: "HS256", expiresIn: -10 }
      );
      const deletedUserToken = signAuthToken(
        { userId: "deleted-user", role: "customer" },
        { secret: TEST_JWT_SECRET }
      );

      const scenarios = [
        { headers: {} },
        { headers: { Cookie: `${SESSION_COOKIE_NAME}=invalid.jwt.token` } },
        { headers: { Cookie: `${SESSION_COOKIE_NAME}=${expiredToken}` } },
        { headers: { Cookie: `${SESSION_COOKIE_NAME}=${deletedUserToken}` } },
      ];

      for (const reqOpts of scenarios) {
        const res = await fetch(`http://127.0.0.1:${port}/api/auth/me`, reqOpts);
        const body = await res.json();
        assert.equal(res.status, 200);
        assert.deepEqual(body, { success: true, data: null });
      }
    });

    it("returns customer profile mapping mobile to phone and omitting sensitive fields", async () => {
      const users = new Map([
        [
          "cust-1",
          {
            _id: "cust-1",
            name: "Aarav Sharma",
            email: "aarav@example.com",
            mobile: "919876543210",
            role: "customer",
            status: "active",
            totp: {
              enabled: true,
              secret: { ciphertext: "hidden-secret" },
              lastUsedStep: 123456,
            },
            security: { failedAttempts: 2, lockUntil: null },
          },
        ],
      ]);
      const port = setupServer({ users });
      const token = signAuthToken(
        { userId: "cust-1", role: "customer" },
        { secret: TEST_JWT_SECRET }
      );

      const res = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${token}` },
      });
      const body = await res.json();

      assert.equal(res.status, 200);
      assert.deepEqual(body, {
        success: true,
        data: {
          name: "Aarav Sharma",
          email: "aarav@example.com",
          phone: "919876543210",
          role: "customer",
        },
      });
      assert.deepEqual(Object.keys(body.data).sort(), [
        "email",
        "name",
        "phone",
        "role",
      ]);
      const raw = JSON.stringify(body);
      assert.equal(raw.includes(token), false);
      assert.equal(raw.includes("hidden-secret"), false);
      assert.equal(raw.includes("lastUsedStep"), false);
      assert.equal(raw.includes("failedAttempts"), false);
    });

    it("handles omitted email or mobile safely as null and reflects DB role changes immediately", async () => {
      const users = new Map([
        [
          "user-2",
          {
            _id: "user-2",
            name: "Store Owner",
            email: undefined,
            mobile: "919876543210",
            role: "admin",
            status: "active",
            totp: { enabled: true },
          },
        ],
      ]);
      const port = setupServer({ users });
      // JWT claims customer, but DB has admin
      const staleToken = signAuthToken(
        { userId: "user-2", role: "customer" },
        { secret: TEST_JWT_SECRET }
      );

      const res = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${staleToken}` },
      });
      const body = await res.json();

      assert.equal(res.status, 200);
      assert.deepEqual(body, {
        success: true,
        data: {
          name: "Store Owner",
          email: null,
          phone: "919876543210",
          role: "admin",
        },
      });
    });

    it("refuses blocked accounts with 403 ACCOUNT_BLOCKED", async () => {
      const users = new Map([
        [
          "blocked-1",
          {
            _id: "blocked-1",
            name: "Blocked User",
            email: "blocked@example.com",
            role: "customer",
            status: "blocked",
            totp: { enabled: true },
          },
        ],
      ]);
      const port = setupServer({ users });
      const token = signAuthToken(
        { userId: "blocked-1", role: "customer" },
        { secret: TEST_JWT_SECRET }
      );

      const res = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${token}` },
      });
      const body = await res.json();

      assert.equal(res.status, 403);
      assert.equal(body.success, false);
      assert.equal(body.error.code, "ACCOUNT_BLOCKED");
    });

    it("returns safe 503 DATABASE_UNAVAILABLE when database fails", async () => {
      const port = setupServer({ shouldThrow: true });
      const token = signAuthToken(
        { userId: "user-1", role: "customer" },
        { secret: TEST_JWT_SECRET }
      );

      const res = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${token}` },
      });
      const body = await res.json();

      assert.equal(res.status, 503);
      assert.equal(body.success, false);
      assert.equal(body.error.code, "DATABASE_UNAVAILABLE");
    });
  });

  describe("POST /api/auth/logout", () => {
    it("clears nutrigram_session with matching attributes and succeeds idempotently with or without cookie", async () => {
      const port = setupServer({ cookieNodeEnv: "production" });
      const token = signAuthToken(
        { userId: "user-1", role: "customer" },
        { secret: TEST_JWT_SECRET }
      );

      // With cookie
      const withCookie = await fetch(
        `http://127.0.0.1:${port}/api/auth/logout`,
        {
          method: "POST",
          headers: {
            "x-requested-with": "nutrigram",
            Cookie: `${SESSION_COOKIE_NAME}=${token}`,
          },
        }
      );
      const body1 = await withCookie.json();
      assert.equal(withCookie.status, 200);
      assert.deepEqual(body1, { success: true, data: null });

      const setCookie = withCookie.headers.get("set-cookie");
      assert.ok(setCookie?.includes(`${SESSION_COOKIE_NAME}=;`));
      assert.ok(setCookie.includes("Path=/"));
      assert.ok(setCookie.includes("HttpOnly"));
      assert.ok(setCookie.includes("SameSite=Lax"));
      assert.ok(setCookie.includes("Secure"));
      assert.equal(JSON.stringify(body1).includes(token), false);

      // Without cookie (idempotent)
      const withoutCookie = await fetch(
        `http://127.0.0.1:${port}/api/auth/logout`,
        {
          method: "POST",
          headers: { "x-requested-with": "nutrigram" },
        }
      );
      const body2 = await withoutCookie.json();
      assert.equal(withoutCookie.status, 200);
      assert.deepEqual(body2, { success: true, data: null });
      assert.ok(withoutCookie.headers.get("set-cookie")?.includes(`${SESSION_COOKIE_NAME}=;`));
    });

    it("rejects logout when x-requested-with header is missing or invalid", async () => {
      const port = setupServer();

      const missingHeader = await fetch(
        `http://127.0.0.1:${port}/api/auth/logout`,
        { method: "POST" }
      );
      assert.equal(missingHeader.status, 403);

      const wrongHeader = await fetch(
        `http://127.0.0.1:${port}/api/auth/logout`,
        {
          method: "POST",
          headers: { "x-requested-with": "evil-site" },
        }
      );
      assert.equal(wrongHeader.status, 403);
    });
  });
});
