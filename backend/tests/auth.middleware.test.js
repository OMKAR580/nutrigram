import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import cookieParser from "cookie-parser";
import { createRequireAuth, requireAdmin } from "../src/middleware/auth.middleware.js";
import { errorHandler } from "../src/middleware/error.middleware.js";
import { signAuthToken, verifyAuthToken } from "../src/services/jwt.service.js";
import { SESSION_COOKIE_NAME } from "../src/utils/sessionCookie.js";
import { sendSuccess } from "../src/utils/apiResponse.js";

const TEST_SECRET =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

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

          // Ensure sensitive TOTP fields are never requested by middleware
          assert.equal(fields.includes("totp.secret"), false);
          assert.equal(fields.includes("totp.lastUsedStep"), false);

          return {
            ...user,
            toSafeJSON() {
              return {
                _id: user._id,
                name: user.name,
                email: user.email,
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

describe("Authentication & admin authorization middleware", () => {
  const servers = [];

  after(() => {
    for (const srv of servers) {
      srv.close();
    }
  });

  function createTestApp(userModel) {
    const app = express();
    app.use(cookieParser());

    const requireAuth = createRequireAuth({
      userModel,
      verifyToken: (token) => verifyAuthToken(token, { secret: TEST_SECRET }),
    });

    app.get("/protected", requireAuth, (req, res) =>
      sendSuccess(res, { user: req.user })
    );
    app.get("/admin", requireAuth, requireAdmin, (req, res) =>
      sendSuccess(res, { user: req.user })
    );
    app.use(errorHandler);

    const srv = app.listen(0);
    servers.push(srv);
    return srv.address().port;
  }

  it("rejects requests with missing session cookie", async () => {
    const port = createTestApp(createMockUserModel(new Map()));
    const res = await fetch(`http://127.0.0.1:${port}/protected`);
    const body = await res.json();

    assert.equal(res.status, 401);
    assert.equal(body.success, false);
    assert.equal(body.error.message, "Please log in");
  });

  it("rejects invalid or expired JWT cookies", async () => {
    const port = createTestApp(createMockUserModel(new Map()));

    const invalidRes = await fetch(`http://127.0.0.1:${port}/protected`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=invalid.jwt.token` },
    });
    assert.equal(invalidRes.status, 401);
  });

  it("rejects deleted users", async () => {
    const port = createTestApp(createMockUserModel(new Map()));
    const token = signAuthToken(
      { userId: "deleted-user-1", role: "customer" },
      { secret: TEST_SECRET }
    );

    const res = await fetch(`http://127.0.0.1:${port}/protected`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=${token}` },
    });
    assert.equal(res.status, 401);
  });

  it("rejects blocked users immediately on next request", async () => {
    const users = new Map([
      [
        "user-1",
        {
          _id: "user-1",
          name: "Blocked Customer",
          email: "blocked@example.com",
          role: "customer",
          status: "blocked",
          totp: { enabled: true, secret: { ciphertext: "hidden" } },
        },
      ],
    ]);
    const port = createTestApp(createMockUserModel(users));
    const token = signAuthToken(
      { userId: "user-1", role: "customer" },
      { secret: TEST_SECRET }
    );

    const res = await fetch(`http://127.0.0.1:${port}/protected`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=${token}` },
    });
    const body = await res.json();

    assert.equal(res.status, 403);
    assert.equal(body.error.code, "ACCOUNT_BLOCKED");
  });

  it("accepts active users and omits sensitive TOTP fields", async () => {
    const users = new Map([
      [
        "user-1",
        {
          _id: "user-1",
          name: "Active Customer",
          email: "active@example.com",
          role: "customer",
          status: "active",
          totp: {
            enabled: true,
            secret: { ciphertext: "never-expose" },
            lastUsedStep: 999,
          },
        },
      ],
    ]);
    const port = createTestApp(createMockUserModel(users));
    const token = signAuthToken(
      { userId: "user-1", role: "customer" },
      { secret: TEST_SECRET }
    );

    const res = await fetch(`http://127.0.0.1:${port}/protected`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=${token}` },
    });
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.data.user.role, "customer");
    assert.equal(JSON.stringify(body).includes("never-expose"), false);
    assert.equal(JSON.stringify(body).includes("lastUsedStep"), false);
  });

  it("enforces database role immediately even if JWT has an older role claim", async () => {
    const users = new Map([
      [
        "user-1",
        {
          _id: "user-1",
          name: "Demoted Admin",
          email: "user@example.com",
          role: "customer",
          status: "active",
          totp: { enabled: true },
        },
      ],
    ]);
    const port = createTestApp(createMockUserModel(users));
    // Old JWT says admin, but DB role is now customer
    const staleAdminToken = signAuthToken(
      { userId: "user-1", role: "admin" },
      { secret: TEST_SECRET }
    );

    const adminRes = await fetch(`http://127.0.0.1:${port}/admin`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=${staleAdminToken}` },
    });
    const adminBody = await adminRes.json();

    assert.equal(adminRes.status, 403);
    assert.equal(adminBody.error.message, "Admins only");

    // Promote user in DB to admin and verify immediate access without re-signing JWT
    users.get("user-1").role = "admin";
    const promotedRes = await fetch(`http://127.0.0.1:${port}/admin`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=${staleAdminToken}` },
    });
    assert.equal(promotedRes.status, 200);
  });

  it("handles database errors safely during authentication", async () => {
    const port = createTestApp(
      createMockUserModel(new Map(), { shouldThrow: true })
    );
    const token = signAuthToken(
      { userId: "user-1", role: "admin" },
      { secret: TEST_SECRET }
    );

    const res = await fetch(`http://127.0.0.1:${port}/admin`, {
      headers: { Cookie: `${SESSION_COOKIE_NAME}=${token}` },
    });
    const body = await res.json();

    assert.equal(res.status, 503);
    assert.equal(body.error.code, "DATABASE_UNAVAILABLE");
    assert.equal(JSON.stringify(body).includes("Database connection lost"), false);
  });
});
