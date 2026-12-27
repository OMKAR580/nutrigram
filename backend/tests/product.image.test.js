import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createApp } from "../src/app.js";
import { createProductRoutes } from "../src/routes/product.routes.js";
import { createProductController } from "../src/controllers/product.controller.js";
import { createRequireAuth, requireAdmin } from "../src/middleware/auth.middleware.js";
import { replaceAdminProductImage } from "../src/services/product.service.js";
import { Product } from "../src/models/Product.js";
import { signAuthToken, verifyAuthToken } from "../src/services/jwt.service.js";
import { SESSION_COOKIE_NAME } from "../src/utils/sessionCookie.js";
import { MAX_IMAGE_SIZE_BYTES } from "../src/utils/imageValidation.js";
import { AppError } from "../src/utils/appError.js";

const TEST_JWT_SECRET =
  "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";

const VALID_JPEG_BUF = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
]);

const VALID_PNG_BUF = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01,
  0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00,
  0x1f, 0x15, 0xc4, 0x89,
]);

const VALID_WEBP_BUF = (() => {
  const buf = Buffer.alloc(24);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(16, 4);
  buf.write("WEBP", 8, "ascii");
  buf.write("VP8 ", 12, "ascii");
  buf.writeUInt32LE(4, 16);
  buf.writeUInt32LE(0x12345678, 20);
  return buf;
})();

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
  { throwOnUpdate = false, eventLog = [] } = {}
) {
  const items = initialProducts.map((p) =>
    p instanceof Product ? p : new Product(p)
  );

  return {
    items,
    async findById(id) {
      eventLog.push(`db:findById:${id}`);
      return items.find((item) => String(item._id) === String(id)) || null;
    },
    async findByIdAndUpdate(id, update) {
      eventLog.push(`db:update:${id}`);
      if (throwOnUpdate) {
        throw new Error("Simulated MongoDB write failure");
      }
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
  };
}

describe("POST /api/admin/products/:id/image (Admin Product Image Upload & Replacement)", () => {
  const servers = [];

  after(() => {
    for (const srv of servers) {
      srv.close();
    }
  });

  function setupServer({
    initialProducts = [],
    throwOnUpdate = false,
    uploadImpl = null,
    deleteImpl = null,
  } = {}) {
    const eventLog = [];
    const uploadedCalls = [];
    const deletedCalls = [];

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
      throwOnUpdate,
      eventLog,
    });

    const uploadImage = async (buffer, mimeType) => {
      eventLog.push("cloudinary:upload");
      uploadedCalls.push({ size: buffer.length, mimeType });
      if (uploadImpl) {
        return uploadImpl(buffer, mimeType);
      }
      return {
        url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/products/new-img.webp",
        publicId: "nutrigram/products/new-img",
      };
    };

    const deleteImage = async (publicId) => {
      eventLog.push(`cloudinary:delete:${publicId}`);
      deletedCalls.push(publicId);
      if (deleteImpl) {
        return deleteImpl(publicId);
      }
      return { publicId, deleted: true, alreadyMissing: false };
    };

    const productController = createProductController({
      uploadProductImageHandler: (productId, fileData) =>
        replaceAdminProductImage(productId, fileData, {
          productModel,
          uploadImage,
          deleteImage,
        }),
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
      eventLog,
      uploadedCalls,
      deletedCalls,
      adminCookie: signCookie("admin-1", "admin"),
      customerCookie: signCookie("customer-1", "customer"),
      blockedAdminCookie: signCookie("blocked-admin", "admin"),
    };
  }

  function makeImageForm(buf = VALID_JPEG_BUF, type = "image/jpeg", name = "p.jpg") {
    const form = new FormData();
    form.append("image", new Blob([buf], { type }), name);
    return form;
  }

  describe("Authorization & CSRF", () => {
    it("rejects guest (401), customer (403), blocked admin (403), and missing CSRF header (403)", async () => {
      const id = new mongoose.Types.ObjectId();
      const { port, customerCookie, blockedAdminCookie, adminCookie, uploadedCalls } =
        setupServer({
          initialProducts: [
            new Product({ _id: id, name: "Atta", price: 100, stock: 10 }),
          ],
        });
      const url = `http://127.0.0.1:${port}/api/admin/products/${id}/image`;

      const guestRes = await fetch(url, {
        method: "POST",
        headers: { "x-requested-with": "nutrigram" },
        body: makeImageForm(),
      });
      assert.equal(guestRes.status, 401);

      const custRes = await fetch(url, {
        method: "POST",
        headers: {
          "x-requested-with": "nutrigram",
          Cookie: customerCookie,
        },
        body: makeImageForm(),
      });
      assert.equal(custRes.status, 403);
      assert.equal((await custRes.json()).error.message, "Admins only");

      const blockedRes = await fetch(url, {
        method: "POST",
        headers: {
          "x-requested-with": "nutrigram",
          Cookie: blockedAdminCookie,
        },
        body: makeImageForm(),
      });
      assert.equal(blockedRes.status, 403);
      assert.equal((await blockedRes.json()).error.code, "ACCOUNT_BLOCKED");

      const noCsrfRes = await fetch(url, {
        method: "POST",
        headers: { Cookie: adminCookie },
        body: makeImageForm(),
      });
      assert.equal(noCsrfRes.status, 403);
      assert.equal((await noCsrfRes.json()).error.code, "CSRF_HEADER_REQUIRED");

      assert.equal(uploadedCalls.length, 0);
    });
  });

  describe("Upload validation", () => {
    it("rejects missing, unsupported MIME, invalid signature, oversized, and multiple files", async () => {
      const id = new mongoose.Types.ObjectId();
      const { port, adminCookie, uploadedCalls } = setupServer({
        initialProducts: [
          new Product({ _id: id, name: "Atta", price: 100, stock: 10 }),
        ],
      });
      const url = `http://127.0.0.1:${port}/api/admin/products/${id}/image`;

      const missingRes = await fetch(url, {
        method: "POST",
        headers: { "x-requested-with": "nutrigram", Cookie: adminCookie },
        body: new FormData(),
      });
      assert.equal(missingRes.status, 400);
      assert.equal((await missingRes.json()).error.code, "IMAGE_REQUIRED");

      const pdfRes = await fetch(url, {
        method: "POST",
        headers: { "x-requested-with": "nutrigram", Cookie: adminCookie },
        body: makeImageForm(Buffer.from("%PDF-1.4"), "application/pdf", "doc.pdf"),
      });
      assert.equal(pdfRes.status, 400);
      assert.equal((await pdfRes.json()).error.code, "UNSUPPORTED_IMAGE_TYPE");

      const spoofRes = await fetch(url, {
        method: "POST",
        headers: { "x-requested-with": "nutrigram", Cookie: adminCookie },
        body: makeImageForm(Buffer.from([0xff, 0xd8, 0xff]), "image/jpeg", "bad.jpg"),
      });
      assert.equal(spoofRes.status, 400);
      assert.equal((await spoofRes.json()).error.code, "INVALID_IMAGE_SIGNATURE");

      const bigBuf = Buffer.concat([
        VALID_JPEG_BUF,
        Buffer.alloc(MAX_IMAGE_SIZE_BYTES + 1 - VALID_JPEG_BUF.length),
      ]);
      const bigRes = await fetch(url, {
        method: "POST",
        headers: { "x-requested-with": "nutrigram", Cookie: adminCookie },
        body: makeImageForm(bigBuf, "image/jpeg", "big.jpg"),
      });
      assert.equal(bigRes.status, 413);
      assert.equal((await bigRes.json()).error.code, "IMAGE_TOO_LARGE");

      const multiForm = new FormData();
      multiForm.append("image", new Blob([VALID_JPEG_BUF], { type: "image/jpeg" }), "1.jpg");
      multiForm.append("image", new Blob([VALID_PNG_BUF], { type: "image/png" }), "2.png");
      const multiRes = await fetch(url, {
        method: "POST",
        headers: { "x-requested-with": "nutrigram", Cookie: adminCookie },
        body: multiForm,
      });
      assert.equal(multiRes.status, 400);
      assert.equal((await multiRes.json()).error.code, "TOO_MANY_FILES");

      assert.equal(uploadedCalls.length, 0);
    });

    it("accepts valid JPEG, PNG, and WebP uploads and preserves unrelated product fields", async () => {
      const id = new mongoose.Types.ObjectId();
      const { port, adminCookie, uploadedCalls } = setupServer({
        initialProducts: [
          new Product({
            _id: id,
            name: "Flax Seeds",
            description: "Whole brown flax seeds",
            category: "Seeds",
            packSize: "500 g",
            price: 200,
            discountPercent: 25,
            stock: 15,
            shown: true,
          }),
        ],
      });
      const url = `http://127.0.0.1:${port}/api/admin/products/${id}/image`;

      for (const [buf, mime, filename] of [
        [VALID_JPEG_BUF, "image/jpeg", "a.jpg"],
        [VALID_PNG_BUF, "image/png", "b.png"],
        [VALID_WEBP_BUF, "image/webp", "c.webp"],
      ]) {
        const res = await fetch(url, {
          method: "POST",
          headers: { "x-requested-with": "nutrigram", Cookie: adminCookie },
          body: makeImageForm(buf, mime, filename),
        });
        const body = await res.json();

        assert.equal(res.status, 200);
        assert.equal(body.success, true);
        assert.equal(body.data.name, "Flax Seeds");
        assert.equal(body.data.category, "Seeds");
        assert.equal(body.data.packSize, "500 g");
        assert.equal(body.data.finalPrice, 150);
        assert.deepEqual(body.data.image, {
          url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/products/new-img.webp",
          publicId: "nutrigram/products/new-img",
        });
        assert.equal("__v" in body.data, false);
        assert.equal("id" in body.data, false);
      }

      assert.equal(uploadedCalls.length, 3);
    });
  });

  describe("Product lookup, failure compensation & cleanup ordering", () => {
    it("returns 404 for invalid or nonexistent product IDs without calling Cloudinary", async () => {
      const missingId = new mongoose.Types.ObjectId();
      const { port, adminCookie, uploadedCalls } = setupServer();

      for (const target of ["invalid-id", missingId]) {
        const res = await fetch(
          `http://127.0.0.1:${port}/api/admin/products/${target}/image`,
          {
            method: "POST",
            headers: { "x-requested-with": "nutrigram", Cookie: adminCookie },
            body: makeImageForm(),
          }
        );
        assert.equal(res.status, 404);
        assert.equal((await res.json()).error.code, "PRODUCT_NOT_FOUND");
      }

      assert.equal(uploadedCalls.length, 0);
    });

    it("leaves DB unchanged when Cloudinary upload fails", async () => {
      const id = new mongoose.Types.ObjectId();
      const { port, adminCookie, productModel, deletedCalls } = setupServer({
        initialProducts: [
          new Product({ _id: id, name: "Oats", price: 100, stock: 5 }),
        ],
        uploadImpl: async () => {
          throw new AppError(502, "IMAGE_UPLOAD_FAILED", "Failed to upload image.");
        },
      });

      const res = await fetch(
        `http://127.0.0.1:${port}/api/admin/products/${id}/image`,
        {
          method: "POST",
          headers: { "x-requested-with": "nutrigram", Cookie: adminCookie },
          body: makeImageForm(),
        }
      );

      assert.equal(res.status, 502);
      assert.equal((await res.json()).error.code, "IMAGE_UPLOAD_FAILED");
      assert.equal(productModel.items[0].image, undefined);
      assert.equal(deletedCalls.length, 0);
    });

    it("compensates on DB update failure by deleting the newly uploaded image while preserving DB error", async () => {
      const id = new mongoose.Types.ObjectId();
      const { port, adminCookie, deletedCalls, eventLog } = setupServer({
        initialProducts: [
          new Product({
            _id: id,
            name: "Oats",
            price: 100,
            stock: 5,
            image: {
              url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/products/old-img.webp",
              publicId: "nutrigram/products/old-img",
            },
          }),
        ],
        throwOnUpdate: true,
        deleteImpl: async () => {
          throw new Error("Cleanup also failed");
        },
      });

      const res = await fetch(
        `http://127.0.0.1:${port}/api/admin/products/${id}/image`,
        {
          method: "POST",
          headers: { "x-requested-with": "nutrigram", Cookie: adminCookie },
          body: makeImageForm(),
        }
      );

      assert.equal(res.status, 503);
      assert.equal((await res.json()).error.code, "DATABASE_UNAVAILABLE");
      assert.deepEqual(deletedCalls, ["nutrigram/products/new-img"]);
      assert.deepEqual(eventLog, [
        `db:findById:${id}`,
        "cloudinary:upload",
        `db:update:${id}`,
        "cloudinary:delete:nutrigram/products/new-img",
      ]);
    });

    it("updates DB before deleting old image and succeeds even if old-image cleanup fails", async () => {
      const id = new mongoose.Types.ObjectId();
      const { port, adminCookie, deletedCalls, eventLog } = setupServer({
        initialProducts: [
          new Product({
            _id: id,
            name: "Oats",
            price: 100,
            stock: 5,
            image: {
              url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/products/old-img.webp",
              publicId: "nutrigram/products/old-img",
            },
          }),
        ],
        deleteImpl: async () => {
          throw new Error("Cloudinary delete failed");
        },
      });

      const res = await fetch(
        `http://127.0.0.1:${port}/api/admin/products/${id}/image`,
        {
          method: "POST",
          headers: { "x-requested-with": "nutrigram", Cookie: adminCookie },
          body: makeImageForm(),
        }
      );
      const body = await res.json();

      assert.equal(res.status, 200);
      assert.equal(body.data.image.publicId, "nutrigram/products/new-img");
      assert.deepEqual(deletedCalls, ["nutrigram/products/old-img"]);
      assert.deepEqual(eventLog, [
        `db:findById:${id}`,
        "cloudinary:upload",
        `db:update:${id}`,
        "cloudinary:delete:nutrigram/products/old-img",
      ]);
    });

    it("never deletes an out-of-scope old publicId", async () => {
      const id = new mongoose.Types.ObjectId();
      const { port, adminCookie, deletedCalls } = setupServer({
        initialProducts: [
          new Product({
            _id: id,
            name: "Oats",
            price: 100,
            stock: 5,
            image: {
              url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/logo/store.webp",
              publicId: "nutrigram/logo/store",
            },
          }),
        ],
      });

      const res = await fetch(
        `http://127.0.0.1:${port}/api/admin/products/${id}/image`,
        {
          method: "POST",
          headers: { "x-requested-with": "nutrigram", Cookie: adminCookie },
          body: makeImageForm(),
        }
      );

      assert.equal(res.status, 200);
      assert.equal(deletedCalls.length, 0);
    });
  });
});
