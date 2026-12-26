import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import {
  StoreSettings,
  STORE_SETTINGS_SINGLETON_KEY,
} from "../src/models/StoreSettings.js";
import {
  getPublicStoreSettings,
  replaceStoreLogo,
  removeStoreLogo,
} from "../src/services/store.service.js";
import { createStoreController } from "../src/controllers/store.controller.js";
import { createStoreRoutes } from "../src/routes/store.routes.js";
import { createRequireAuth, requireAdmin } from "../src/middleware/auth.middleware.js";
import { signAuthToken, verifyAuthToken } from "../src/services/jwt.service.js";
import { SESSION_COOKIE_NAME } from "../src/utils/sessionCookie.js";
import { AppError } from "../src/utils/appError.js";

const TEST_JWT_SECRET = "test_jwt_secret_for_store_logo_tests_32chars";

function createValidPngBuffer() {
  const buf = Buffer.alloc(33, 0);
  // PNG 8-byte signature
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  // IHDR length = 13
  buf.writeUInt32BE(13, 8);
  // IHDR chunk type
  buf.write("IHDR", 12, "ascii");
  // Width = 100, Height = 100
  buf.writeUInt32BE(100, 16);
  buf.writeUInt32BE(100, 20);
  // bitDepth = 8, colorType = 6 (RGBA), compression = 0, filter = 0, interlace = 0
  buf[24] = 8;
  buf[25] = 6;
  buf[26] = 0;
  buf[27] = 0;
  buf[28] = 0;
  return buf;
}

function createMockUserModel(usersMap) {
  return {
    findById(id) {
      const user = usersMap.get(String(id)) || null;
      return {
        select: async () => user,
      };
    },
  };
}

function createInMemoryStoreSettingsModel(
  initialDoc = null,
  { shouldThrowRead = false, shouldThrowWrite = false } = {}
) {
  let doc = initialDoc ? { ...initialDoc } : null;

  return {
    get doc() {
      return doc;
    },
    async findOne(filter) {
      if (shouldThrowRead) {
        throw new Error("DB read failure");
      }
      if (!doc || doc.singletonKey !== filter.singletonKey) {
        return null;
      }
      return { ...doc, logo: doc.logo ? { ...doc.logo } : undefined };
    },
    async findOneAndUpdate(filter, update, _options) {
      if (shouldThrowWrite) {
        throw new Error("DB write failure");
      }
      if (update.$set) {
        const nextLogo = update.$set.logo
          ? { ...update.$set.logo }
          : doc?.logo;
        const candidate = new StoreSettings({
          singletonKey: update.$set.singletonKey || filter.singletonKey,
          logo: nextLogo,
        });
        await candidate.validate();
        doc = {
          singletonKey: candidate.singletonKey,
          logo: {
            url: candidate.logo.url,
            publicId: candidate.logo.publicId,
          },
        };
        return { ...doc, logo: { ...doc.logo } };
      }
      if (update.$unset && "logo" in update.$unset) {
        if (!doc) return null;
        doc = { singletonKey: doc.singletonKey };
        return { ...doc };
      }
      return doc;
    },
  };
}

describe("StoreSettings Mongoose model", () => {
  it("validates valid logo metadata and strips publicId/singletonKey in toSafeJSON", async () => {
    const settings = new StoreSettings({
      logo: {
        url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/logo/mark.png",
        publicId: "nutrigram/logo/mark",
      },
    });

    await settings.validate();
    assert.equal(settings.singletonKey, STORE_SETTINGS_SINGLETON_KEY);

    const safe = settings.toSafeJSON();
    assert.deepEqual(safe, {
      logo: {
        url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/logo/mark.png",
      },
    });
    assert.equal("publicId" in safe.logo, false);
    assert.equal("singletonKey" in safe, false);

    const json = settings.toJSON();
    assert.equal("publicId" in json.logo, false);
    assert.equal("singletonKey" in json, false);
  });

  it("rejects invalid logo URL and empty publicId", async () => {
    const badUrl = new StoreSettings({
      logo: {
        url: "https://example.com/logo.png",
        publicId: "nutrigram/logo/mark",
      },
    });
    await assert.rejects(() => badUrl.validate(), /ValidationError/);

    const emptyPublicId = new StoreSettings({
      logo: {
        url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/logo/mark.png",
        publicId: "   ",
      },
    });
    await assert.rejects(() => emptyPublicId.validate(), /ValidationError/);
  });

  it("defines a unique singletonKey index to enforce a single settings document", () => {
    const indexes = StoreSettings.schema.indexes();
    const singletonIdx = indexes.find(
      ([fields]) => fields.singletonKey === 1
    );
    assert.ok(singletonIdx);
    assert.equal(singletonIdx[1].unique, true);
  });
});

describe("Store Logo Management APIs", () => {
  const servers = [];

  after(() => {
    for (const srv of servers) {
      srv.close();
    }
  });

  function setupServer({
    initialDoc = null,
    shouldThrowRead = false,
    shouldThrowWrite = false,
    uploadLogo = async () => ({
      url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/logo/new-logo.png",
      publicId: "nutrigram/logo/new-logo",
    }),
    deleteLogo = async () => ({ deleted: true, alreadyMissing: false }),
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
    ]);

    const storeSettingsModel = createInMemoryStoreSettingsModel(initialDoc, {
      shouldThrowRead,
      shouldThrowWrite,
    });

    const storeController = createStoreController({
      getPublicSettings: () =>
        getPublicStoreSettings({ storeSettingsModel }),
      replaceLogo: (buffer, mimeType) =>
        replaceStoreLogo(buffer, mimeType, {
          storeSettingsModel,
          uploadLogo,
          deleteLogo,
        }),
      removeLogo: () =>
        removeStoreLogo({ storeSettingsModel, deleteLogo }),
    });

    const requireAuth = createRequireAuth({
      userModel: createMockUserModel(usersMap),
      verifyToken: (token) => verifyAuthToken(token, { secret: TEST_JWT_SECRET }),
    });

    const app = createApp({
      databaseMiddleware: (_req, _res, next) => next(),
      storeRouter: createStoreRoutes({
        storeController,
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
      storeSettingsModel,
      adminCookie: signCookie("admin-1", "admin"),
      customerCookie: signCookie("customer-1", "customer"),
    };
  }

  describe("GET /api/store", () => {
    it("returns logo: null when no store settings exist", async () => {
      const { port } = setupServer();
      const res = await fetch(`http://127.0.0.1:${port}/api/store`);
      const body = await res.json();

      assert.equal(res.status, 200);
      assert.deepEqual(body.data, { logo: null });
    });

    it("returns public logo URL without exposing publicId", async () => {
      const { port } = setupServer({
        initialDoc: {
          singletonKey: STORE_SETTINGS_SINGLETON_KEY,
          logo: {
            url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/logo/brand.png",
            publicId: "nutrigram/logo/brand",
          },
        },
      });

      const res = await fetch(`http://127.0.0.1:${port}/api/store`);
      const body = await res.json();

      assert.equal(res.status, 200);
      assert.deepEqual(body.data, {
        logo: {
          url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/logo/brand.png",
        },
      });
      assert.equal("publicId" in body.data.logo, false);
    });

    it("returns 503 DATABASE_UNAVAILABLE when database read fails", async () => {
      const { port } = setupServer({ shouldThrowRead: true });
      const res = await fetch(`http://127.0.0.1:${port}/api/store`);
      const body = await res.json();

      assert.equal(res.status, 503);
      assert.equal(body.error.code, "DATABASE_UNAVAILABLE");
    });
  });

  describe("POST /api/admin/store/logo", () => {
    it("rejects unauthenticated (401), non-admin (403), and missing CSRF header (403)", async () => {
      const { port, customerCookie, adminCookie } = setupServer();
      const form = new FormData();
      form.append(
        "image",
        new Blob([createValidPngBuffer()], { type: "image/png" }),
        "logo.png"
      );

      const noCsrf = await fetch(
        `http://127.0.0.1:${port}/api/admin/store/logo`,
        { method: "POST", headers: { Cookie: adminCookie }, body: form }
      );
      assert.equal(noCsrf.status, 403);
      assert.equal((await noCsrf.json()).error.code, "CSRF_HEADER_REQUIRED");

      const guest = await fetch(
        `http://127.0.0.1:${port}/api/admin/store/logo`,
        {
          method: "POST",
          headers: { "x-requested-with": "nutrigram" },
          body: form,
        }
      );
      assert.equal(guest.status, 401);

      const cust = await fetch(
        `http://127.0.0.1:${port}/api/admin/store/logo`,
        {
          method: "POST",
          headers: {
            "x-requested-with": "nutrigram",
            Cookie: customerCookie,
          },
          body: form,
        }
      );
      assert.equal(cust.status, 403);
    });

    it("rejects missing or invalid image uploads", async () => {
      const { port, adminCookie } = setupServer();

      const emptyForm = new FormData();
      const missingRes = await fetch(
        `http://127.0.0.1:${port}/api/admin/store/logo`,
        {
          method: "POST",
          headers: { "x-requested-with": "nutrigram", Cookie: adminCookie },
          body: emptyForm,
        }
      );
      assert.equal(missingRes.status, 400);

      const badForm = new FormData();
      badForm.append(
        "image",
        new Blob([Buffer.from("not-an-image")], { type: "image/png" }),
        "fake.png"
      );
      const invalidRes = await fetch(
        `http://127.0.0.1:${port}/api/admin/store/logo`,
        {
          method: "POST",
          headers: { "x-requested-with": "nutrigram", Cookie: adminCookie },
          body: badForm,
        }
      );
      assert.equal(invalidRes.status, 400);
    });

    it("uploads valid logo, replaces existing logo only after DB persistence, and cleans up old logo", async () => {
      const events = [];
      const { port, adminCookie, storeSettingsModel } = setupServer({
        initialDoc: {
          singletonKey: STORE_SETTINGS_SINGLETON_KEY,
          logo: {
            url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/logo/old.png",
            publicId: "nutrigram/logo/old",
          },
        },
        uploadLogo: async (buf, mime) => {
          events.push(`upload:${mime}:${buf.length}`);
          return {
            url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/logo/new.png",
            publicId: "nutrigram/logo/new",
          };
        },
        deleteLogo: async (publicId) => {
          events.push(`delete:${publicId}`);
          return { deleted: true };
        },
      });

      const origUpdate = storeSettingsModel.findOneAndUpdate.bind(storeSettingsModel);
      storeSettingsModel.findOneAndUpdate = async (...args) => {
        const res = await origUpdate(...args);
        events.push("db_persist");
        return res;
      };

      const png = createValidPngBuffer();
      const form = new FormData();
      form.append("image", new Blob([png], { type: "image/png" }), "logo.png");

      const res = await fetch(
        `http://127.0.0.1:${port}/api/admin/store/logo`,
        {
          method: "POST",
          headers: { "x-requested-with": "nutrigram", Cookie: adminCookie },
          body: form,
        }
      );
      const body = await res.json();

      assert.equal(res.status, 200);
      assert.deepEqual(body.data, {
        logo: {
          url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/logo/new.png",
        },
      });
      assert.equal("publicId" in body.data.logo, false);
      assert.deepEqual(events, [
        `upload:image/png:${png.length}`,
        "db_persist",
        "delete:nutrigram/logo/old",
      ]);
    });

    it("leaves existing logo unchanged when upload fails", async () => {
      const { port, adminCookie, storeSettingsModel } = setupServer({
        initialDoc: {
          singletonKey: STORE_SETTINGS_SINGLETON_KEY,
          logo: {
            url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/logo/old.png",
            publicId: "nutrigram/logo/old",
          },
        },
        uploadLogo: async () => {
          throw new AppError(502, "IMAGE_UPLOAD_FAILED", "Failed to upload image.");
        },
      });

      const form = new FormData();
      form.append(
        "image",
        new Blob([createValidPngBuffer()], { type: "image/png" }),
        "logo.png"
      );

      const res = await fetch(
        `http://127.0.0.1:${port}/api/admin/store/logo`,
        {
          method: "POST",
          headers: { "x-requested-with": "nutrigram", Cookie: adminCookie },
          body: form,
        }
      );
      assert.equal(res.status, 502);
      assert.equal(storeSettingsModel.doc.logo.publicId, "nutrigram/logo/old");
    });

    it("cleans up newly uploaded logo if DB persistence fails, and ignores old logo cleanup failures", async () => {
      const deletedOnDbFail = [];
      const dbFailServer = setupServer({
        initialDoc: {
          singletonKey: STORE_SETTINGS_SINGLETON_KEY,
          logo: {
            url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/logo/old.png",
            publicId: "nutrigram/logo/old",
          },
        },
        shouldThrowWrite: true,
        uploadLogo: async () => ({
          url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/logo/orphan.png",
          publicId: "nutrigram/logo/orphan",
        }),
        deleteLogo: async (publicId) => {
          deletedOnDbFail.push(publicId);
        },
      });

      const form1 = new FormData();
      form1.append(
        "image",
        new Blob([createValidPngBuffer()], { type: "image/png" }),
        "logo.png"
      );

      const dbFailRes = await fetch(
        `http://127.0.0.1:${dbFailServer.port}/api/admin/store/logo`,
        {
          method: "POST",
          headers: {
            "x-requested-with": "nutrigram",
            Cookie: dbFailServer.adminCookie,
          },
          body: form1,
        }
      );
      assert.equal(dbFailRes.status, 503);
      assert.deepEqual(deletedOnDbFail, ["nutrigram/logo/orphan"]);
      assert.equal(
        dbFailServer.storeSettingsModel.doc.logo.publicId,
        "nutrigram/logo/old"
      );

      const cleanupFailServer = setupServer({
        initialDoc: {
          singletonKey: STORE_SETTINGS_SINGLETON_KEY,
          logo: {
            url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/logo/old.png",
            publicId: "nutrigram/logo/old",
          },
        },
        deleteLogo: async () => {
          throw new Error("Cleanup failed");
        },
      });

      const form2 = new FormData();
      form2.append(
        "image",
        new Blob([createValidPngBuffer()], { type: "image/png" }),
        "logo.png"
      );

      const okRes = await fetch(
        `http://127.0.0.1:${cleanupFailServer.port}/api/admin/store/logo`,
        {
          method: "POST",
          headers: {
            "x-requested-with": "nutrigram",
            Cookie: cleanupFailServer.adminCookie,
          },
          body: form2,
        }
      );
      assert.equal(okRes.status, 200);
      assert.equal(
        cleanupFailServer.storeSettingsModel.doc.logo.publicId,
        "nutrigram/logo/new-logo"
      );
    });
  });

  describe("DELETE /api/admin/store/logo", () => {
    it("rejects unauthenticated (401) and non-admin (403) requests", async () => {
      const { port, customerCookie } = setupServer();

      const guest = await fetch(
        `http://127.0.0.1:${port}/api/admin/store/logo`,
        { method: "DELETE", headers: { "x-requested-with": "nutrigram" } }
      );
      assert.equal(guest.status, 401);

      const cust = await fetch(
        `http://127.0.0.1:${port}/api/admin/store/logo`,
        {
          method: "DELETE",
          headers: {
            "x-requested-with": "nutrigram",
            Cookie: customerCookie,
          },
        }
      );
      assert.equal(cust.status, 403);
    });

    it("removes logo from MongoDB before deleting from Cloudinary", async () => {
      const events = [];
      const { port, adminCookie, storeSettingsModel } = setupServer({
        initialDoc: {
          singletonKey: STORE_SETTINGS_SINGLETON_KEY,
          logo: {
            url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/logo/brand.png",
            publicId: "nutrigram/logo/brand",
          },
        },
        deleteLogo: async (publicId) => {
          events.push(`delete:${publicId}`);
          return { deleted: true };
        },
      });

      const origUpdate = storeSettingsModel.findOneAndUpdate.bind(storeSettingsModel);
      storeSettingsModel.findOneAndUpdate = async (...args) => {
        const res = await origUpdate(...args);
        events.push("db_unset");
        return res;
      };

      const res = await fetch(
        `http://127.0.0.1:${port}/api/admin/store/logo`,
        {
          method: "DELETE",
          headers: { "x-requested-with": "nutrigram", Cookie: adminCookie },
        }
      );
      const body = await res.json();

      assert.equal(res.status, 200);
      assert.deepEqual(body.data, { logo: null });
      assert.equal(storeSettingsModel.doc.logo, undefined);
      assert.deepEqual(events, ["db_unset", "delete:nutrigram/logo/brand"]);
    });

    it("handles missing logo safely without calling deleteLogo", async () => {
      let deleteCalls = 0;
      const { port, adminCookie } = setupServer({
        deleteLogo: async () => {
          deleteCalls += 1;
        },
      });

      const res = await fetch(
        `http://127.0.0.1:${port}/api/admin/store/logo`,
        {
          method: "DELETE",
          headers: { "x-requested-with": "nutrigram", Cookie: adminCookie },
        }
      );
      assert.equal(res.status, 200);
      assert.deepEqual((await res.json()).data, { logo: null });
      assert.equal(deleteCalls, 0);
    });

    it("does not delete Cloudinary asset if DB fails, and succeeds if Cloudinary cleanup fails", async () => {
      let deleteCalls = 0;
      const dbFailServer = setupServer({
        initialDoc: {
          singletonKey: STORE_SETTINGS_SINGLETON_KEY,
          logo: {
            url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/logo/brand.png",
            publicId: "nutrigram/logo/brand",
          },
        },
        shouldThrowWrite: true,
        deleteLogo: async () => {
          deleteCalls += 1;
        },
      });

      const dbFailRes = await fetch(
        `http://127.0.0.1:${dbFailServer.port}/api/admin/store/logo`,
        {
          method: "DELETE",
          headers: {
            "x-requested-with": "nutrigram",
            Cookie: dbFailServer.adminCookie,
          },
        }
      );
      assert.equal(dbFailRes.status, 503);
      assert.equal(deleteCalls, 0);

      const cleanupFailServer = setupServer({
        initialDoc: {
          singletonKey: STORE_SETTINGS_SINGLETON_KEY,
          logo: {
            url: "https://res.cloudinary.com/demo/image/upload/v1/nutrigram/logo/brand.png",
            publicId: "nutrigram/logo/brand",
          },
        },
        deleteLogo: async () => {
          throw new Error("Cloudinary delete failed");
        },
      });

      const okRes = await fetch(
        `http://127.0.0.1:${cleanupFailServer.port}/api/admin/store/logo`,
        {
          method: "DELETE",
          headers: {
            "x-requested-with": "nutrigram",
            Cookie: cleanupFailServer.adminCookie,
          },
        }
      );
      assert.equal(okRes.status, 200);
      assert.deepEqual((await okRes.json()).data, { logo: null });
    });
  });
});
