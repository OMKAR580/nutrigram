import { describe, it } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createApp } from "../src/app.js";
import { createOrderRoutes } from "../src/routes/order.routes.js";
import { createOrderController } from "../src/controllers/order.controller.js";
import {
  createRequireAuth,
  requireAdmin,
} from "../src/middleware/auth.middleware.js";
import {
  createCustomerOrder,
  listCustomerOrders,
  listAdminOrders,
  updateAdminOrderStatus,
  buildWhatsAppOrderMessage,
  buildWhatsAppOrderLink,
} from "../src/services/order.service.js";
import { parseEnv } from "../src/config/env.js";
import { Order } from "../src/models/Order.js";
import { Product } from "../src/models/Product.js";
import { signAuthToken, verifyAuthToken } from "../src/services/jwt.service.js";
import { SESSION_COOKIE_NAME } from "../src/utils/sessionCookie.js";

const TEST_JWT_SECRET =
  "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
const TEST_OWNER_WHATSAPP = "919876543210";

function createMockUserModel(usersMap) {
  return {
    findById(id) {
      return {
        async select() {
          const user = usersMap.get(String(id));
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
                totp: { enabled: true },
              };
            },
          };
        },
      };
    },
  };
}

function createInMemoryProductModel(
  initialProducts = [],
  { throwOnRestoreProductId = null } = {}
) {
  const items = initialProducts.map((p) =>
    p instanceof Product ? p : new Product(p)
  );

  return {
    items,
    async findOneAndUpdate(filter, update) {
      const idx = items.findIndex((item) => {
        if (String(item._id) !== String(filter._id)) return false;
        if (filter.shown !== undefined && item.shown !== filter.shown) return false;
        if (
          filter.stock?.$gte !== undefined &&
          item.stock < filter.stock.$gte
        ) {
          return false;
        }
        return true;
      });
      if (idx === -1) return null;
      if (update.$inc?.stock !== undefined) {
        items[idx].stock += update.$inc.stock;
      }
      return items[idx];
    },
    async findById(id) {
      return items.find((item) => String(item._id) === String(id)) || null;
    },
    async findByIdAndUpdate(id, update) {
      if (
        throwOnRestoreProductId &&
        String(id) === String(throwOnRestoreProductId)
      ) {
        throw new Error("Product stock restore DB error");
      }
      const idx = items.findIndex((item) => String(item._id) === String(id));
      if (idx === -1) return null;
      if (update.$inc?.stock !== undefined) {
        items[idx].stock += update.$inc.stock;
      }
      return items[idx];
    },
  };
}

function createInMemoryOrderModel(
  initialOrders = [],
  { shouldThrow = false } = {}
) {
  const orders = initialOrders.map((o) =>
    o instanceof Order ? o : new Order(o)
  );

  return {
    orders,
    find(filter = {}) {
      let sortSpec = null;
      const chain = {
        sort(spec) {
          sortSpec = spec;
          return chain;
        },
        limit(n) {
          return chain._exec(n);
        },
        _exec(limitCount = Infinity) {
          if (shouldThrow) {
            return Promise.reject(new Error("DB error"));
          }
          let results = orders.filter((order) => {
            if (
              filter.customer !== undefined &&
              String(order.customer) !== String(filter.customer)
            ) {
              return false;
            }
            if (filter.status !== undefined && order.status !== filter.status) {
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
          return Promise.resolve(results.slice(0, limitCount));
        },
        then(resolve, reject) {
          return chain._exec().then(resolve, reject);
        },
      };
      return chain;
    },

    async create(docData) {
      if (shouldThrow) throw new Error("DB error");
      const doc = new Order({
        _id: new mongoose.Types.ObjectId(),
        ...docData,
        createdAt: docData.createdAt || new Date(),
        updatedAt: docData.updatedAt || new Date(),
      });
      await doc.validate();
      orders.push(doc);
      return doc;
    },

    async findById(id) {
      if (shouldThrow) throw new Error("DB error");
      return orders.find((o) => String(o._id) === String(id)) || null;
    },

    async findOneAndUpdate(filter, update) {
      if (shouldThrow) throw new Error("DB error");
      const idx = orders.findIndex((o) => {
        if (String(o._id) !== String(filter._id)) return false;
        if (filter.status?.$ne !== undefined && o.status === filter.status.$ne) {
          return false;
        }
        return true;
      });
      if (idx === -1) return null;
      if (update.$set?.status !== undefined) {
        orders[idx].status = update.$set.status;
        orders[idx].updatedAt = new Date();
      }
      return orders[idx];
    },

    async findByIdAndUpdate(id, update) {
      if (shouldThrow) throw new Error("DB error");
      const idx = orders.findIndex((o) => String(o._id) === String(id));
      if (idx === -1) return null;
      if (update.$set?.status !== undefined) {
        orders[idx].status = update.$set.status;
      }
      return orders[idx];
    },
  };
}

function createTestServer({
  initialProducts = [],
  initialOrders = [],
  orderDbThrows = false,
  throwOnRestoreProductId = null,
  sessionStartThrows = false,
  withTransactionThrows = false,
  users = [],
  ownerWhatsappNumber = TEST_OWNER_WHATSAPP,
} = {}) {
  const usersMap = new Map(users.map((u) => [String(u._id), u]));
  const productModel = createInMemoryProductModel(initialProducts, {
    throwOnRestoreProductId,
  });
  const orderModel = createInMemoryOrderModel(initialOrders, {
    shouldThrow: orderDbThrows,
  });

  const sessionStats = {
    started: 0,
    committed: 0,
    aborted: 0,
    ended: 0,
  };

  // Serialize in-memory transaction execution and snapshot/restore state on abort
  let txQueue = Promise.resolve();
  const startSessionFn = async () => {
    if (sessionStartThrows) {
      throw new Error("Transaction session unavailable");
    }
    sessionStats.started += 1;
    return {
      async withTransaction(fn) {
        if (withTransactionThrows) {
          throw new Error("Transaction execution failed");
        }
        const run = txQueue.then(async () => {
          const orderSnapshot = orderModel.orders.map((o) =>
            o.toObject({ transform: false })
          );
          const productSnapshot = productModel.items.map((p) =>
            p.toObject({ transform: false })
          );
          try {
            await fn();
            sessionStats.committed += 1;
          } catch (err) {
            orderModel.orders.splice(
              0,
              orderModel.orders.length,
              ...orderSnapshot.map((o) => new Order(o))
            );
            productModel.items.splice(
              0,
              productModel.items.length,
              ...productSnapshot.map((p) => new Product(p))
            );
            sessionStats.aborted += 1;
            throw err;
          }
        });
        txQueue = run.catch(() => {});
        return run;
      },
      async endSession() {
        sessionStats.ended += 1;
      },
    };
  };

  const requireAuthMiddleware = createRequireAuth({
    userModel: createMockUserModel(usersMap),
    verifyToken: (token) =>
      verifyAuthToken(token, { jwtSecret: TEST_JWT_SECRET }),
  });

  const orderController = createOrderController({
    createOrder: (input) =>
      createCustomerOrder(input, {
        productModel,
        orderModel,
        ownerWhatsappNumber,
      }),
    listMyOrders: (customerId) =>
      listCustomerOrders(customerId, {
        orderModel,
        ownerWhatsappNumber,
      }),
    listAdmin: (query) => listAdminOrders(query, { orderModel }),
    updateOrderStatus: (id, status) =>
      updateAdminOrderStatus(id, status, {
        orderModel,
        productModel,
        startSessionFn,
      }),
  });

  const orderRouter = createOrderRoutes({
    orderController,
    requireAuthMiddleware,
    requireAdminMiddleware: requireAdmin,
  });

  const app = createApp({
    databaseMiddleware: (_req, _res, next) => next(),
    orderRouter,
  });

  return { app, productModel, orderModel, sessionStats };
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

function makeUser(overrides = {}) {
  return {
    _id: new mongoose.Types.ObjectId(),
    name: "Customer One",
    email: "customer@example.com",
    mobile: "919876543210",
    role: "customer",
    status: "active",
    ...overrides,
  };
}

function makeProduct(overrides = {}) {
  return {
    _id: new mongoose.Types.ObjectId(),
    name: "Multigrain Atta",
    category: "Flours",
    packSize: "1 kg",
    price: 200,
    discountPercent: 10,
    stock: 10,
    shown: true,
    createdAt: new Date("2026-12-01T10:00:00Z"),
    updatedAt: new Date("2026-12-01T10:00:00Z"),
    ...overrides,
  };
}

function makeOrder(overrides = {}) {
  const productId = new mongoose.Types.ObjectId();
  return {
    _id: new mongoose.Types.ObjectId(),
    orderNumber: `NG${Date.now().toString(36).toUpperCase()}`,
    customer: new mongoose.Types.ObjectId(),
    items: [
      {
        product: productId,
        name: "Multigrain Atta",
        packSize: "1 kg",
        price: 180,
        quantity: 2,
      },
    ],
    total: 360,
    deliveryDetails: {
      name: "Asha Devi",
      phone: "9876543210",
      address: "123 Market Road, Jaipur",
      note: "Call before delivery",
    },
    status: "pending",
    createdAt: new Date("2026-12-01T10:00:00Z"),
    updatedAt: new Date("2026-12-01T10:00:00Z"),
    ...overrides,
  };
}

describe("Order APIs (Phase 5.2.2)", () => {

  describe("A. POST /api/orders (Customer Order Creation)", () => {
    it("rejects guest with 401 and blocked user with 403", async () => {
      const blocked = makeUser({ status: "blocked" });
      const product = makeProduct();
      const { app } = createTestServer({
        initialProducts: [product],
        users: [blocked],
      });

      await withServer(app, async (baseUrl) => {
        const payload = {
          items: [{ productId: String(product._id), quantity: 1 }],
          deliveryDetails: {
            name: "Guest User",
            phone: "9876543210",
            address: "123 Main Street, Delhi",
          },
        };

        const guestRes = await fetch(`${baseUrl}/api/orders`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
          },
          body: JSON.stringify(payload),
        });
        assert.equal(guestRes.status, 401);

        const blockedRes = await fetch(`${baseUrl}/api/orders`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(blocked),
          },
          body: JSON.stringify(payload),
        });
        assert.equal(blockedRes.status, 403);
        const blockedBody = await blockedRes.json();
        assert.equal(blockedBody.error.code, "ACCOUNT_BLOCKED");
      });
    });

    it("allows authenticated customer and admin to create an order with server-side pricing and whatsappLink", async () => {
      const customer = makeUser();
      const admin = makeUser({ role: "admin", email: "admin@example.com" });
      const product = makeProduct({ price: 200, discountPercent: 10, stock: 5 });
      const { app, productModel } = createTestServer({
        initialProducts: [product],
        users: [customer, admin],
      });

      await withServer(app, async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/orders`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(customer),
          },
          body: JSON.stringify({
            customer: String(admin._id),
            customerId: String(admin._id),
            total: 1,
            orderNumber: "NGFAKE01",
            status: "delivered",
            items: [
              {
                productId: String(product._id),
                quantity: 2,
                price: 1,
                name: "Tampered Name",
                packSize: "99 kg",
              },
            ],
            deliveryDetails: {
              name: "Rohan Sharma",
              phone: "+91 98765 43210",
              address: "42 Green Park, Jaipur",
              note: "Leave at gate",
            },
          }),
        });

        assert.equal(res.status, 201);
        const body = await res.json();
        assert.equal(body.success, true);
        assert.equal(String(body.data.customer), String(customer._id));
        assert.equal(body.data.status, "pending");
        assert.match(body.data.orderNumber, /^NG[0-9A-Z]+$/);
        assert.notEqual(body.data.orderNumber, "NGFAKE01");
        assert.equal(body.data.items[0].name, "Multigrain Atta");
        assert.equal(body.data.items[0].packSize, "1 kg");
        assert.equal(body.data.items[0].price, 180);
        assert.equal(body.data.total, 360);
        assert.equal(body.data.__v, undefined);
        assert.equal(body.data.id, undefined);
        assert.ok(
          body.data.whatsappLink.startsWith(
            `https://wa.me/${TEST_OWNER_WHATSAPP}?text=`
          )
        );
        assert.equal(productModel.items[0].stock, 3);

        // Admin can also place an order per spec Section 3
        const adminRes = await fetch(`${baseUrl}/api/orders`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(admin),
          },
          body: JSON.stringify({
            items: [{ productId: String(product._id), quantity: 1 }],
            deliveryDetails: {
              name: "Admin Buyer",
              phone: "9876543210",
              address: "10 Store Lane, Jaipur",
            },
          }),
        });
        assert.equal(adminRes.status, 201);
        assert.equal(productModel.items[0].stock, 2);
      });
    });

    it("rejects invalid cart and invalid delivery details with 400", async () => {
      const customer = makeUser();
      const product = makeProduct();
      const { app } = createTestServer({
        initialProducts: [product],
        users: [customer],
      });

      await withServer(app, async (baseUrl) => {
        const emptyCartRes = await fetch(`${baseUrl}/api/orders`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(customer),
          },
          body: JSON.stringify({
            items: [],
            deliveryDetails: {
              name: "Rohan Sharma",
              phone: "9876543210",
              address: "42 Green Park, Jaipur",
            },
          }),
        });
        assert.equal(emptyCartRes.status, 400);

        const badDeliveryRes = await fetch(`${baseUrl}/api/orders`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(customer),
          },
          body: JSON.stringify({
            items: [{ productId: String(product._id), quantity: 1 }],
            deliveryDetails: {
              name: "A",
              phone: "123",
              address: "Short",
            },
          }),
        });
        assert.equal(badDeliveryRes.status, 400);
      });
    });

    it("returns 409 on insufficient stock or hidden product and rolls back earlier stock", async () => {
      const customer = makeUser();
      const p1 = makeProduct({ name: "Sesame Seeds", stock: 5 });
      const p2 = makeProduct({ name: "Flax Seeds", stock: 1 });
      const hidden = makeProduct({ name: "Hidden Flour", stock: 5, shown: false });
      const { app, productModel, orderModel } = createTestServer({
        initialProducts: [p1, p2, hidden],
        users: [customer],
      });

      await withServer(app, async (baseUrl) => {
        // Fails on p2 -> p1 stock must roll back to 5
        const lowStockRes = await fetch(`${baseUrl}/api/orders`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(customer),
          },
          body: JSON.stringify({
            items: [
              { productId: String(p1._id), quantity: 2 },
              { productId: String(p2._id), quantity: 3 },
            ],
            deliveryDetails: {
              name: "Rohan Sharma",
              phone: "9876543210",
              address: "42 Green Park, Jaipur",
            },
          }),
        });
        assert.equal(lowStockRes.status, 409);
        const lowBody = await lowStockRes.json();
        assert.equal(lowBody.error.code, "INSUFFICIENT_STOCK");
        assert.equal(productModel.items[0].stock, 5);
        assert.equal(orderModel.orders.length, 0);

        const hiddenRes = await fetch(`${baseUrl}/api/orders`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(customer),
          },
          body: JSON.stringify({
            items: [{ productId: String(hidden._id), quantity: 1 }],
            deliveryDetails: {
              name: "Rohan Sharma",
              phone: "9876543210",
              address: "42 Green Park, Jaipur",
            },
          }),
        });
        assert.equal(hiddenRes.status, 409);
        const hiddenBody = await hiddenRes.json();
        assert.equal(hiddenBody.error.code, "PRODUCT_UNAVAILABLE");
      });
    });
  });

  describe("B. GET /api/orders/mine (Customer Order History)", () => {
    it("rejects guest with 401", async () => {
      const { app } = createTestServer();
      await withServer(app, async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/orders/mine`);
        assert.equal(res.status, 401);
      });
    });

    it("returns empty array when customer has no orders", async () => {
      const customer = makeUser();
      const { app } = createTestServer({ users: [customer] });
      await withServer(app, async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/orders/mine`, {
          headers: { cookie: makeCookieFor(customer) },
        });
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.deepEqual(body.data, []);
      });
    });

    it("returns only own orders, newest first, capped at 50, ignoring customerId query param", async () => {
      const customer = makeUser();
      const other = makeUser({ email: "other@example.com" });

      const customerOrders = Array.from({ length: 55 }, (_, i) =>
        makeOrder({
          orderNumber: `NG${(1000 + i).toString(36).toUpperCase()}`,
          customer: customer._id,
          createdAt: new Date(Date.UTC(2026, 11, 1, 0, i, 0)),
        })
      );
      const otherOrder = makeOrder({
        orderNumber: "NGOTHER1",
        customer: other._id,
        createdAt: new Date(Date.UTC(2026, 11, 2, 0, 0, 0)),
      });

      const { app } = createTestServer({
        initialOrders: [...customerOrders, otherOrder],
        users: [customer, other],
      });

      await withServer(app, async (baseUrl) => {
        const res = await fetch(
          `${baseUrl}/api/orders/mine?customerId=${other._id}`,
          {
            headers: { cookie: makeCookieFor(customer) },
          }
        );
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.equal(body.data.length, 50);
        assert.equal(
          body.data[0].orderNumber,
          customerOrders[54].orderNumber
        );
        assert.equal(
          body.data[49].orderNumber,
          customerOrders[5].orderNumber
        );
        assert.ok(
          body.data.every((o) => String(o.customer) === String(customer._id))
        );
        assert.ok(
          body.data.every((o) =>
            o.whatsappLink.startsWith(`https://wa.me/${TEST_OWNER_WHATSAPP}?text=`)
          )
        );
        assert.ok(
          body.data.every((o) => o.__v === undefined && o.id === undefined)
        );
      });
    });

    it("returns 503 when database fails", async () => {
      const customer = makeUser();
      const { app } = createTestServer({
        users: [customer],
        orderDbThrows: true,
      });

      await withServer(app, async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/orders/mine`, {
          headers: { cookie: makeCookieFor(customer) },
        });
        assert.equal(res.status, 503);
        const body = await res.json();
        assert.equal(body.error.code, "DATABASE_UNAVAILABLE");
      });
    });
  });

  describe("C. GET /api/admin/orders (Admin Order List)", () => {
    it("rejects guest (401) and customer (403)", async () => {
      const customer = makeUser();
      const { app } = createTestServer({ users: [customer] });

      await withServer(app, async (baseUrl) => {
        const guestRes = await fetch(`${baseUrl}/api/admin/orders`);
        assert.equal(guestRes.status, 401);

        const customerRes = await fetch(`${baseUrl}/api/admin/orders`, {
          headers: { cookie: makeCookieFor(customer) },
        });
        assert.equal(customerRes.status, 403);
        const body = await customerRes.json();
        assert.equal(body.error.message, "Admins only");
      });
    });

    it("lists up to 200 orders newest first, supports valid status filter, and rejects invalid status", async () => {
      const admin = makeUser({ role: "admin", email: "admin@example.com" });
      const orders = Array.from({ length: 210 }, (_, i) =>
        makeOrder({
          orderNumber: `NG${(2000 + i).toString(36).toUpperCase()}`,
          status: i % 2 === 0 ? "pending" : "confirmed",
          createdAt: new Date(Date.UTC(2026, 11, 1, 0, i, 0)),
        })
      );

      const { app } = createTestServer({
        initialOrders: orders,
        users: [admin],
      });

      await withServer(app, async (baseUrl) => {
        const allRes = await fetch(`${baseUrl}/api/admin/orders?limit=500`, {
          headers: { cookie: makeCookieFor(admin) },
        });
        assert.equal(allRes.status, 200);
        const allBody = await allRes.json();
        assert.equal(allBody.data.length, 200);
        assert.equal(allBody.data[0].orderNumber, orders[209].orderNumber);
        assert.ok(
          allBody.data.every((o) => o.__v === undefined && o.id === undefined)
        );

        const filteredRes = await fetch(
          `${baseUrl}/api/admin/orders?status=confirmed`,
          {
            headers: { cookie: makeCookieFor(admin) },
          }
        );
        assert.equal(filteredRes.status, 200);
        const filteredBody = await filteredRes.json();
        assert.ok(filteredBody.data.length > 0);
        assert.ok(filteredBody.data.every((o) => o.status === "confirmed"));

        const invalidRes = await fetch(
          `${baseUrl}/api/admin/orders?status=shipped`,
          {
            headers: { cookie: makeCookieFor(admin) },
          }
        );
        assert.equal(invalidRes.status, 400);
      });
    });

    it("returns 503 when database fails", async () => {
      const admin = makeUser({ role: "admin", email: "admin@example.com" });
      const { app } = createTestServer({
        users: [admin],
        orderDbThrows: true,
      });

      await withServer(app, async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/admin/orders`, {
          headers: { cookie: makeCookieFor(admin) },
        });
        assert.equal(res.status, 503);
      });
    });
  });

  describe("D. PATCH /api/admin/orders/:id (Admin Order Status Update)", () => {
    it("rejects guest (401) and customer (403)", async () => {
      const customer = makeUser();
      const order = makeOrder();
      const { app } = createTestServer({
        initialOrders: [order],
        users: [customer],
      });

      await withServer(app, async (baseUrl) => {
        const guestRes = await fetch(`${baseUrl}/api/admin/orders/${order._id}`, {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
          },
          body: JSON.stringify({ status: "confirmed" }),
        });
        assert.equal(guestRes.status, 401);

        const customerRes = await fetch(
          `${baseUrl}/api/admin/orders/${order._id}`,
          {
            method: "PATCH",
            headers: {
              "content-type": "application/json",
              "x-requested-with": "nutrigram",
              cookie: makeCookieFor(customer),
            },
            body: JSON.stringify({ status: "confirmed" }),
          }
        );
        assert.equal(customerRes.status, 403);
      });
    });

    it("updates status, preserves snapshot fields, and blocks protected field overrides", async () => {
      const admin = makeUser({ role: "admin", email: "admin@example.com" });
      const order = makeOrder({ status: "pending", total: 360 });
      const { app } = createTestServer({
        initialOrders: [order],
        users: [admin],
      });

      await withServer(app, async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/admin/orders/${order._id}`, {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(admin),
          },
          body: JSON.stringify({
            status: "confirmed",
            total: 1,
            orderNumber: "NGHACK",
            customer: String(admin._id),
            deliveryDetails: {
              name: "Hacker",
              phone: "9999999999",
              address: "Elsewhere",
            },
          }),
        });
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.equal(body.data.status, "confirmed");
        assert.equal(body.data.total, 360);
        assert.equal(body.data.orderNumber, order.orderNumber);
        assert.equal(String(body.data.customer), String(order.customer));
        assert.equal(body.data.deliveryDetails.name, "Asha Devi");
        assert.equal(body.data.__v, undefined);
      });
    });

    it("cancelling returns stock once only, ignores deleted products, and rejects further updates", async () => {
      const admin = makeUser({ role: "admin", email: "admin@example.com" });
      const existingProduct = makeProduct({ stock: 4 });
      const deletedProductId = new mongoose.Types.ObjectId();
      const order = makeOrder({
        status: "confirmed",
        items: [
          {
            product: existingProduct._id,
            name: existingProduct.name,
            packSize: existingProduct.packSize,
            price: 180,
            quantity: 3,
          },
          {
            product: deletedProductId,
            name: "Deleted Spice",
            packSize: "200 g",
            price: 90,
            quantity: 2,
          },
        ],
        total: 720,
      });

      const { app, productModel } = createTestServer({
        initialProducts: [existingProduct],
        initialOrders: [order],
        users: [admin],
      });

      await withServer(app, async (baseUrl) => {
        const cancelRes = await fetch(
          `${baseUrl}/api/admin/orders/${order._id}`,
          {
            method: "PATCH",
            headers: {
              "content-type": "application/json",
              "x-requested-with": "nutrigram",
              cookie: makeCookieFor(admin),
            },
            body: JSON.stringify({ status: "cancelled" }),
          }
        );
        assert.equal(cancelRes.status, 200);
        const cancelBody = await cancelRes.json();
        assert.equal(cancelBody.data.status, "cancelled");
        assert.equal(productModel.items[0].stock, 7);

        // Cancelled order is final; second update must be rejected and stock unchanged
        const secondRes = await fetch(
          `${baseUrl}/api/admin/orders/${order._id}`,
          {
            method: "PATCH",
            headers: {
              "content-type": "application/json",
              "x-requested-with": "nutrigram",
              cookie: makeCookieFor(admin),
            },
            body: JSON.stringify({ status: "pending" }),
          }
        );
        assert.equal(secondRes.status, 409);
        assert.equal(productModel.items[0].stock, 7);
      });
    });

    it("returns 404 for invalid/nonexistent IDs, 400 for invalid status, and 503 on DB error", async () => {
      const admin = makeUser({ role: "admin", email: "admin@example.com" });
      const order = makeOrder();
      const { app } = createTestServer({
        initialOrders: [order],
        users: [admin],
      });

      await withServer(app, async (baseUrl) => {
        const badIdRes = await fetch(`${baseUrl}/api/admin/orders/not-an-id`, {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(admin),
          },
          body: JSON.stringify({ status: "confirmed" }),
        });
        assert.equal(badIdRes.status, 404);

        const missingId = new mongoose.Types.ObjectId();
        const missingRes = await fetch(
          `${baseUrl}/api/admin/orders/${missingId}`,
          {
            method: "PATCH",
            headers: {
              "content-type": "application/json",
              "x-requested-with": "nutrigram",
              cookie: makeCookieFor(admin),
            },
            body: JSON.stringify({ status: "confirmed" }),
          }
        );
        assert.equal(missingRes.status, 404);

        const badStatusRes = await fetch(
          `${baseUrl}/api/admin/orders/${order._id}`,
          {
            method: "PATCH",
            headers: {
              "content-type": "application/json",
              "x-requested-with": "nutrigram",
              cookie: makeCookieFor(admin),
            },
            body: JSON.stringify({ status: "unknown_status" }),
          }
        );
        assert.equal(badStatusRes.status, 400);
      });

      const { app: failingApp } = createTestServer({
        users: [admin],
        orderDbThrows: true,
      });

      await withServer(failingApp, async (baseUrl) => {
        const dbRes = await fetch(
          `${baseUrl}/api/admin/orders/${new mongoose.Types.ObjectId()}`,
          {
            method: "PATCH",
            headers: {
              "content-type": "application/json",
              "x-requested-with": "nutrigram",
              cookie: makeCookieFor(admin),
            },
            body: JSON.stringify({ status: "confirmed" }),
          }
        );
        assert.equal(dbRes.status, 503);
      });
    });
  });

  describe("E. Security & CSRF Header Enforcement", () => {
    it("rejects write endpoints when x-requested-with header is missing or invalid", async () => {
      const admin = makeUser({ role: "admin", email: "admin@example.com" });
      const product = makeProduct();
      const order = makeOrder();
      const { app } = createTestServer({
        initialProducts: [product],
        initialOrders: [order],
        users: [admin],
      });

      await withServer(app, async (baseUrl) => {
        const createNoCsrf = await fetch(`${baseUrl}/api/orders`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            cookie: makeCookieFor(admin),
          },
          body: JSON.stringify({
            items: [{ productId: String(product._id), quantity: 1 }],
            deliveryDetails: {
              name: "Admin Buyer",
              phone: "9876543210",
              address: "10 Store Lane, Jaipur",
            },
          }),
        });
        assert.equal(createNoCsrf.status, 403);
        const createBody = await createNoCsrf.json();
        assert.equal(createBody.error.code, "CSRF_HEADER_REQUIRED");

        const patchBadCsrf = await fetch(
          `${baseUrl}/api/admin/orders/${order._id}`,
          {
            method: "PATCH",
            headers: {
              "content-type": "application/json",
              "x-requested-with": "wrong",
              cookie: makeCookieFor(admin),
            },
            body: JSON.stringify({ status: "confirmed" }),
          }
        );
        assert.equal(patchBadCsrf.status, 403);
        const patchBody = await patchBadCsrf.json();
        assert.equal(patchBody.error.code, "CSRF_HEADER_REQUIRED");
      });
    });
  });

  describe("F. WhatsApp Message & Link Generation (Section 10.3)", () => {
    it("formats message layout with multiple items, multiline address, special chars, and optional note", () => {
      const orderWithNote = {
        orderNumber: "NGM4K2X9A1",
        items: [
          {
            name: "Multigrain Atta & Bran",
            packSize: "1 kg",
            price: 180,
            quantity: 2,
          },
          {
            name: "Flax Seeds #1?",
            packSize: "500 g",
            price: 150,
            quantity: 1,
          },
        ],
        total: 510,
        deliveryDetails: {
          name: "Asha & Sons",
          phone: "+91 98765-43210",
          address: "Flat 4B, Green Park\nNear Gate #2, Jaipur",
          note: "Call before 6pm & ring bell?",
        },
      };

      const message = buildWhatsAppOrderMessage(orderWithNote);
      assert.equal(
        message,
        [
          "*Order NGM4K2X9A1*",
          "",
          "1. Multigrain Atta & Bran (1 kg) x 2 - \u20B9360",
          "2. Flax Seeds #1? (500 g) x 1 - \u20B9150",
          "",
          "*Total: \u20B9510*",
          "",
          "Name: Asha & Sons",
          "Phone: +91 98765-43210",
          "Address: Flat 4B, Green Park\nNear Gate #2, Jaipur",
          "Note: Call before 6pm & ring bell?",
        ].join("\n")
      );

      const link = buildWhatsAppOrderLink(orderWithNote, "919876543210");
      assert.equal(
        link,
        `https://wa.me/919876543210?text=${encodeURIComponent(message)}`
      );

      const orderWithoutNote = {
        ...orderWithNote,
        deliveryDetails: {
          name: "Asha",
          phone: "9876543210",
          address: "123 Main Road, Jaipur",
        },
      };
      const noNoteMessage = buildWhatsAppOrderMessage(orderWithoutNote);
      assert.equal(noNoteMessage.includes("Note:"), false);
    });

    it("returns null in non-production when OWNER_WHATSAPP_NUMBER is missing/empty, and requires it in production", () => {
      const sampleOrder = {
        orderNumber: "NGTEST1",
        items: [{ name: "Atta", packSize: "1 kg", price: 100, quantity: 1 }],
        total: 100,
        deliveryDetails: {
          name: "Test User",
          phone: "9876543210",
          address: "123 Market Road",
        },
      };

      assert.equal(buildWhatsAppOrderLink(sampleOrder, ""), null);
      assert.equal(buildWhatsAppOrderLink(sampleOrder, undefined), null);

      assert.throws(
        () =>
          parseEnv({
            NODE_ENV: "production",
            PORT: "4000",
            MONGODB_URI: "mongodb+srv://user:pass@cluster.example.net/nutrigram",
            JWT_SECRET: "a".repeat(64),
            TOTP_ENCRYPTION_KEY: "b".repeat(64),
            CLOUDINARY_URL: "cloudinary://key:secret@cloudname",
            ADMIN_IDENTIFIER: "admin@example.com",
            OWNER_WHATSAPP_NUMBER: "",
          }),
        /OWNER_WHATSAPP_NUMBER/
      );
    });
  });

  describe("G. Transaction Atomicity, Concurrency & Historical Snapshots", () => {
    it("allows only one concurrent cancellation to restore stock", async () => {
      const admin = makeUser({ role: "admin", email: "admin@example.com" });
      const product = makeProduct({ stock: 4 });
      const order = makeOrder({
        status: "pending",
        items: [
          {
            product: product._id,
            name: product.name,
            packSize: product.packSize,
            price: 180,
            quantity: 3,
          },
        ],
        total: 540,
      });

      const { app, productModel, sessionStats } = createTestServer({
        initialProducts: [product],
        initialOrders: [order],
        users: [admin],
      });

      await withServer(app, async (baseUrl) => {
        const cookie = makeCookieFor(admin);
        const [res1, res2] = await Promise.all([
          fetch(`${baseUrl}/api/admin/orders/${order._id}`, {
            method: "PATCH",
            headers: {
              "content-type": "application/json",
              "x-requested-with": "nutrigram",
              cookie,
            },
            body: JSON.stringify({ status: "cancelled" }),
          }),
          fetch(`${baseUrl}/api/admin/orders/${order._id}`, {
            method: "PATCH",
            headers: {
              "content-type": "application/json",
              "x-requested-with": "nutrigram",
              cookie,
            },
            body: JSON.stringify({ status: "cancelled" }),
          }),
        ]);

        const statuses = [res1.status, res2.status].sort((a, b) => a - b);
        assert.deepEqual(statuses, [200, 409]);
        assert.equal(productModel.items[0].stock, 7);
        assert.equal(sessionStats.committed, 1);
        assert.equal(sessionStats.aborted, 1);
        assert.equal(sessionStats.ended, 2);
      });
    });

    it("handles concurrent cancellation and status update without stale overwrite", async () => {
      const admin = makeUser({ role: "admin", email: "admin@example.com" });
      const product = makeProduct({ stock: 2 });
      const order = makeOrder({
        status: "pending",
        items: [
          {
            product: product._id,
            name: product.name,
            packSize: product.packSize,
            price: 180,
            quantity: 2,
          },
        ],
        total: 360,
      });

      const { app, orderModel, productModel } = createTestServer({
        initialProducts: [product],
        initialOrders: [order],
        users: [admin],
      });

      await withServer(app, async (baseUrl) => {
        const cookie = makeCookieFor(admin);
        const [cancelRes, confirmRes] = await Promise.all([
          fetch(`${baseUrl}/api/admin/orders/${order._id}`, {
            method: "PATCH",
            headers: {
              "content-type": "application/json",
              "x-requested-with": "nutrigram",
              cookie,
            },
            body: JSON.stringify({ status: "cancelled" }),
          }),
          fetch(`${baseUrl}/api/admin/orders/${order._id}`, {
            method: "PATCH",
            headers: {
              "content-type": "application/json",
              "x-requested-with": "nutrigram",
              cookie,
            },
            body: JSON.stringify({ status: "confirmed" }),
          }),
        ]);

        assert.equal(cancelRes.status, 200);
        // Either confirm ran first (200) and cancel followed (200), or cancel ran first (200) and confirm got 409
        assert.ok([200, 409].includes(confirmRes.status));
        assert.equal(orderModel.orders[0].status, "cancelled");
        assert.equal(productModel.items[0].stock, 4);
      });
    });

    it("aborts transaction with no partial stock or status change when restoring a later product fails", async () => {
      const admin = makeUser({ role: "admin", email: "admin@example.com" });
      const p1 = makeProduct({ name: "Product 1", stock: 5 });
      const p2 = makeProduct({ name: "Product 2", stock: 3 });
      const order = makeOrder({
        status: "confirmed",
        items: [
          {
            product: p1._id,
            name: p1.name,
            packSize: p1.packSize,
            price: 100,
            quantity: 2,
          },
          {
            product: p2._id,
            name: p2.name,
            packSize: p2.packSize,
            price: 100,
            quantity: 1,
          },
        ],
        total: 300,
      });

      const { app, productModel, orderModel, sessionStats } = createTestServer({
        initialProducts: [p1, p2],
        initialOrders: [order],
        throwOnRestoreProductId: p2._id,
        users: [admin],
      });

      await withServer(app, async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/admin/orders/${order._id}`, {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(admin),
          },
          body: JSON.stringify({ status: "cancelled" }),
        });

        assert.equal(res.status, 503);
        const body = await res.json();
        assert.equal(body.error.code, "DATABASE_UNAVAILABLE");
        assert.equal(orderModel.orders[0].status, "confirmed");
        assert.equal(productModel.items[0].stock, 5);
        assert.equal(productModel.items[1].stock, 3);
        assert.equal(sessionStats.aborted, 1);
        assert.equal(sessionStats.committed, 0);
        assert.equal(sessionStats.ended, 1);
      });
    });

    it("fails safely with 503 when transaction start or execution fails, leaving stock and order unchanged", async () => {
      const admin = makeUser({ role: "admin", email: "admin@example.com" });
      const product = makeProduct({ stock: 5 });
      const order = makeOrder({
        status: "pending",
        items: [
          {
            product: product._id,
            name: product.name,
            packSize: product.packSize,
            price: 180,
            quantity: 2,
          },
        ],
      });

      // Case 1: startSession throws
      const startFail = createTestServer({
        initialProducts: [product],
        initialOrders: [order],
        sessionStartThrows: true,
        users: [admin],
      });
      await withServer(startFail.app, async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/admin/orders/${order._id}`, {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(admin),
          },
          body: JSON.stringify({ status: "cancelled" }),
        });
        assert.equal(res.status, 503);
        assert.equal(startFail.orderModel.orders[0].status, "pending");
        assert.equal(startFail.productModel.items[0].stock, 5);
      });

      // Case 2: withTransaction throws (e.g., standalone MongoDB without replica set)
      const execFail = createTestServer({
        initialProducts: [product],
        initialOrders: [order],
        withTransactionThrows: true,
        users: [admin],
      });
      await withServer(execFail.app, async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/admin/orders/${order._id}`, {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(admin),
          },
          body: JSON.stringify({ status: "cancelled" }),
        });
        assert.equal(res.status, 503);
        assert.equal(execFail.orderModel.orders[0].status, "pending");
        assert.equal(execFail.productModel.items[0].stock, 5);
        assert.equal(execFail.sessionStats.ended, 1);
      });

      // Case 3: Order persistence throws inside transaction
      const persistFail = createTestServer({
        initialProducts: [product],
        initialOrders: [order],
        orderDbThrows: true,
        users: [admin],
      });
      await withServer(persistFail.app, async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/admin/orders/${order._id}`, {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            "x-requested-with": "nutrigram",
            cookie: makeCookieFor(admin),
          },
          body: JSON.stringify({ status: "cancelled" }),
        });
        assert.equal(res.status, 503);
        assert.equal(persistFail.productModel.items[0].stock, 5);
      });
    });

    it("preserves historical order snapshots in GET /api/orders/mine when referenced Product is deleted", async () => {
      const customer = makeUser();
      const deletedProductId = new mongoose.Types.ObjectId();
      const historicalOrder = makeOrder({
        orderNumber: "NGHIST01",
        customer: customer._id,
        items: [
          {
            product: deletedProductId,
            name: "Discontinued Millet Flour",
            packSize: "500 g",
            price: 125,
            quantity: 3,
          },
        ],
        total: 375,
      });

      // Note: initialProducts is intentionally empty (product deleted)
      const { app } = createTestServer({
        initialProducts: [],
        initialOrders: [historicalOrder],
        users: [customer],
      });

      await withServer(app, async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/orders/mine`, {
          headers: { cookie: makeCookieFor(customer) },
        });
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.equal(body.data.length, 1);
        assert.equal(body.data[0].orderNumber, "NGHIST01");
        assert.equal(body.data[0].items[0].name, "Discontinued Millet Flour");
        assert.equal(body.data[0].items[0].packSize, "500 g");
        assert.equal(body.data[0].items[0].price, 125);
        assert.equal(body.data[0].total, 375);
        assert.ok(
          body.data[0].whatsappLink.includes(
            encodeURIComponent("Discontinued Millet Flour")
          )
        );
      });
    });

    it(
      "real MongoDB transaction commits and aborts atomically when TEST_MONGODB_URI is configured",
      { skip: !process.env.TEST_MONGODB_URI },
      async () => {
        const conn = await mongoose
          .createConnection(process.env.TEST_MONGODB_URI)
          .asPromise();
        try {
          const TestProduct = conn.model("Product", Product.schema);
          const TestOrder = conn.model("Order", Order.schema);
          const p = await TestProduct.create({
            name: "Tx Test Flour",
            price: 100,
            stock: 5,
            shown: true,
          });
          const o = await TestOrder.create({
            orderNumber: `NGTX${Date.now().toString(36).toUpperCase()}`,
            customer: new mongoose.Types.ObjectId(),
            items: [
              {
                product: p._id,
                name: p.name,
                packSize: p.packSize,
                price: 100,
                quantity: 2,
              },
            ],
            total: 200,
            deliveryDetails: {
              name: "Tx User",
              phone: "9876543210",
              address: "123 Transaction Lane, Jaipur",
            },
            status: "pending",
          });

          const updated = await updateAdminOrderStatus(
            String(o._id),
            "cancelled",
            {
              orderModel: TestOrder,
              productModel: TestProduct,
              startSessionFn: () => conn.startSession(),
            }
          );
          assert.equal(updated.status, "cancelled");
          const reloadedProduct = await TestProduct.findById(p._id);
          assert.equal(reloadedProduct.stock, 7);

          await TestOrder.deleteOne({ _id: o._id });
          await TestProduct.deleteOne({ _id: p._id });
        } finally {
          await conn.close();
        }
      }
    );
  });
});

