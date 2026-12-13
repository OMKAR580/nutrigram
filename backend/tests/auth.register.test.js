import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { createAuthRoutes } from "../src/routes/auth.routes.js";
import { createAuthController } from "../src/controllers/auth.controller.js";
import { createAuthRateLimiter } from "../src/middleware/rateLimit.middleware.js";
import { registerCustomer } from "../src/services/auth.service.js";
import { decryptTotpSecret } from "../src/services/totp-encryption.service.js";

const TEST_ENCRYPTION_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

function createInMemoryUserStore(initialUsers = [], { duplicateKeyOnCreate = false } = {}) {
  const users = [...initialUsers];
  let nextId = 1;

  return {
    users,
    findOne(query) {
      return {
        async select() {
          const match = users.find((u) => {
            if (query.email !== undefined) return u.email === query.email;
            if (query.mobile !== undefined) return u.mobile === query.mobile;
            return false;
          });
          return match ? { ...match } : null;
        },
      };
    },
    async findOneAndUpdate(filter, update) {
      const idx = users.findIndex(
        (u) =>
          u._id === filter._id &&
          u.totp?.enabled === filter["totp.enabled"]
      );
      if (idx === -1) return null;

      users[idx] = {
        ...users[idx],
        name: update.$set.name,
        totp: {
          ...users[idx].totp,
          secret: update.$set["totp.secret"],
          lastUsedStep: update.$set["totp.lastUsedStep"],
          enabled: update.$set["totp.enabled"],
        },
      };
      return { ...users[idx] };
    },
    async create(doc) {
      if (duplicateKeyOnCreate) {
        const err = new Error("E11000 duplicate key error collection: nutrigram.users");
        err.code = 11000;
        throw err;
      }

      const duplicate = users.find(
        (u) =>
          (doc.email && u.email === doc.email) ||
          (doc.mobile && u.mobile === doc.mobile)
      );
      if (duplicate) {
        const err = new Error("E11000 duplicate key error");
        err.code = 11000;
        throw err;
      }

      const created = {
        _id: `user-${nextId++}`,
        ...doc,
      };
      users.push(created);
      return created;
    },
  };
}

describe("POST /api/auth/register (Signup Initiation API)", () => {
  const servers = [];

  after(() => {
    for (const srv of servers) {
      srv.close();
    }
  });

  function setupServer({
    userStore = createInMemoryUserStore(),
    adminIdentifier = "admin@nutrigram.in",
    rateLimit = 40,
  } = {}) {
    const authController = createAuthController({
      registerUser: (payload) =>
        registerCustomer(payload, {
          userModel: userStore,
          adminIdentifier,
          encryptionKey: TEST_ENCRYPTION_KEY,
        }),
    });

    const app = createApp({
      databaseMiddleware: (_req, _res, next) => next(),
      authRouter: createAuthRoutes({
        authLimiter: createAuthRateLimiter({ limit: rateLimit }),
        authController,
      }),
    });

    const srv = app.listen(0);
    servers.push(srv);
    return { port: srv.address().port, userStore };
  }

  it("registers a new customer with email, encrypts secret, keeps totp.enabled=false, and sets no cookie", async () => {
    const { port, userStore } = setupServer();

    const res = await fetch(`http://127.0.0.1:${port}/api/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "nutrigram",
      },
      body: JSON.stringify({
        name: "  Aarav Sharma  ",
        identifier: "  Aarav@Example.COM ",
        role: "admin",
        extraField: "ignored",
      }),
    });

    const body = await res.json();
    assert.equal(res.status, 201);
    assert.equal(body.success, true);
    assert.ok(body.data.qrCodeDataUrl.startsWith("data:image/png;base64,"));
    assert.match(body.data.manualKey, /^[A-Z2-7]+$/);
    assert.equal(res.headers.get("set-cookie"), null);

    // Response must not expose encrypted payload or internal user fields
    assert.equal("secret" in body.data, false);
    assert.equal("ciphertext" in body.data, false);
    assert.equal("role" in body.data, false);

    // Verify stored user record
    assert.equal(userStore.users.length, 1);
    const stored = userStore.users[0];
    assert.equal(stored.name, "Aarav Sharma");
    assert.equal(stored.email, "aarav@example.com");
    assert.equal(stored.role, "customer");
    assert.equal(stored.status, "active");
    assert.equal(stored.totp.enabled, false);
    assert.equal(stored.totp.lastUsedStep, null);
    assert.notEqual(stored.totp.secret.ciphertext, body.data.manualKey);
    assert.equal(
      decryptTotpSecret(stored.totp.secret, { key: TEST_ENCRYPTION_KEY }),
      body.data.manualKey
    );
  });

  it("registers a new customer with a 10-digit mobile number and normalizes it with 91 prefix", async () => {
    const { port, userStore } = setupServer();

    const res = await fetch(`http://127.0.0.1:${port}/api/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "nutrigram",
      },
      body: JSON.stringify({
        name: "Priya Patel",
        identifier: "98765 43210",
      }),
    });

    const body = await res.json();
    assert.equal(res.status, 201);
    assert.equal(body.success, true);
    assert.equal(userStore.users[0].mobile, "919876543210");
  });

  it("normalizes formatted mobile numbers when checking existing verified accounts", async () => {
    const store = createInMemoryUserStore([
      {
        _id: "user-verified-1",
        name: "Existing User",
        mobile: "919876543210",
        role: "customer",
        status: "active",
        totp: { enabled: true },
      },
    ]);
    const { port } = setupServer({ userStore: store });

    const res = await fetch(`http://127.0.0.1:${port}/api/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "nutrigram",
      },
      body: JSON.stringify({
        name: "Duplicate User",
        identifier: "+91 (98765)-43210",
      }),
    });

    const body = await res.json();
    assert.equal(res.status, 409);
    assert.equal(body.success, false);
    assert.equal(body.error.message, "Account already exists. Please log in.");
  });

  it("refuses public registration for the configured ADMIN_IDENTIFIER email with 409 ACCOUNT_EXISTS", async () => {
    const { port, userStore } = setupServer({
      adminIdentifier: "owner@nutrigram.in",
    });

    const res = await fetch(`http://127.0.0.1:${port}/api/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "nutrigram",
      },
      body: JSON.stringify({
        name: "Fake Admin",
        identifier: "OWNER@nutrigram.in",
      }),
    });

    const body = await res.json();
    assert.equal(res.status, 409);
    assert.equal(body.success, false);
    assert.equal(body.error.code, "ACCOUNT_EXISTS");
    assert.equal(body.error.message, "Account already exists. Please log in.");
    assert.equal(userStore.users.length, 0);
  });

  it("refuses public registration for the configured ADMIN_IDENTIFIER mobile with 409 ACCOUNT_EXISTS", async () => {
    const { port, userStore } = setupServer({
      adminIdentifier: "9876543210",
    });

    const res = await fetch(`http://127.0.0.1:${port}/api/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "nutrigram",
      },
      body: JSON.stringify({
        name: "Fake Admin",
        identifier: "+91 98765-43210",
      }),
    });

    const body = await res.json();
    assert.equal(res.status, 409);
    assert.equal(body.success, false);
    assert.equal(body.error.code, "ACCOUNT_EXISTS");
    assert.equal(body.error.message, "Account already exists. Please log in.");
    assert.equal(userStore.users.length, 0);
  });

  it("replaces an existing pending account's name and TOTP secret instead of duplicating", async () => {
    const store = createInMemoryUserStore([
      {
        _id: "pending-1",
        name: "Old Name",
        email: "pending@example.com",
        role: "customer",
        status: "active",
        totp: {
          enabled: false,
          secret: { ciphertext: "old", iv: "old", authTag: "old" },
          lastUsedStep: 12345,
        },
      },
    ]);
    const { port } = setupServer({ userStore: store });

    const res = await fetch(`http://127.0.0.1:${port}/api/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "nutrigram",
      },
      body: JSON.stringify({
        name: "Updated Name",
        identifier: "pending@example.com",
      }),
    });

    const body = await res.json();
    assert.equal(res.status, 201);
    assert.equal(store.users.length, 1);
    assert.equal(store.users[0].name, "Updated Name");
    assert.equal(store.users[0].totp.enabled, false);
    assert.equal(store.users[0].totp.lastUsedStep, null);
    assert.equal(
      decryptTotpSecret(store.users[0].totp.secret, { key: TEST_ENCRYPTION_KEY }),
      body.data.manualKey
    );
  });

  it("rejects missing or invalid name and identifier inputs", async () => {
    const { port } = setupServer();

    const invalidCases = [
      { name: "A", identifier: "valid@example.com" },
      { name: "Valid Name", identifier: "not-an-email-or-phone" },
      { identifier: "valid@example.com" },
      { name: "Valid Name" },
    ];

    for (const payload of invalidCases) {
      const res = await fetch(`http://127.0.0.1:${port}/api/auth/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-requested-with": "nutrigram",
        },
        body: JSON.stringify(payload),
      });
      assert.equal(res.status, 400);
      const body = await res.json();
      assert.equal(body.success, false);
    }
  });

  it("rejects missing or incorrect x-requested-with header", async () => {
    const { port } = setupServer();

    const missingHeader = await fetch(
      `http://127.0.0.1:${port}/api/auth/register`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Test User",
          identifier: "test@example.com",
        }),
      }
    );
    assert.equal(missingHeader.status, 403);

    const wrongHeader = await fetch(
      `http://127.0.0.1:${port}/api/auth/register`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-requested-with": "other-site",
        },
        body: JSON.stringify({
          name: "Test User",
          identifier: "test@example.com",
        }),
      }
    );
    assert.equal(wrongHeader.status, 403);
  });

  it("enforces the stricter signup rate limiter", async () => {
    const { port } = setupServer({ rateLimit: 2 });

    const reqInit = {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "nutrigram",
      },
      body: JSON.stringify({
        name: "Rate User",
        identifier: "rate@example.com",
      }),
    };

    const r1 = await fetch(`http://127.0.0.1:${port}/api/auth/register`, reqInit);
    const r2 = await fetch(`http://127.0.0.1:${port}/api/auth/register`, reqInit);
    const r3 = await fetch(`http://127.0.0.1:${port}/api/auth/register`, reqInit);

    assert.equal(r1.status, 201);
    assert.equal(r2.status, 201);
    assert.equal(r3.status, 429);
    const body3 = await r3.json();
    assert.equal(body3.error.code, "RATE_LIMIT_EXCEEDED");
    assert.equal(body3.error.message, "Too many attempts. Try again later.");
  });

  it("handles duplicate-key race safely without exposing internal database errors", async () => {
    const raceStore = createInMemoryUserStore([], { duplicateKeyOnCreate: true });
    const { port } = setupServer({ userStore: raceStore });

    const res = await fetch(`http://127.0.0.1:${port}/api/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "nutrigram",
      },
      body: JSON.stringify({
        name: "Race User",
        identifier: "race@example.com",
      }),
    });

    const body = await res.json();
    assert.equal(res.status, 409);
    assert.equal(body.success, false);
    assert.equal(body.error.code, "ACCOUNT_CONFLICT");
    assert.equal(JSON.stringify(body).includes("E11000"), false);
  });
});

