import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createApp } from "../src/app.js";
import { createProductRoutes } from "../src/routes/product.routes.js";
import { createProductController } from "../src/controllers/product.controller.js";
import {
  listPublicProducts,
  getPublicProductById,
  MAX_PUBLIC_PRODUCTS,
} from "../src/services/product.service.js";
import { Product } from "../src/models/Product.js";

function makeProductDoc(overrides = {}) {
  const doc = new Product({
    _id: overrides._id || new mongoose.Types.ObjectId(),
    name: overrides.name || "Multigrain Atta",
    description: overrides.description,
    category: overrides.category || "Flours",
    packSize: overrides.packSize || "1 kg",
    price: overrides.price ?? 200,
    discountPercent: overrides.discountPercent ?? 10,
    stock: overrides.stock ?? 20,
    shown: overrides.shown ?? true,
    createdAt: overrides.createdAt || new Date("2026-12-01T10:00:00.000Z"),
    updatedAt: overrides.updatedAt || new Date("2026-12-01T10:00:00.000Z"),
  });
  return doc;
}

function createInMemoryProductModel(
  initialProducts = [],
  { shouldThrow = false } = {}
) {
  const items = [...initialProducts];

  return {
    find(filter) {
      let sortSpec = null;
      let limitCount = Infinity;

      const chain = {
        sort(spec) {
          sortSpec = spec;
          return chain;
        },
        limit(n) {
          limitCount = n;
          return chain;
        },
        then(resolve, reject) {
          if (shouldThrow) {
            return Promise.reject(new Error("DB read error")).then(
              resolve,
              reject
            );
          }

          let results = items.filter((item) => {
            if (filter.shown !== undefined && item.shown !== filter.shown) {
              return false;
            }
            if (
              filter.category !== undefined &&
              item.category !== filter.category
            ) {
              return false;
            }
            return true;
          });

          if (sortSpec?.createdAt === -1) {
            results = results.sort(
              (a, b) =>
                new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            );
          }

          return Promise.resolve(results.slice(0, limitCount)).then(
            resolve,
            reject
          );
        },
      };

      return chain;
    },

    async findOne(filter) {
      if (shouldThrow) {
        throw new Error("DB read error");
      }

      const match = items.find((item) => {
        if (
          filter._id !== undefined &&
          String(item._id) !== String(filter._id)
        ) {
          return false;
        }
        if (filter.shown !== undefined && item.shown !== filter.shown) {
          return false;
        }
        return true;
      });

      return match || null;
    },
  };
}

describe("Public Product Read APIs (GET /api/products & GET /api/products/:id)", () => {
  const servers = [];

  after(() => {
    for (const srv of servers) {
      srv.close();
    }
  });

  function setupServer(productModel) {
    const productController = createProductController({
      listProducts: (query) => listPublicProducts(query, { productModel }),
      getProductById: (id) => getPublicProductById(id, { productModel }),
    });

    const app = createApp({
      databaseMiddleware: (_req, _res, next) => next(),
      productRouter: createProductRoutes({ productController }),
    });

    const srv = app.listen(0);
    servers.push(srv);
    return srv.address().port;
  }

  describe("GET /api/products", () => {
    it("returns only shown products sorted newest first with finalPrice and no internal metadata", async () => {
      const older = makeProductDoc({
        name: "Older Oats",
        price: 100,
        discountPercent: 0,
        shown: true,
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
      });
      const newer = makeProductDoc({
        name: "Newer Chia Seeds",
        category: "Seeds",
        price: 250,
        discountPercent: 20,
        shown: true,
        createdAt: new Date("2026-12-05T00:00:00.000Z"),
      });
      const hidden = makeProductDoc({
        name: "Hidden Item",
        shown: false,
        createdAt: new Date("2026-12-10T00:00:00.000Z"),
      });

      const port = setupServer(
        createInMemoryProductModel([older, hidden, newer])
      );

      const res = await fetch(`http://127.0.0.1:${port}/api/products`);
      const body = await res.json();

      assert.equal(res.status, 200);
      assert.equal(body.success, true);
      assert.equal(body.data.length, 2);
      assert.equal(body.data[0].name, "Newer Chia Seeds");
      assert.equal(body.data[0].finalPrice, 200);
      assert.equal(body.data[1].name, "Older Oats");
      assert.equal(body.data[1].finalPrice, 100);
      assert.equal("__v" in body.data[0], false);
      assert.equal("id" in body.data[0], false);
    });

    it("supports optional category filtering and ignores client attempts to override shown or limit", async () => {
      const flour = makeProductDoc({ name: "Ragi Flour", category: "Flours" });
      const seed = makeProductDoc({ name: "Flax Seeds", category: "Seeds" });
      const hiddenSeed = makeProductDoc({
        name: "Hidden Seeds",
        category: "Seeds",
        shown: false,
      });

      const port = setupServer(
        createInMemoryProductModel([flour, seed, hiddenSeed])
      );

      const res = await fetch(
        `http://127.0.0.1:${port}/api/products?category=Seeds&shown=false&limit=1000`
      );
      const body = await res.json();

      assert.equal(res.status, 200);
      assert.equal(body.data.length, 1);
      assert.equal(body.data[0].name, "Flax Seeds");
    });

    it("never returns more than 500 products", async () => {
      const manyProducts = Array.from({ length: 550 }, (_, idx) =>
        makeProductDoc({
          name: `Product ${idx}`,
          createdAt: new Date(1_700_000_000_000 + idx * 1000),
        })
      );

      const port = setupServer(createInMemoryProductModel(manyProducts));
      const res = await fetch(`http://127.0.0.1:${port}/api/products`);
      const body = await res.json();

      assert.equal(res.status, 200);
      assert.equal(body.data.length, MAX_PUBLIC_PRODUCTS);
      assert.equal(body.data[0].name, "Product 549");
    });

    it("rejects invalid category query parameter and returns empty array when no products match", async () => {
      const port = setupServer(createInMemoryProductModel([]));

      const emptyRes = await fetch(
        `http://127.0.0.1:${port}/api/products?category=Spices`
      );
      const emptyBody = await emptyRes.json();
      assert.equal(emptyRes.status, 200);
      assert.deepEqual(emptyBody.data, []);

      const invalidRes = await fetch(
        `http://127.0.0.1:${port}/api/products?category=a`
      );
      const invalidBody = await invalidRes.json();
      assert.equal(invalidRes.status, 400);
      assert.equal(invalidBody.error.code, "VALIDATION_ERROR");
    });
  });

  describe("GET /api/products/:id", () => {
    it("returns a visible product by valid ObjectId with finalPrice and no internal metadata", async () => {
      const id = new mongoose.Types.ObjectId();
      const visible = makeProductDoc({
        _id: id,
        name: "Jowar Flour",
        price: 150,
        discountPercent: 10,
        shown: true,
      });

      const port = setupServer(createInMemoryProductModel([visible]));
      const res = await fetch(`http://127.0.0.1:${port}/api/products/${id}`);
      const body = await res.json();

      assert.equal(res.status, 200);
      assert.equal(body.success, true);
      assert.equal(body.data.name, "Jowar Flour");
      assert.equal(body.data.finalPrice, 135);
      assert.equal("__v" in body.data, false);
      assert.equal("id" in body.data, false);
    });

    it("returns consistent 404 for malformed ObjectId, nonexistent product, and hidden product", async () => {
      const hiddenId = new mongoose.Types.ObjectId();
      const missingId = new mongoose.Types.ObjectId();
      const hidden = makeProductDoc({ _id: hiddenId, shown: false });

      const port = setupServer(createInMemoryProductModel([hidden]));

      for (const target of ["not-an-object-id", "123456789012", missingId, hiddenId]) {
        const res = await fetch(
          `http://127.0.0.1:${port}/api/products/${target}`
        );
        const body = await res.json();
        assert.equal(res.status, 404);
        assert.equal(body.success, false);
        assert.equal(body.error.code, "PRODUCT_NOT_FOUND");
        assert.equal(body.error.message, "Product not found");
      }
    });
  });

  describe("Error handling and regressions", () => {
    it("handles database failures safely with 503 DATABASE_UNAVAILABLE", async () => {
      const validId = new mongoose.Types.ObjectId();
      const port = setupServer(
        createInMemoryProductModel([], { shouldThrow: true })
      );

      const listRes = await fetch(`http://127.0.0.1:${port}/api/products`);
      assert.equal(listRes.status, 503);
      assert.equal((await listRes.json()).error.code, "DATABASE_UNAVAILABLE");

      const detailRes = await fetch(
        `http://127.0.0.1:${port}/api/products/${validId}`
      );
      assert.equal(detailRes.status, 503);
      assert.equal((await detailRes.json()).error.code, "DATABASE_UNAVAILABLE");
    });
  });
});
