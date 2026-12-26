import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createApp } from "../src/app.js";
import { createProductRoutes } from "../src/routes/product.routes.js";
import { createProductController } from "../src/controllers/product.controller.js";
import { createRequireAuth, requireAdmin } from "../src/middleware/auth.middleware.js";
import {
  listPublicProducts,
  getPublicProductById,
  listAdminProducts,
  createAdminProduct,
  updateAdminProduct,
  deleteAdminProduct,
} from "../src/services/product.service.js";
import { Product } from "../src/models/Product.js";
import { signAuthToken, verifyAuthToken } from "../src/services/jwt.service.js";
import { SESSION_COOKIE_NAME } from "../src/utils/sessionCookie.js";

const TEST_JWT_SECRET =
  "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";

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
  { shouldThrow = false } = {}
) {
  const items = initialProducts.map((p) =>
    p instanceof Product ? p : new Product(p)
  );

  return {
    items,
    find(filter) {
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
          let results = items.filter((item) => {
            if (filter.shown !== undefined && item.shown !== filter.shown) {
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

    async findOne(filter) {
      if (shouldThrow) throw new Error("DB error");
      return (
        items.find(
          (item) =>
            String(item._id) === String(filter._id) &&
            (filter.shown === undefined || item.shown === filter.shown)
        ) || null
      );
    },

    async create(payload) {
      if (shouldThrow) throw new Error("DB error");
      const doc = new Product({
        _id: new mongoose.Types.ObjectId(),
        ...payload,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await doc.validate();
      items.push(doc);
      return doc;
    },

    async findByIdAndUpdate(id, update) {
      if (shouldThrow) throw new Error("DB error");
      const idx = items.findIndex((item) => String(item._id) === String(id));
      if (idx === -1) return null;

      const current = items[idx].toObject();
      const merged = new Product({
        ...current,
        ...update.$set,
        _id: items[idx]._id,
        updatedAt: new Date(),
      });
      await merged.validate();
      items[idx] = merged;
      return merged;
    },

    async findByIdAndDelete(id) {
      if (shouldThrow) throw new Error("DB error");
      const idx = items.findIndex((item) => String(item._id) === String(id));
      if (idx === -1) return null;
      const [removed] = items.splice(idx, 1);
      return removed;
    },
  };
}

describe("Admin Product Management APIs", () => {
  const servers = [];

  after(() => {
    for (const srv of servers) {
      srv.close();
    }
  });

  function setupServer({
    initialProducts = [],
    shouldThrow = false,
    deleteImage = async () => ({ status: "deleted" }),
  } = {}) {
    const usersMap = new Map([
      [
        "admin-1",
        {
          _id: "admin-1",
          name: "Store Owner",
          email: "owner@nutrigram.in",
          role: "admin",
          status: "active",
        },
      ],
      [
        "customer-1",
        {
          _id: "customer-1",
          name: "Aarav",
          email: "aarav@example.com",
          role: "customer",
          status: "active",
        },
      ],
      [
        "blocked-admin",
        {
          _id: "blocked-admin",
          name: "Blocked Admin",
          email: "blocked@nutrigram.in",
          role: "admin",
          status: "blocked",
        },
      ],
    ]);

    const productModel = createInMemoryProductModel(initialProducts, {
      shouldThrow,
    });
    const productController = createProductController({
      listProducts: (query) => listPublicProducts(query, { productModel }),
      getProductById: (id) => getPublicProductById(id, { productModel }),
      listAdmin: () => listAdminProducts({ productModel }),
      createProduct: (body) => createAdminProduct(body, { productModel }),
      updateProduct: (id, body) =>
        updateAdminProduct(id, body, { productModel }),
      deleteProduct: (id) =>
        deleteAdminProduct(id, { productModel, deleteImage }),
    });

    const requireAuth = createRequireAuth({
      userModel: createMockUserModel(usersMap),
      verifyToken: (token) => verifyAuthToken(token, { secret: TEST_JWT_SECRET }),
    });

    const app = createApp({
      databaseMiddleware: (_req, _res, next) => next(),
      productRouter: createProductRoutes({
        productController,
        requireAuthMiddleware: requireAuth,
        requireAdminMiddleware: requireAdmin,
      }),
    });

    const srv = app.listen(0);
    servers.push(srv);

    const signCookie = (userId, role) =>
      `${SESSION_COOKIE_NAME}=${signAuthToken(
        { userId, role },
        { secret: TEST_JWT_SECRET }
      )}`;

    return {
      port: srv.address().port,
      productModel,
      adminCookie: signCookie("admin-1", "admin"),
      customerCookie: signCookie("customer-1", "customer"),
      blockedAdminCookie: signCookie("blocked-admin", "admin"),
    };
  }

  describe("Authorization & CSRF", () => {
    it("rejects guest (401), customer (403), and blocked admin (403) across all admin endpoints", async () => {
      const id = new mongoose.Types.ObjectId();
      const { port, customerCookie, blockedAdminCookie } = setupServer();
      const base = `http://127.0.0.1:${port}`;

      const requests = [
        { method: "GET", path: "/api/admin/products" },
        {
          method: "POST",
          path: "/api/admin/products",
          body: { name: "Oats", price: 100, stock: 5 },
        },
        {
          method: "PATCH",
          path: `/api/admin/products/${id}`,
          body: { stock: 10 },
        },
        { method: "DELETE", path: `/api/admin/products/${id}` },
      ];

      for (const r of requests) {
        const guestRes = await fetch(`${base}${r.path}`, {
          method: r.method,
          headers: {
            "Content-Type": "application/json",
            "x-requested-with": "nutrigram",
          },
          body: r.body ? JSON.stringify(r.body) : undefined,
        });
        assert.equal(guestRes.status, 401);

        const custRes = await fetch(`${base}${r.path}`, {
          method: r.method,
          headers: {
            "Content-Type": "application/json",
            "x-requested-with": "nutrigram",
            Cookie: customerCookie,
          },
          body: r.body ? JSON.stringify(r.body) : undefined,
        });
        assert.equal(custRes.status, 403);
        assert.equal((await custRes.json()).error.message, "Admins only");

        const blockedRes = await fetch(`${base}${r.path}`, {
          method: r.method,
          headers: {
            "Content-Type": "application/json",
            "x-requested-with": "nutrigram",
            Cookie: blockedAdminCookie,
          },
          body: r.body ? JSON.stringify(r.body) : undefined,
        });
        assert.equal(blockedRes.status, 403);
        assert.equal((await blockedRes.json()).error.code, "ACCOUNT_BLOCKED");
      }
    });

    it("enforces x-requested-with CSRF header on admin write endpoints", async () => {
      const { port, adminCookie } = setupServer();
      const res = await fetch(`http://127.0.0.1:${port}/api/admin/products`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminCookie,
        },
        body: JSON.stringify({ name: "Ragi", price: 90, stock: 10 }),
      });
      assert.equal(res.status, 403);
      assert.equal((await res.json()).error.code, "CSRF_HEADER_REQUIRED");
    });
  });

  describe("GET /api/admin/products", () => {
    it("returns all products including hidden ones, sorted newest first with finalPrice and no internal metadata", async () => {
      const olderVisible = new Product({
        _id: new mongoose.Types.ObjectId(),
        name: "Older Visible",
        price: 100,
        discountPercent: 0,
        stock: 10,
        shown: true,
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
        updatedAt: new Date("2026-12-01T00:00:00.000Z"),
      });
      const newerHidden = new Product({
        _id: new mongoose.Types.ObjectId(),
        name: "Newer Hidden",
        price: 200,
        discountPercent: 25,
        stock: 0,
        shown: false,
        createdAt: new Date("2026-12-10T00:00:00.000Z"),
        updatedAt: new Date("2026-12-10T00:00:00.000Z"),
      });

      const { port, adminCookie } = setupServer({
        initialProducts: [olderVisible, newerHidden],
      });

      const res = await fetch(`http://127.0.0.1:${port}/api/admin/products`, {
        headers: { Cookie: adminCookie },
      });
      const body = await res.json();

      assert.equal(res.status, 200);
      assert.equal(body.data.length, 2);
      assert.equal(body.data[0].name, "Newer Hidden");
      assert.equal(body.data[0].shown, false);
      assert.equal(body.data[0].finalPrice, 150);
      assert.equal(body.data[1].name, "Older Visible");
      assert.equal("__v" in body.data[0], false);
      assert.equal("id" in body.data[0], false);
    });
  });

  describe("POST /api/admin/products", () => {
    it("creates a product with defaults, optional description, finalPrice, and strips internal/unknown fields", async () => {
      const { port, adminCookie } = setupServer();
      const fakeId = new mongoose.Types.ObjectId();

      const res = await fetch(`http://127.0.0.1:${port}/api/admin/products`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-requested-with": "nutrigram",
          Cookie: adminCookie,
        },
        body: JSON.stringify({
          _id: String(fakeId),
          __v: 99,
          createdAt: "2020-01-01T00:00:00.000Z",
          name: "  Organic Bajra Atta  ",
          price: 150,
          discountPercent: 10,
          stock: 30,
          extraField: "ignored",
        }),
      });
      const body = await res.json();

      assert.equal(res.status, 201);
      assert.equal(body.success, true);
      assert.notEqual(body.data._id, String(fakeId));
      assert.equal(body.data.name, "Organic Bajra Atta");
      assert.equal(body.data.category, "General");
      assert.equal(body.data.packSize, "1 kg");
      assert.equal(body.data.shown, true);
      assert.equal(body.data.finalPrice, 135);
      assert.equal("__v" in body.data, false);
      assert.equal("extraField" in body.data, false);
    });

    it("rejects missing required fields and invalid types or out-of-range values", async () => {
      const { port, adminCookie } = setupServer();

      const invalidBodies = [
        {},
        { name: "A", price: 100, stock: 5 },
        { name: "Valid Name", price: -1, stock: 5 },
        { name: "Valid Name", price: 99.5, stock: 5 },
        { name: "Valid Name", price: "100", stock: 5 },
        { name: "Valid Name", price: 100, discountPercent: 91, stock: 5 },
        { name: "Valid Name", price: 100, stock: -1 },
      ];

      for (const payload of invalidBodies) {
        const res = await fetch(`http://127.0.0.1:${port}/api/admin/products`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-requested-with": "nutrigram",
            Cookie: adminCookie,
          },
          body: JSON.stringify(payload),
        });
        assert.equal(res.status, 400);
        assert.equal((await res.json()).error.code, "VALIDATION_ERROR");
      }
    });
  });

  describe("PATCH /api/admin/products/:id", () => {
    it("partially updates supplied fields while preserving unspecified fields and existing image", async () => {
      const id = new mongoose.Types.ObjectId();
      const existing = new Product({
        _id: id,
        name: "Flax Seeds",
        description: "Raw flax seeds",
        category: "Seeds",
        packSize: "500 g",
        price: 120,
        discountPercent: 0,
        stock: 15,
        shown: true,
        image: {
          url: "https://res.cloudinary.com/nutrigram/image/upload/v1/flax.webp",
          publicId: "nutrigram/flax",
        },
      });

      const { port, adminCookie } = setupServer({ initialProducts: [existing] });

      const res = await fetch(
        `http://127.0.0.1:${port}/api/admin/products/${id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "x-requested-with": "nutrigram",
            Cookie: adminCookie,
          },
          body: JSON.stringify({
            discountPercent: 25,
            stock: 40,
            _id: "000000000000000000000000",
          }),
        }
      );
      const body = await res.json();

      assert.equal(res.status, 200);
      assert.equal(body.data.name, "Flax Seeds");
      assert.equal(body.data.category, "Seeds");
      assert.equal(body.data.price, 120);
      assert.equal(body.data.discountPercent, 25);
      assert.equal(body.data.stock, 40);
      assert.equal(body.data.finalPrice, 90);
      assert.equal(
        body.data.image.url,
        "https://res.cloudinary.com/nutrigram/image/upload/v1/flax.webp"
      );
    });

    it("rejects empty body, invalid ObjectId, and nonexistent product", async () => {
      const id = new mongoose.Types.ObjectId();
      const missingId = new mongoose.Types.ObjectId();
      const existing = new Product({
        _id: id,
        name: "Flax Seeds",
        price: 120,
        stock: 15,
      });

      const { port, adminCookie } = setupServer({ initialProducts: [existing] });

      const emptyRes = await fetch(
        `http://127.0.0.1:${port}/api/admin/products/${id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "x-requested-with": "nutrigram",
            Cookie: adminCookie,
          },
          body: JSON.stringify({}),
        }
      );
      assert.equal(emptyRes.status, 400);

      const badIdRes = await fetch(
        `http://127.0.0.1:${port}/api/admin/products/bad-id`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "x-requested-with": "nutrigram",
            Cookie: adminCookie,
          },
          body: JSON.stringify({ stock: 10 }),
        }
      );
      assert.equal(badIdRes.status, 404);
      assert.equal((await badIdRes.json()).error.code, "PRODUCT_NOT_FOUND");

      const missingRes = await fetch(
        `http://127.0.0.1:${port}/api/admin/products/${missingId}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "x-requested-with": "nutrigram",
            Cookie: adminCookie,
          },
          body: JSON.stringify({ stock: 10 }),
        }
      );
      assert.equal(missingRes.status, 404);
      assert.equal((await missingRes.json()).error.code, "PRODUCT_NOT_FOUND");
    });

    it("cleans up in-scope Cloudinary image only after MongoDB deletion succeeds", async () => {
      const id = new mongoose.Types.ObjectId();
      const callOrder = [];
      const deletedPublicIds = [];
      const existing = new Product({
        _id: id,
        name: "Organic Chia Seeds",
        price: 299,
        stock: 20,
        image: {
          url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/products/chia-1.jpg",
          publicId: "nutrigram/products/chia-1",
        },
      });

      const { port, adminCookie, productModel } = setupServer({
        initialProducts: [existing],
        deleteImage: async (publicId) => {
          callOrder.push("cloudinary");
          deletedPublicIds.push(publicId);
          return { status: "deleted" };
        },
      });

      const origFindByIdAndDelete = productModel.findByIdAndDelete.bind(productModel);
      productModel.findByIdAndDelete = async (targetId) => {
        const result = await origFindByIdAndDelete(targetId);
        callOrder.push("mongodb");
        return result;
      };

      const res = await fetch(
        `http://127.0.0.1:${port}/api/admin/products/${id}`,
        {
          method: "DELETE",
          headers: {
            "x-requested-with": "nutrigram",
            Cookie: adminCookie,
          },
        }
      );
      const body = await res.json();

      assert.equal(res.status, 200);
      assert.deepEqual(body.data, { deleted: true, id: String(id) });
      assert.equal(productModel.items.length, 0);
      assert.deepEqual(deletedPublicIds, ["nutrigram/products/chia-1"]);
      assert.deepEqual(callOrder, ["mongodb", "cloudinary"]);
    });

    it("skips Cloudinary cleanup when product has no image or empty publicId", async () => {
      const idNoImage = new mongoose.Types.ObjectId();
      const idEmptyPublicId = new mongoose.Types.ObjectId();
      let deleteCalls = 0;

      const { port, adminCookie } = setupServer({
        initialProducts: [
          new Product({
            _id: idNoImage,
            name: "Flax Seeds",
            price: 150,
            stock: 10,
          }),
          {
            _id: idEmptyPublicId,
            name: "Pumpkin Seeds",
            price: 250,
            stock: 8,
            image: {
              url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/products/pumpkin.jpg",
              publicId: "",
            },
          },
        ],
        deleteImage: async () => {
          deleteCalls += 1;
          return { status: "deleted" };
        },
      });

      for (const targetId of [idNoImage, idEmptyPublicId]) {
        const res = await fetch(
          `http://127.0.0.1:${port}/api/admin/products/${targetId}`,
          {
            method: "DELETE",
            headers: {
              "x-requested-with": "nutrigram",
              Cookie: adminCookie,
            },
          }
        );
        const body = await res.json();
        assert.equal(res.status, 200);
        assert.deepEqual(body.data, { deleted: true, id: String(targetId) });
      }

      assert.equal(deleteCalls, 0);
    });

    it("never calls Cloudinary delete for publicIds outside nutrigram/products/", async () => {
      const idLogo = new mongoose.Types.ObjectId();
      const idOther = new mongoose.Types.ObjectId();
      let deleteCalls = 0;

      const { port, adminCookie } = setupServer({
        initialProducts: [
          {
            _id: idLogo,
            name: "Logo Asset Product",
            price: 100,
            stock: 5,
            image: {
              url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/logo/brand.png",
              publicId: "nutrigram/logo/brand",
            },
          },
          {
            _id: idOther,
            name: "External Folder Product",
            price: 120,
            stock: 5,
            image: {
              url: "https://res.cloudinary.com/demo/image/upload/v1/other/asset.png",
              publicId: "other/asset",
            },
          },
        ],
        deleteImage: async () => {
          deleteCalls += 1;
          return { status: "deleted" };
        },
      });

      for (const targetId of [idLogo, idOther]) {
        const res = await fetch(
          `http://127.0.0.1:${port}/api/admin/products/${targetId}`,
          {
            method: "DELETE",
            headers: {
              "x-requested-with": "nutrigram",
              Cookie: adminCookie,
            },
          }
        );
        assert.equal(res.status, 200);
      }

      assert.equal(deleteCalls, 0);
    });

    it("returns successful deletion response even if Cloudinary cleanup throws", async () => {
      const id = new mongoose.Types.ObjectId();
      let deleteAttempted = false;

      const { port, adminCookie, productModel } = setupServer({
        initialProducts: [
          new Product({
            _id: id,
            name: "Sunflower Seeds",
            price: 180,
            stock: 15,
            image: {
              url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/products/sunflower.jpg",
              publicId: "nutrigram/products/sunflower",
            },
          }),
        ],
        deleteImage: async () => {
          deleteAttempted = true;
          throw new Error("Cloudinary network failure");
        },
      });

      const res = await fetch(
        `http://127.0.0.1:${port}/api/admin/products/${id}`,
        {
          method: "DELETE",
          headers: {
            "x-requested-with": "nutrigram",
            Cookie: adminCookie,
          },
        }
      );
      const body = await res.json();

      assert.equal(res.status, 200);
      assert.deepEqual(body.data, { deleted: true, id: String(id) });
      assert.equal(productModel.items.length, 0);
      assert.equal(deleteAttempted, true);
    });

    it("does not call Cloudinary delete when product is not found or DB fails", async () => {
      const missingId = new mongoose.Types.ObjectId();
      let deleteCalls = 0;

      const serverMissing = setupServer({
        initialProducts: [],
        deleteImage: async () => {
          deleteCalls += 1;
          return { status: "deleted" };
        },
      });

      const missingRes = await fetch(
        `http://127.0.0.1:${serverMissing.port}/api/admin/products/${missingId}`,
        {
          method: "DELETE",
          headers: {
            "x-requested-with": "nutrigram",
            Cookie: serverMissing.adminCookie,
          },
        }
      );
      assert.equal(missingRes.status, 404);
      assert.equal((await missingRes.json()).error.code, "PRODUCT_NOT_FOUND");
      assert.equal(deleteCalls, 0);

      const serverDbFail = setupServer({
        shouldThrow: true,
        deleteImage: async () => {
          deleteCalls += 1;
          return { status: "deleted" };
        },
      });

      const dbFailRes = await fetch(
        `http://127.0.0.1:${serverDbFail.port}/api/admin/products/${missingId}`,
        {
          method: "DELETE",
          headers: {
            "x-requested-with": "nutrigram",
            Cookie: serverDbFail.adminCookie,
          },
        }
      );
      assert.equal(dbFailRes.status, 503);
      assert.equal((await dbFailRes.json()).error.code, "DATABASE_UNAVAILABLE");
      assert.equal(deleteCalls, 0);
    });
  });

  describe("DELETE /api/admin/products/:id", () => {
    it("deletes an existing product and returns 404 for nonexistent product", async () => {
      const id = new mongoose.Types.ObjectId();
      const existing = new Product({
        _id: id,
        name: "Sesame Seeds",
        price: 140,
        stock: 12,
      });

      const { port, adminCookie, productModel } = setupServer({
        initialProducts: [existing],
      });

      const delRes = await fetch(
        `http://127.0.0.1:${port}/api/admin/products/${id}`,
        {
          method: "DELETE",
          headers: {
            "x-requested-with": "nutrigram",
            Cookie: adminCookie,
          },
        }
      );
      const delBody = await delRes.json();

      assert.equal(delRes.status, 200);
      assert.deepEqual(delBody.data, { deleted: true, id: String(id) });
      assert.equal(productModel.items.length, 0);

      const missingRes = await fetch(
        `http://127.0.0.1:${port}/api/admin/products/${id}`,
        {
          method: "DELETE",
          headers: {
            "x-requested-with": "nutrigram",
            Cookie: adminCookie,
          },
        }
      );
      assert.equal(missingRes.status, 404);
      assert.equal((await missingRes.json()).error.code, "PRODUCT_NOT_FOUND");
    });

    it("cleans up in-scope Cloudinary image only after MongoDB deletion succeeds", async () => {
      const id = new mongoose.Types.ObjectId();
      const callOrder = [];
      const deletedPublicIds = [];
      const existing = new Product({
        _id: id,
        name: "Organic Chia Seeds",
        price: 299,
        stock: 20,
        image: {
          url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/products/chia-1.jpg",
          publicId: "nutrigram/products/chia-1",
        },
      });

      const { port, adminCookie, productModel } = setupServer({
        initialProducts: [existing],
        deleteImage: async (publicId) => {
          callOrder.push("cloudinary");
          deletedPublicIds.push(publicId);
          return { status: "deleted" };
        },
      });

      const origFindByIdAndDelete = productModel.findByIdAndDelete.bind(productModel);
      productModel.findByIdAndDelete = async (targetId) => {
        const result = await origFindByIdAndDelete(targetId);
        callOrder.push("mongodb");
        return result;
      };

      const res = await fetch(
        `http://127.0.0.1:${port}/api/admin/products/${id}`,
        {
          method: "DELETE",
          headers: {
            "x-requested-with": "nutrigram",
            Cookie: adminCookie,
          },
        }
      );
      const body = await res.json();

      assert.equal(res.status, 200);
      assert.deepEqual(body.data, { deleted: true, id: String(id) });
      assert.equal(productModel.items.length, 0);
      assert.deepEqual(deletedPublicIds, ["nutrigram/products/chia-1"]);
      assert.deepEqual(callOrder, ["mongodb", "cloudinary"]);
    });

    it("skips Cloudinary cleanup when product has no image or empty publicId", async () => {
      const idNoImage = new mongoose.Types.ObjectId();
      const idEmptyPublicId = new mongoose.Types.ObjectId();
      let deleteCalls = 0;

      const { port, adminCookie } = setupServer({
        initialProducts: [
          new Product({
            _id: idNoImage,
            name: "Flax Seeds",
            price: 150,
            stock: 10,
          }),
          {
            _id: idEmptyPublicId,
            name: "Pumpkin Seeds",
            price: 250,
            stock: 8,
            image: {
              url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/products/pumpkin.jpg",
              publicId: "",
            },
          },
        ],
        deleteImage: async () => {
          deleteCalls += 1;
          return { status: "deleted" };
        },
      });

      for (const targetId of [idNoImage, idEmptyPublicId]) {
        const res = await fetch(
          `http://127.0.0.1:${port}/api/admin/products/${targetId}`,
          {
            method: "DELETE",
            headers: {
              "x-requested-with": "nutrigram",
              Cookie: adminCookie,
            },
          }
        );
        const body = await res.json();
        assert.equal(res.status, 200);
        assert.deepEqual(body.data, { deleted: true, id: String(targetId) });
      }

      assert.equal(deleteCalls, 0);
    });

    it("never calls Cloudinary delete for publicIds outside nutrigram/products/", async () => {
      const idLogo = new mongoose.Types.ObjectId();
      const idOther = new mongoose.Types.ObjectId();
      let deleteCalls = 0;

      const { port, adminCookie } = setupServer({
        initialProducts: [
          {
            _id: idLogo,
            name: "Logo Asset Product",
            price: 100,
            stock: 5,
            image: {
              url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/logo/brand.png",
              publicId: "nutrigram/logo/brand",
            },
          },
          {
            _id: idOther,
            name: "External Folder Product",
            price: 120,
            stock: 5,
            image: {
              url: "https://res.cloudinary.com/demo/image/upload/v1/other/asset.png",
              publicId: "other/asset",
            },
          },
        ],
        deleteImage: async () => {
          deleteCalls += 1;
          return { status: "deleted" };
        },
      });

      for (const targetId of [idLogo, idOther]) {
        const res = await fetch(
          `http://127.0.0.1:${port}/api/admin/products/${targetId}`,
          {
            method: "DELETE",
            headers: {
              "x-requested-with": "nutrigram",
              Cookie: adminCookie,
            },
          }
        );
        assert.equal(res.status, 200);
      }

      assert.equal(deleteCalls, 0);
    });

    it("returns successful deletion response even if Cloudinary cleanup throws", async () => {
      const id = new mongoose.Types.ObjectId();
      let deleteAttempted = false;

      const { port, adminCookie, productModel } = setupServer({
        initialProducts: [
          new Product({
            _id: id,
            name: "Sunflower Seeds",
            price: 180,
            stock: 15,
            image: {
              url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/products/sunflower.jpg",
              publicId: "nutrigram/products/sunflower",
            },
          }),
        ],
        deleteImage: async () => {
          deleteAttempted = true;
          throw new Error("Cloudinary network failure");
        },
      });

      const res = await fetch(
        `http://127.0.0.1:${port}/api/admin/products/${id}`,
        {
          method: "DELETE",
          headers: {
            "x-requested-with": "nutrigram",
            Cookie: adminCookie,
          },
        }
      );
      const body = await res.json();

      assert.equal(res.status, 200);
      assert.deepEqual(body.data, { deleted: true, id: String(id) });
      assert.equal(productModel.items.length, 0);
      assert.equal(deleteAttempted, true);
    });

    it("does not call Cloudinary delete when product is not found or DB fails", async () => {
      const missingId = new mongoose.Types.ObjectId();
      let deleteCalls = 0;

      const serverMissing = setupServer({
        initialProducts: [],
        deleteImage: async () => {
          deleteCalls += 1;
          return { status: "deleted" };
        },
      });

      const missingRes = await fetch(
        `http://127.0.0.1:${serverMissing.port}/api/admin/products/${missingId}`,
        {
          method: "DELETE",
          headers: {
            "x-requested-with": "nutrigram",
            Cookie: serverMissing.adminCookie,
          },
        }
      );
      assert.equal(missingRes.status, 404);
      assert.equal((await missingRes.json()).error.code, "PRODUCT_NOT_FOUND");
      assert.equal(deleteCalls, 0);

      const serverDbFail = setupServer({
        shouldThrow: true,
        deleteImage: async () => {
          deleteCalls += 1;
          return { status: "deleted" };
        },
      });

      const dbFailRes = await fetch(
        `http://127.0.0.1:${serverDbFail.port}/api/admin/products/${missingId}`,
        {
          method: "DELETE",
          headers: {
            "x-requested-with": "nutrigram",
            Cookie: serverDbFail.adminCookie,
          },
        }
      );
      assert.equal(dbFailRes.status, 503);
      assert.equal((await dbFailRes.json()).error.code, "DATABASE_UNAVAILABLE");
      assert.equal(deleteCalls, 0);
    });
  });

  describe("Database error handling", () => {
    it("returns standardized 503 DATABASE_UNAVAILABLE on database failures", async () => {
      const id = new mongoose.Types.ObjectId();
      const { port, adminCookie } = setupServer({ shouldThrow: true });

      const res = await fetch(`http://127.0.0.1:${port}/api/admin/products`, {
        headers: { Cookie: adminCookie },
      });
      assert.equal(res.status, 503);
      assert.equal((await res.json()).error.code, "DATABASE_UNAVAILABLE");

      const delRes = await fetch(
        `http://127.0.0.1:${port}/api/admin/products/${id}`,
        {
          method: "DELETE",
          headers: {
            "x-requested-with": "nutrigram",
            Cookie: adminCookie,
          },
        }
      );
      assert.equal(delRes.status, 503);
      assert.equal((await delRes.json()).error.code, "DATABASE_UNAVAILABLE");
    });
  });
});

