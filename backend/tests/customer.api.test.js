import { describe, it } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { authenticator } from "otplib";
import { createApp } from "../src/app.js";
import { createCustomerRoutes } from "../src/routes/customer.routes.js";
import { createCustomerController } from "../src/controllers/customer.controller.js";
import {
  createRequireAuth,
  requireAdmin,
} from "../src/middleware/auth.middleware.js";
import {
  listAdminCustomers,
  updateAdminCustomerStatus,
  resetAdminCustomer2fa,
  MAX_ADMIN_CUSTOMERS,
} from "../src/services/customer.service.js";
import { createTotpEnrollment } from "../src/services/totp.service.js";
import {
  encryptTotpSecret,
  decryptTotpSecret,
} from "../src/services/totp-encryption.service.js";
import { createAuthRoutes } from "../src/routes/auth.routes.js";
import { createAuthController } from "../src/controllers/auth.controller.js";
import { loginUser } from "../src/services/auth.service.js";
import { createOptionalAuth } from "../src/middleware/auth.middleware.js";
import { signAuthToken, verifyAuthToken } from "../src/services/jwt.service.js";
import { SESSION_COOKIE_NAME } from "../src/utils/sessionCookie.js";

const TEST_JWT_SECRET =
  "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";

const TEST_TOTP_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

function getByDotPath(obj, path) {
  const parts = path.split(".");
  let cur = obj;
  for (const part of parts) {
    if (cur === null || cur === undefined || typeof cur !== "object") {
      return undefined;
    }
    cur = cur[part];
  }
  return cur;
}

function matchesFilter(doc, filter) {
  for (const [key, expected] of Object.entries(filter)) {
    if (key === "$or" && Array.isArray(expected)) {
      if (!expected.some((sub) => matchesFilter(doc, sub))) {
        return false;
      }
      continue;
    }

    const actual = getByDotPath(doc, key);
    if (
      expected &&
      typeof expected === "object" &&
      !Array.isArray(expected) &&
      !(expected instanceof mongoose.Types.ObjectId) &&
      !(expected instanceof Date)
    ) {
      if (Object.hasOwn(expected, "$exists")) {
        if ((actual !== undefined) !== expected.$exists) return false;
      }
      if (Object.hasOwn(expected, "$lt")) {
        if (!(actual < expected.$lt)) return false;
      }
      if (Object.hasOwn(expected, "$lte")) {
        if (!(actual <= expected.$lte)) return false;
      }
      if (Object.hasOwn(expected, "$gt")) {
        if (!(actual > expected.$gt)) return false;
      }
      continue;
    }
    if (key === "_id") {
      if (String(actual) !== String(expected)) return false;
      continue;
    }
    if (key === "totp.enabled") {
      if (Boolean(actual) !== Boolean(expected)) return false;
      continue;
    }
    if (actual !== expected) {
      return false;
    }
  }
  return true;
}

function applyDotSet(target, setObj) {
  for (const [path, value] of Object.entries(setObj)) {
    const parts = path.split(".");
    let cur = target;
    for (let i = 0; i < parts.length - 1; i += 1) {
      if (!cur[parts[i]] || typeof cur[parts[i]] !== "object") {
        cur[parts[i]] = {};
      }
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
  }
}

function createInMemoryCustomerUserModel(
  users = [],
  { throwOnFind = false, throwOnFindOne = false, throwOnUpdate = false } = {}
) {
  return {
    users,
    find(filter = {}) {
      let selectedFields = null;
      let sortSpec = null;

      const chain = {
        select(fields) {
          selectedFields = fields;
          return chain;
        },
        sort(spec) {
          sortSpec = spec;
          return chain;
        },
        limit(n) {
          if (throwOnFind) {
            return Promise.reject(new Error("User DB error"));
          }

          let results = users.filter((u) => {
            if (filter.role !== undefined && u.role !== filter.role) {
              return false;
            }
            if (
              filter["totp.enabled"] !== undefined &&
              Boolean(u.totp?.enabled) !== filter["totp.enabled"]
            ) {
              return false;
            }
            return true;
          });

          if (sortSpec?.createdAt === -1) {
            results = [...results].sort(
              (a, b) =>
                new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            );
          }

          const sliced = results.slice(0, n).map((u) => {
            if (!selectedFields) return { ...u };
            const projected = { _id: u._id };
            for (const key of selectedFields.split(/\s+/)) {
              if (key && key !== "_id" && u[key] !== undefined) {
                projected[key] = u[key];
              }
            }
            return projected;
          });

          return Promise.resolve(sliced);
        },
      };

      return chain;
    },

    findOne(filter = {}) {
      return {
        async select(fields) {
          if (throwOnFindOne) {
            throw new Error("User findOne DB error");
          }
          const match = users.find((u) => matchesFilter(u, filter));
          if (!match) return null;
          if (!fields) return { ...match };
          const projected = { _id: match._id };
          for (const token of fields.split(/\s+/)) {
            const key = token.startsWith("+") ? token.slice(1) : token;
            if (!key || key === "_id") continue;
            if (key === "totp.secret" && match.totp?.secret !== undefined) {
              projected.totp = {
                ...(projected.totp || {}),
                secret: { ...match.totp.secret },
              };
            } else if (match[key] !== undefined) {
              projected[key] = match[key];
            }
          }
          return projected;
        },
      };
    },

    async findOneAndUpdate(filter, update, options = {}) {
      if (throwOnUpdate) {
        throw new Error("User update DB error");
      }

      const idx = users.findIndex((u) => matchesFilter(u, filter));

      if (idx === -1) {
        return null;
      }

      if (update.$set) {
        applyDotSet(users[idx], update.$set);
      }

      const u = users[idx];
      if (!options.select) {
        return { ...u };
      }

      const projected = { _id: u._id };
      for (const key of options.select.split(/\s+/)) {
        if (key && key !== "_id" && u[key] !== undefined) {
          projected[key] = u[key];
        }
      }
      return projected;
    },
  };
}

function createInMemoryOrderAggregateModel(
  orders = [],
  { throwOnAggregate = false } = {}
) {
  const capturedPipelines = [];

  return {
    capturedPipelines,
    async aggregate(pipeline) {
      capturedPipelines.push(pipeline);
      if (throwOnAggregate) {
        throw new Error("Order aggregate DB error");
      }

      const matchStage = pipeline.find((s) => s.$match)?.$match || {};
      const customerInSet = matchStage.customer?.$in
        ? new Set(matchStage.customer.$in.map((id) => String(id)))
        : null;
      const excludedStatus = matchStage.status?.$ne;

      const grouped = new Map();
      for (const order of orders) {
        if (customerInSet && !customerInSet.has(String(order.customer))) {
          continue;
        }
        if (excludedStatus !== undefined && order.status === excludedStatus) {
          continue;
        }
        const key = String(order.customer);
        const current = grouped.get(key) || {
          _id: order.customer,
          orderCount: 0,
          totalSpent: 0,
        };
        current.orderCount += 1;
        current.totalSpent += order.total;
        grouped.set(key, current);
      }

      return Array.from(grouped.values());
    },
  };
}

function createTestServer({
  authUsers = [],
  customerRecords = [],
  orders = [],
  throwOnUserFind = false,
  throwOnUserFindOne = false,
  throwOnUserUpdate = false,
  throwOnOrderAggregate = false,
  throwOnEnrollment = false,
  throwOnEncrypt = false,
  createEnrollmentFn = null,
} = {}) {
  const authUsersMap = new Map(authUsers.map((u) => [String(u._id), u]));
  const userModel = createInMemoryCustomerUserModel(customerRecords, {
    throwOnFind: throwOnUserFind,
    throwOnFindOne: throwOnUserFindOne,
    throwOnUpdate: throwOnUserUpdate,
  });
  const orderModel = createInMemoryOrderAggregateModel(orders, {
    throwOnAggregate: throwOnOrderAggregate,
  });

  // Share mutable user records between customerModel and auth lookup when IDs match
  const authLookupModel = {
    findById(id) {
      return {
        async select() {
          const user =
            customerRecords.find((u) => String(u._id) === String(id)) ||
            authUsersMap.get(String(id));
          if (!user) return null;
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
    findOne(filter) {
      return {
        async select() {
          const pool = [...customerRecords, ...authUsers];
          return (
            pool.find(
              (u) =>
                (filter.email && u.email === filter.email) ||
                (filter.mobile && u.mobile === filter.mobile)
            ) || null
          );
        },
      };
    },
    async findOneAndUpdate(filter, update) {
      const pool = [...customerRecords, ...authUsers];
      const user = pool.find((u) => matchesFilter(u, filter));
      if (!user) return null;
      if (Array.isArray(update)) {
        // Simulate recordFailedAuthAttempt pipeline update
        const nextAttempts = (user.security?.failedAttempts || 0) + 1;
        if (nextAttempts >= 5) {
          applyDotSet(user, {
            "security.failedAttempts": 0,
            "security.lockUntil": new Date(Date.now() + 15 * 60 * 1000),
          });
        } else {
          applyDotSet(user, {
            "security.failedAttempts": nextAttempts,
            "security.lockUntil": null,
          });
        }
      } else if (update.$set) {
        applyDotSet(user, update.$set);
      }
      return user;
    },
  };

  const requireAuthMiddleware = createRequireAuth({
    userModel: authLookupModel,
    verifyToken: (token) =>
      verifyAuthToken(token, { jwtSecret: TEST_JWT_SECRET }),
  });

  const optionalAuthMiddleware = createOptionalAuth({
    userModel: authLookupModel,
    verifyToken: (token) =>
      verifyAuthToken(token, { jwtSecret: TEST_JWT_SECRET }),
  });

  const customerController = createCustomerController({
    listCustomers: () => listAdminCustomers({ userModel, orderModel }),
    updateCustomerStatus: (id, status) =>
      updateAdminCustomerStatus(id, status, { userModel }),
    resetCustomer2fa: (id) =>
      resetAdminCustomer2fa(id, {
        userModel,
        createEnrollment: throwOnEnrollment
          ? async () => {
              throw new Error("QR generation failure");
            }
          : createEnrollmentFn || createTotpEnrollment,
        encryptSecret: throwOnEncrypt
          ? () => {
              throw new Error("Encryption failure");
            }
          : encryptTotpSecret,
        encryptionKey: TEST_TOTP_KEY,
      }),
  });

  const customerRouter = createCustomerRoutes({
    customerController,
    requireAuthMiddleware,
    requireAdminMiddleware: requireAdmin,
  });

  const authController = createAuthController({
    loginAccount: (input) =>
      loginUser(input, {
        userModel: authLookupModel,
        jwtSecret: TEST_JWT_SECRET,
        encryptionKey: TEST_TOTP_KEY,
      }),
  });

  const authRouter = createAuthRoutes({
    authLimiter: (_req, _res, next) => next(),
    authController,
    optionalAuthMiddleware,
  });

  const app = createApp({
    databaseMiddleware: (_req, _res, next) => next(),
    authRouter,
    customerRouter,
  });

  return { app, orderModel, userModel };
}

async function withServer(app, fn) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function makeCookieFor(user) {
  const token = signAuthToken(
    { userId: String(user._id), role: user.role },
    { jwtSecret: TEST_JWT_SECRET }
  );
  return `${SESSION_COOKIE_NAME}=${token}`;
}

function makeUserRecord(overrides = {}) {
  return {
    _id: new mongoose.Types.ObjectId(),
    name: "Customer Name",
    email: "customer@example.com",
    mobile: "919876543210",
    role: "customer",
    status: "active",
    totp: {
      enabled: true,
      secret: { ciphertext: "enc", iv: "iv", authTag: "tag" },
      lastUsedStep: 123456,
    },
    security: {
      failedAttempts: 2,
      lockUntil: null,
    },
    passwordHash: "never-should-leak",
    __v: 0,
    createdAt: new Date("2026-12-01T10:00:00Z"),
    ...overrides,
  };
}

describe("Admin Customer List API — GET /api/admin/customers (Phase 6.1)", () => {
  it("rejects guest with 401 and authenticated non-admin customer with 403", async () => {
    const customer = makeUserRecord({ role: "customer" });
    const { app } = createTestServer({ authUsers: [customer] });

    await withServer(app, async (baseUrl) => {
      const guestRes = await fetch(`${baseUrl}/api/admin/customers`);
      assert.equal(guestRes.status, 401);

      const customerRes = await fetch(`${baseUrl}/api/admin/customers`, {
        headers: { cookie: makeCookieFor(customer) },
      });
      assert.equal(customerRes.status, 403);
      const body = await customerRes.json();
      assert.equal(body.error.message, "Admins only");
    });
  });

  it("returns empty array when no verified customers exist", async () => {
    const admin = makeUserRecord({ role: "admin", email: "admin@example.com" });
    const pendingCustomer = makeUserRecord({
      name: "Pending Signup",
      email: "pending@example.com",
      totp: { enabled: false },
    });

    const { app, orderModel } = createTestServer({
      authUsers: [admin],
      customerRecords: [admin, pendingCustomer],
    });

    await withServer(app, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/admin/customers`, {
        headers: { cookie: makeCookieFor(admin) },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.success, true);
      assert.deepEqual(body.data, []);
      assert.equal(orderModel.capturedPipelines.length, 0);
    });
  });

  it("returns only verified customers newest first, excludes admins and pending signups, and strips secrets/internal fields", async () => {
    const admin = makeUserRecord({ role: "admin", email: "admin@example.com" });
    const olderVerified = makeUserRecord({
      name: "Older Customer",
      email: "older@example.com",
      mobile: undefined,
      status: "blocked",
      createdAt: new Date("2026-12-01T10:00:00Z"),
    });
    const newerVerified = makeUserRecord({
      name: "Newer Customer",
      email: undefined,
      mobile: "919876500001",
      status: "active",
      createdAt: new Date("2026-12-05T10:00:00Z"),
    });
    const pendingUser = makeUserRecord({
      name: "Pending Customer",
      email: "pending@example.com",
      totp: { enabled: false },
      createdAt: new Date("2026-12-06T10:00:00Z"),
    });

    const { app } = createTestServer({
      authUsers: [admin],
      customerRecords: [olderVerified, admin, newerVerified, pendingUser],
    });

    await withServer(app, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/admin/customers`, {
        headers: { cookie: makeCookieFor(admin) },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.data.length, 2);

      // Sorted newest first
      assert.equal(String(body.data[0]._id), String(newerVerified._id));
      assert.equal(String(body.data[1]._id), String(olderVerified._id));

      // Exact allowed safe fields only; no secrets or internal metadata
      const expectedKeys = [
        "_id",
        "name",
        "email",
        "mobile",
        "status",
        "createdAt",
        "orderCount",
        "totalSpent",
      ].sort();

      for (const entry of body.data) {
        assert.deepEqual(Object.keys(entry).sort(), expectedKeys);
        assert.equal(entry.totp, undefined);
        assert.equal(entry.security, undefined);
        assert.equal(entry.passwordHash, undefined);
        assert.equal(entry.__v, undefined);
        assert.equal(entry.role, undefined);
      }

      assert.equal(body.data[0].email, null);
      assert.equal(body.data[0].mobile, "919876500001");
      assert.equal(body.data[1].status, "blocked");
      assert.equal(body.data[1].mobile, null);
    });
  });

  it("calculates orderCount and totalSpent excluding cancelled orders, with zeroes for zero-order and cancelled-only customers", async () => {
    const admin = makeUserRecord({ role: "admin", email: "admin@example.com" });
    const activeBuyer = makeUserRecord({
      name: "Active Buyer",
      email: "buyer@example.com",
      createdAt: new Date("2026-12-03T10:00:00Z"),
    });
    const cancelledOnly = makeUserRecord({
      name: "Cancelled Only",
      email: "cancelled@example.com",
      createdAt: new Date("2026-12-02T10:00:00Z"),
    });
    const zeroOrders = makeUserRecord({
      name: "No Orders",
      email: "zero@example.com",
      createdAt: new Date("2026-12-01T10:00:00Z"),
    });

    const orders = [
      { customer: activeBuyer._id, status: "pending", total: 250 },
      { customer: activeBuyer._id, status: "confirmed", total: 400 },
      { customer: activeBuyer._id, status: "delivered", total: 150 },
      { customer: activeBuyer._id, status: "cancelled", total: 999 },
      { customer: cancelledOnly._id, status: "cancelled", total: 500 },
    ];

    const { app } = createTestServer({
      authUsers: [admin],
      customerRecords: [zeroOrders, cancelledOnly, activeBuyer],
      orders,
    });

    await withServer(app, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/admin/customers`, {
        headers: { cookie: makeCookieFor(admin) },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.data.length, 3);

      assert.equal(body.data[0].name, "Active Buyer");
      assert.equal(body.data[0].orderCount, 3);
      assert.equal(body.data[0].totalSpent, 800);

      assert.equal(body.data[1].name, "Cancelled Only");
      assert.equal(body.data[1].orderCount, 0);
      assert.equal(body.data[1].totalSpent, 0);

      assert.equal(body.data[2].name, "No Orders");
      assert.equal(body.data[2].orderCount, 0);
      assert.equal(body.data[2].totalSpent, 0);
    });
  });

  it("caps results at 500 customers and scopes order aggregation strictly to the returned 500-customer set", async () => {
    const admin = makeUserRecord({ role: "admin", email: "admin@example.com" });
    const totalCustomers = MAX_ADMIN_CUSTOMERS + 10;

    const customers = Array.from({ length: totalCustomers }, (_, i) =>
      makeUserRecord({
        name: `Customer ${i}`,
        email: `cust${i}@example.com`,
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, i, 0)),
      })
    );

    // Put an order on the oldest customer (outside top 500) and on the newest customer (inside top 500)
    const outsideCustomer = customers[0];
    const newestCustomer = customers[totalCustomers - 1];
    const orders = [
      { customer: outsideCustomer._id, status: "delivered", total: 1200 },
      { customer: newestCustomer._id, status: "delivered", total: 350 },
    ];

    const { app, orderModel } = createTestServer({
      authUsers: [admin],
      customerRecords: customers,
      orders,
    });

    await withServer(app, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/admin/customers`, {
        headers: { cookie: makeCookieFor(admin) },
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.data.length, MAX_ADMIN_CUSTOMERS);
      assert.equal(String(body.data[0]._id), String(newestCustomer._id));
      assert.equal(body.data[0].orderCount, 1);
      assert.equal(body.data[0].totalSpent, 350);

      // Verify aggregation $match restricted customer IDs to the exact 500 returned customers
      assert.equal(orderModel.capturedPipelines.length, 1);
      const matchIds = orderModel.capturedPipelines[0][0].$match.customer.$in.map(
        (id) => String(id)
      );
      assert.equal(matchIds.length, MAX_ADMIN_CUSTOMERS);
      assert.equal(matchIds.includes(String(outsideCustomer._id)), false);
      assert.equal(matchIds.includes(String(newestCustomer._id)), true);
    });
  });

  it("returns 503 DATABASE_UNAVAILABLE when customer query or order aggregation fails", async () => {
    const admin = makeUserRecord({ role: "admin", email: "admin@example.com" });
    const customer = makeUserRecord({ email: "cust@example.com" });

    const findFail = createTestServer({
      authUsers: [admin],
      customerRecords: [customer],
      throwOnUserFind: true,
    });
    await withServer(findFail.app, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/admin/customers`, {
        headers: { cookie: makeCookieFor(admin) },
      });
      assert.equal(res.status, 503);
      const body = await res.json();
      assert.equal(body.error.code, "DATABASE_UNAVAILABLE");
    });

    const aggFail = createTestServer({
      authUsers: [admin],
      customerRecords: [customer],
      throwOnOrderAggregate: true,
    });
    await withServer(aggFail.app, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/admin/customers`, {
        headers: { cookie: makeCookieFor(admin) },
      });
      assert.equal(res.status, 503);
      const body = await res.json();
      assert.equal(body.error.code, "DATABASE_UNAVAILABLE");
    });
  });
});

describe("Admin Customer Block / Unblock API — PATCH /api/admin/customers/:id (Phase 6.2)", () => {
  it("rejects guest (401), customer (403), and missing/invalid CSRF header (403)", async () => {
    const admin = makeUserRecord({ role: "admin", email: "admin@example.com" });
    const customer = makeUserRecord({ email: "cust@example.com" });
    const { app } = createTestServer({
      authUsers: [admin, customer],
      customerRecords: [customer],
    });

    await withServer(app, async (baseUrl) => {
      const guestRes = await fetch(
        `${baseUrl}/api/admin/customers/${customer._id}`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
          },
          body: JSON.stringify({ status: "blocked" }),
        }
      );
      assert.equal(guestRes.status, 401);

      const customerRes = await fetch(
        `${baseUrl}/api/admin/customers/${customer._id}`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(customer),
          },
          body: JSON.stringify({ status: "blocked" }),
        }
      );
      assert.equal(customerRes.status, 403);
      const custBody = await customerRes.json();
      assert.equal(custBody.error.message, "Admins only");

      const noCsrfRes = await fetch(
        `${baseUrl}/api/admin/customers/${customer._id}`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            cookie: makeCookieFor(admin),
          },
          body: JSON.stringify({ status: "blocked" }),
        }
      );
      assert.equal(noCsrfRes.status, 403);
      const csrfBody = await noCsrfRes.json();
      assert.equal(csrfBody.error.code, "CSRF_HEADER_REQUIRED");
    });
  });

  it("blocks and unblocks a verified customer, persists status, strips unknown fields, and returns only safe fields", async () => {
    const admin = makeUserRecord({ role: "admin", email: "admin@example.com" });
    const customer = makeUserRecord({
      name: "Asha Devi",
      email: "asha@example.com",
      status: "active",
    });

    const { app } = createTestServer({
      authUsers: [admin],
      customerRecords: [customer],
    });

    await withServer(app, async (baseUrl) => {
      const blockRes = await fetch(
        `${baseUrl}/api/admin/customers/${customer._id}`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(admin),
          },
          body: JSON.stringify({
            status: "blocked",
            role: "admin",
            name: "Hacked Name",
            email: "hacked@example.com",
          }),
        }
      );
      assert.equal(blockRes.status, 200);
      const blockBody = await blockRes.json();
      assert.equal(blockBody.success, true);
      assert.equal(blockBody.data.status, "blocked");
      assert.equal(blockBody.data.name, "Asha Devi");
      assert.equal(blockBody.data.email, "asha@example.com");
      assert.equal(customer.role, "customer");
      assert.equal(customer.status, "blocked");

      const expectedKeys = [
        "_id",
        "name",
        "email",
        "mobile",
        "status",
        "createdAt",
      ].sort();
      assert.deepEqual(Object.keys(blockBody.data).sort(), expectedKeys);
      assert.equal(blockBody.data.totp, undefined);
      assert.equal(blockBody.data.security, undefined);
      assert.equal(blockBody.data.passwordHash, undefined);
      assert.equal(blockBody.data.__v, undefined);

      // Repeated block is idempotent
      const repeatBlockRes = await fetch(
        `${baseUrl}/api/admin/customers/${customer._id}`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(admin),
          },
          body: JSON.stringify({ status: "blocked" }),
        }
      );
      assert.equal(repeatBlockRes.status, 200);
      assert.equal((await repeatBlockRes.json()).data.status, "blocked");

      // Unblock customer
      const unblockRes = await fetch(
        `${baseUrl}/api/admin/customers/${customer._id}`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(admin),
          },
          body: JSON.stringify({ status: "active" }),
        }
      );
      assert.equal(unblockRes.status, 200);
      assert.equal((await unblockRes.json()).data.status, "active");
      assert.equal(customer.status, "active");
    });
  });

  it("refuses modifying admin accounts (404), pending signups (404), malformed/missing IDs (404), and invalid status (400)", async () => {
    const admin = makeUserRecord({ role: "admin", email: "admin@example.com" });
    const pending = makeUserRecord({
      email: "pending@example.com",
      totp: { enabled: false },
    });
    const verified = makeUserRecord({ email: "verified@example.com" });

    const { app } = createTestServer({
      authUsers: [admin],
      customerRecords: [admin, pending, verified],
    });

    await withServer(app, async (baseUrl) => {
      const cookie = makeCookieFor(admin);

      const adminTargetRes = await fetch(
        `${baseUrl}/api/admin/customers/${admin._id}`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie,
          },
          body: JSON.stringify({ status: "blocked" }),
        }
      );
      assert.equal(adminTargetRes.status, 404);
      assert.equal(admin.status, "active");

      const pendingTargetRes = await fetch(
        `${baseUrl}/api/admin/customers/${pending._id}`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie,
          },
          body: JSON.stringify({ status: "blocked" }),
        }
      );
      assert.equal(pendingTargetRes.status, 404);
      assert.equal(pending.status, "active");

      const badIdRes = await fetch(`${baseUrl}/api/admin/customers/not-an-id`, {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          "x-requested-with": "nutrigram",
          cookie,
        },
        body: JSON.stringify({ status: "blocked" }),
      });
      assert.equal(badIdRes.status, 404);

      const missingIdRes = await fetch(
        `${baseUrl}/api/admin/customers/${new mongoose.Types.ObjectId()}`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie,
          },
          body: JSON.stringify({ status: "blocked" }),
        }
      );
      assert.equal(missingIdRes.status, 404);

      const badStatusRes = await fetch(
        `${baseUrl}/api/admin/customers/${verified._id}`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie,
          },
          body: JSON.stringify({ status: "suspended" }),
        }
      );
      assert.equal(badStatusRes.status, 400);
    });
  });

  it("immediately rejects blocked customer on authenticated requests (403 ACCOUNT_BLOCKED) and login (401 generic), while admin auth still works", async () => {
    const admin = makeUserRecord({ role: "admin", email: "admin@example.com" });
    const customer = makeUserRecord({ email: "blocked-flow@example.com" });

    const { app } = createTestServer({
      authUsers: [admin],
      customerRecords: [customer],
    });

    await withServer(app, async (baseUrl) => {
      const adminCookie = makeCookieFor(admin);
      const customerCookie = makeCookieFor(customer);

      // Block the customer
      const blockRes = await fetch(
        `${baseUrl}/api/admin/customers/${customer._id}`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie: adminCookie,
          },
          body: JSON.stringify({ status: "blocked" }),
        }
      );
      assert.equal(blockRes.status, 200);

      // Subsequent authenticated request is rejected with 403 ACCOUNT_BLOCKED
      const meRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { cookie: customerCookie },
      });
      assert.equal(meRes.status, 403);
      const meBody = await meRes.json();
      assert.equal(meBody.error.code, "ACCOUNT_BLOCKED");

      // Blocked customer login returns generic 401 "Invalid details or code"
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-requested-with": "nutrigram",
        },
        body: JSON.stringify({
          identifier: customer.email,
          code: "123456",
        }),
      });
      assert.equal(loginRes.status, 401);
      const loginBody = await loginRes.json();
      assert.equal(loginBody.error.message, "Invalid details or code");

      // Admin authentication continues working normally
      const adminMeRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { cookie: adminCookie },
      });
      assert.equal(adminMeRes.status, 200);
      const adminMeBody = await adminMeRes.json();
      assert.equal(adminMeBody.data.role, "admin");
    });
  });

  it("returns 503 DATABASE_UNAVAILABLE when database update fails", async () => {
    const admin = makeUserRecord({ role: "admin", email: "admin@example.com" });
    const customer = makeUserRecord({ email: "cust@example.com" });

    const { app } = createTestServer({
      authUsers: [admin],
      customerRecords: [customer],
      throwOnUserUpdate: true,
    });

    await withServer(app, async (baseUrl) => {
      const res = await fetch(
        `${baseUrl}/api/admin/customers/${customer._id}`,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(admin),
          },
          body: JSON.stringify({ status: "blocked" }),
        }
      );
      assert.equal(res.status, 503);
      const body = await res.json();
      assert.equal(body.error.code, "DATABASE_UNAVAILABLE");
    });
  });
});

describe("Admin Customer 2FA Reset API — POST /api/admin/customers/:id/reset-2fa (Phase 6.3)", () => {
  it("rejects guest (401), authenticated customer (403), and missing/invalid CSRF header (403)", async () => {
    const admin = makeUserRecord({ role: "admin", email: "admin@example.com" });
    const customer = makeUserRecord({ email: "cust@example.com" });
    const { app } = createTestServer({
      authUsers: [admin, customer],
      customerRecords: [customer],
    });

    await withServer(app, async (baseUrl) => {
      const guestRes = await fetch(
        `${baseUrl}/api/admin/customers/${customer._id}/reset-2fa`,
        {
          method: "POST",
          headers: { "x-requested-with": "nutrigram" },
        }
      );
      assert.equal(guestRes.status, 401);

      const customerRes = await fetch(
        `${baseUrl}/api/admin/customers/${customer._id}/reset-2fa`,
        {
          method: "POST",
          headers: {
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(customer),
          },
        }
      );
      assert.equal(customerRes.status, 403);
      assert.equal((await customerRes.json()).error.message, "Admins only");

      const noCsrfRes = await fetch(
        `${baseUrl}/api/admin/customers/${customer._id}/reset-2fa`,
        {
          method: "POST",
          headers: { cookie: makeCookieFor(admin) },
        }
      );
      assert.equal(noCsrfRes.status, 403);
      assert.equal((await noCsrfRes.json()).error.code, "CSRF_HEADER_REQUIRED");
    });
  });

  it("resets verified customer 2FA, encrypts new secret, resets lastUsedStep & lockout, returns QR/manualKey/whatsappUrl once, and strips unknown body fields", async () => {
    const admin = makeUserRecord({ role: "admin", email: "admin@example.com" });
    const oldSecretPlain = "OLDSECRETBASE32";
    const oldEncrypted = encryptTotpSecret(oldSecretPlain, {
      key: TEST_TOTP_KEY,
    });
    const customer = makeUserRecord({
      name: "Rohan Verma",
      email: "rohan@example.com",
      mobile: "919876543210",
      totp: {
        enabled: true,
        secret: oldEncrypted,
        lastUsedStep: 999999,
      },
      security: {
        failedAttempts: 5,
        lockUntil: new Date(Date.now() + 15 * 60 * 1000),
      },
    });

    const { app } = createTestServer({
      authUsers: [admin],
      customerRecords: [customer],
    });

    await withServer(app, async (baseUrl) => {
      const adminCookie = makeCookieFor(admin);
      const resetRes = await fetch(
        `${baseUrl}/api/admin/customers/${customer._id}/reset-2fa`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie: adminCookie,
          },
          body: JSON.stringify({
            role: "admin",
            status: "blocked",
            manualKey: "CLIENT_OVERRIDE",
          }),
        }
      );

      assert.equal(resetRes.status, 200);
      const body = await resetRes.json();
      assert.equal(body.success, true);
      assert.ok(body.data.qrCodeDataUrl.startsWith("data:image/png;base64,"));
      assert.ok(
        typeof body.data.manualKey === "string" &&
          body.data.manualKey.length >= 16 &&
          body.data.manualKey !== oldSecretPlain &&
          body.data.manualKey !== "CLIENT_OVERRIDE"
      );
      assert.equal(body.data.whatsappUrl, "https://wa.me/919876543210");
      assert.equal(body.data.customer.status, "active");
      assert.equal(body.data.customer.totp, undefined);
      assert.equal(body.data.customer.security, undefined);

      // Persisted secret is encrypted, differs from previous, and decrypts to manualKey
      assert.notDeepEqual(customer.totp.secret, oldEncrypted);
      const decrypted = decryptTotpSecret(customer.totp.secret, {
        key: TEST_TOTP_KEY,
      });
      assert.equal(decrypted, body.data.manualKey);

      // Replay and lockout state reset
      assert.equal(customer.totp.lastUsedStep, null);
      assert.equal(customer.security.failedAttempts, 0);
      assert.equal(customer.security.lockUntil, null);
      assert.equal(customer.role, "customer");

      // Setup credentials never appear in ordinary customer-list responses
      const listRes = await fetch(`${baseUrl}/api/admin/customers`, {
        headers: { cookie: adminCookie },
      });
      assert.equal(listRes.status, 200);
      const listBody = await listRes.json();
      assert.equal(listBody.data.length, 1);
      assert.equal(listBody.data[0].qrCodeDataUrl, undefined);
      assert.equal(listBody.data[0].manualKey, undefined);
      assert.equal(listBody.data[0].totp, undefined);
      assert.equal(listBody.data[0].security, undefined);
    });
  });

  it("returns whatsappUrl: null when verified customer has only an email address", async () => {
    const admin = makeUserRecord({ role: "admin", email: "admin@example.com" });
    const emailOnly = makeUserRecord({
      email: "emailonly@example.com",
      mobile: undefined,
    });

    const { app } = createTestServer({
      authUsers: [admin],
      customerRecords: [emailOnly],
    });

    await withServer(app, async (baseUrl) => {
      const res = await fetch(
        `${baseUrl}/api/admin/customers/${emailOnly._id}/reset-2fa`,
        {
          method: "POST",
          headers: {
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(admin),
          },
        }
      );
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.data.whatsappUrl, null);
      assert.ok(body.data.qrCodeDataUrl.startsWith("data:image/png;base64,"));
    });
  });

  it("rejects resetting admin accounts (404), pending signups (404), malformed IDs (404), and nonexistent IDs (404)", async () => {
    const admin = makeUserRecord({ role: "admin", email: "admin@example.com" });
    const adminOldSecret = admin.totp.secret;
    const pending = makeUserRecord({
      email: "pending@example.com",
      totp: { enabled: false, secret: { ciphertext: "p", iv: "p", authTag: "p" } },
    });
    const pendingOldSecret = pending.totp.secret;

    const { app } = createTestServer({
      authUsers: [admin],
      customerRecords: [admin, pending],
    });

    await withServer(app, async (baseUrl) => {
      const cookie = makeCookieFor(admin);

      const adminRes = await fetch(
        `${baseUrl}/api/admin/customers/${admin._id}/reset-2fa`,
        {
          method: "POST",
          headers: { "x-requested-with": "nutrigram", cookie },
        }
      );
      assert.equal(adminRes.status, 404);
      assert.deepEqual(admin.totp.secret, adminOldSecret);

      const pendingRes = await fetch(
        `${baseUrl}/api/admin/customers/${pending._id}/reset-2fa`,
        {
          method: "POST",
          headers: { "x-requested-with": "nutrigram", cookie },
        }
      );
      assert.equal(pendingRes.status, 404);
      assert.deepEqual(pending.totp.secret, pendingOldSecret);

      const badIdRes = await fetch(
        `${baseUrl}/api/admin/customers/invalid-id/reset-2fa`,
        {
          method: "POST",
          headers: { "x-requested-with": "nutrigram", cookie },
        }
      );
      assert.equal(badIdRes.status, 404);

      const missingRes = await fetch(
        `${baseUrl}/api/admin/customers/${new mongoose.Types.ObjectId()}/reset-2fa`,
        {
          method: "POST",
          headers: { "x-requested-with": "nutrigram", cookie },
        }
      );
      assert.equal(missingRes.status, 404);
    });
  });

  it("does not mutate account when QR generation or encryption fails, and returns 503 on database failure", async () => {
    const admin = makeUserRecord({ role: "admin", email: "admin@example.com" });
    const oldSecret = encryptTotpSecret("OLDSECRET1234567", {
      key: TEST_TOTP_KEY,
    });
    const customer = makeUserRecord({
      email: "safe@example.com",
      totp: { enabled: true, secret: oldSecret, lastUsedStep: 42 },
      security: { failedAttempts: 3, lockUntil: null },
    });

    const enrollFail = createTestServer({
      authUsers: [admin],
      customerRecords: [customer],
      throwOnEnrollment: true,
    });
    await withServer(enrollFail.app, async (baseUrl) => {
      const res = await fetch(
        `${baseUrl}/api/admin/customers/${customer._id}/reset-2fa`,
        {
          method: "POST",
          headers: {
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(admin),
          },
        }
      );
      assert.equal(res.status, 500);
      assert.deepEqual(customer.totp.secret, oldSecret);
      assert.equal(customer.totp.lastUsedStep, 42);
      assert.equal(customer.security.failedAttempts, 3);
    });

    const encryptFail = createTestServer({
      authUsers: [admin],
      customerRecords: [customer],
      throwOnEncrypt: true,
    });
    await withServer(encryptFail.app, async (baseUrl) => {
      const res = await fetch(
        `${baseUrl}/api/admin/customers/${customer._id}/reset-2fa`,
        {
          method: "POST",
          headers: {
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(admin),
          },
        }
      );
      assert.equal(res.status, 500);
      assert.deepEqual(customer.totp.secret, oldSecret);
      assert.equal(customer.totp.lastUsedStep, 42);
    });

    const dbReadFail = createTestServer({
      authUsers: [admin],
      customerRecords: [customer],
      throwOnUserFindOne: true,
    });
    await withServer(dbReadFail.app, async (baseUrl) => {
      const res = await fetch(
        `${baseUrl}/api/admin/customers/${customer._id}/reset-2fa`,
        {
          method: "POST",
          headers: {
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(admin),
          },
        }
      );
      assert.equal(res.status, 503);
      assert.equal((await res.json()).error.code, "DATABASE_UNAVAILABLE");
    });

    const dbUpdateFail = createTestServer({
      authUsers: [admin],
      customerRecords: [customer],
      throwOnUserUpdate: true,
    });
    await withServer(dbUpdateFail.app, async (baseUrl) => {
      const res = await fetch(
        `${baseUrl}/api/admin/customers/${customer._id}/reset-2fa`,
        {
          method: "POST",
          headers: {
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(admin),
          },
        }
      );
      assert.equal(res.status, 503);
      assert.equal((await res.json()).error.code, "DATABASE_UNAVAILABLE");
      assert.deepEqual(customer.totp.secret, oldSecret);
    });
  });

  it("allows only one concurrent 2FA reset to succeed and returns 409 without credentials for the losing request", async () => {
    const admin = makeUserRecord({ role: "admin", email: "admin@example.com" });
    const oldSecret = encryptTotpSecret("JBSWY3DPEHPK3PXP", {
      key: TEST_TOTP_KEY,
    });
    const customer = makeUserRecord({
      email: "concurrent-reset@example.com",
      totp: {
        enabled: true,
        secret: oldSecret,
        lastUsedStep: 888,
      },
      security: {
        failedAttempts: 4,
        lockUntil: new Date(Date.now() + 60_000),
      },
    });

    // Barrier ensures both requests read the same oldSecret before either calls findOneAndUpdate
    let arrivedCount = 0;
    let releaseBarrier;
    const bothArrived = new Promise((resolve) => {
      releaseBarrier = resolve;
    });
    const generatedSecrets = [];

    const { app } = createTestServer({
      authUsers: [admin],
      customerRecords: [customer],
      createEnrollmentFn: async ({ identifier }) => {
        const bundle = await createTotpEnrollment({ identifier });
        generatedSecrets.push(bundle.secret);
        arrivedCount += 1;
        if (arrivedCount === 2) {
          releaseBarrier();
        }
        await bothArrived;
        return bundle;
      },
    });

    await withServer(app, async (baseUrl) => {
      const cookie = makeCookieFor(admin);
      const [res1, res2] = await Promise.all([
        fetch(`${baseUrl}/api/admin/customers/${customer._id}/reset-2fa`, {
          method: "POST",
          headers: { "x-requested-with": "nutrigram", cookie },
        }),
        fetch(`${baseUrl}/api/admin/customers/${customer._id}/reset-2fa`, {
          method: "POST",
          headers: { "x-requested-with": "nutrigram", cookie },
        }),
      ]);

      const body1 = await res1.json();
      const body2 = await res2.json();
      const pairs = [
        { status: res1.status, body: body1 },
        { status: res2.status, body: body2 },
      ];

      const winners = pairs.filter((p) => p.status === 200);
      const losers = pairs.filter((p) => p.status === 409);

      assert.equal(winners.length, 1);
      assert.equal(losers.length, 1);
      assert.equal(losers[0].body.error.code, "TOTP_RESET_CONFLICT");
      assert.equal(losers[0].body.data, undefined);

      const persistedPlain = decryptTotpSecret(customer.totp.secret, {
        key: TEST_TOTP_KEY,
      });
      assert.equal(persistedPlain, winners[0].body.data.manualKey);
      assert.equal(generatedSecrets.length, 2);
      assert.equal(customer.totp.lastUsedStep, null);
      assert.equal(customer.security.failedAttempts, 0);
      assert.equal(customer.security.lockUntil, null);
    });
  });

  it("invalidates the old TOTP secret on login and accepts a valid code from the new secret", async () => {
    const admin = makeUserRecord({ role: "admin", email: "admin@example.com" });
    const oldSecretPlain = authenticator.generateSecret();
    const oldEncrypted = encryptTotpSecret(oldSecretPlain, {
      key: TEST_TOTP_KEY,
    });
    const customer = makeUserRecord({
      email: "totp-regression@example.com",
      totp: {
        enabled: true,
        secret: oldEncrypted,
        lastUsedStep: null,
      },
      security: {
        failedAttempts: 0,
        lockUntil: null,
      },
    });

    const { app } = createTestServer({
      authUsers: [admin],
      customerRecords: [customer],
    });

    await withServer(app, async (baseUrl) => {
      const resetRes = await fetch(
        `${baseUrl}/api/admin/customers/${customer._id}/reset-2fa`,
        {
          method: "POST",
          headers: {
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(admin),
          },
        }
      );
      assert.equal(resetRes.status, 200);
      const resetBody = await resetRes.json();
      const newSecretPlain = resetBody.data.manualKey;
      assert.notEqual(newSecretPlain, oldSecretPlain);

      // Old TOTP code must be rejected
      const oldCode = authenticator.generate(oldSecretPlain);
      const oldLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-requested-with": "nutrigram",
        },
        body: JSON.stringify({
          identifier: customer.email,
          code: oldCode,
        }),
      });
      assert.equal(oldLoginRes.status, 401);
      assert.equal(
        (await oldLoginRes.json()).error.message,
        "Invalid details or code"
      );

      // New TOTP code must succeed and issue session cookie
      const newCode = authenticator.generate(newSecretPlain);
      const newLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-requested-with": "nutrigram",
        },
        body: JSON.stringify({
          identifier: customer.email,
          code: newCode,
        }),
      });
      assert.equal(newLoginRes.status, 200);
      const loginBody = await newLoginRes.json();
      assert.equal(loginBody.success, true);
      assert.equal(loginBody.data.role, "customer");
      assert.ok(
        (newLoginRes.headers.get("set-cookie") || "").includes(
          `${SESSION_COOKIE_NAME}=`
        )
      );
    });
  });
});

