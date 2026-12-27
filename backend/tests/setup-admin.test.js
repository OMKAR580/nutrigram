import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { User } from "../src/models/User.js";
import {
  DEFAULT_ADMIN_NAME,
  parseDataUrlToPngBuffer,
  runAdminSetup,
  validateAdminSetupEnv,
} from "../scripts/setup-admin.js";

const TEST_MONGO_URI = "mongodb+srv://user:pass@cluster.mongodb.net/nutrigram";
const TEST_HEX_KEY = "a".repeat(64);
const TEST_SECRET = "JBSWY3DPEHPK3PXP";
const VALID_PNG_BYTES = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("IHDR-mock-qr-payload"),
]);
const SAMPLE_PNG_BASE64 = VALID_PNG_BYTES.toString("base64");
const SAMPLE_QR_DATA_URL = `data:image/png;base64,${SAMPLE_PNG_BASE64}`;

function applyDotPathSet(target, pathKey, value) {
  // Simulate Mongoose stripping undefined values from $set
  if (value === undefined) return;
  const parts = pathKey.split(".");
  let curr = target;
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (!curr[parts[i]] || typeof curr[parts[i]] !== "object") {
      curr[parts[i]] = {};
    }
    curr = curr[parts[i]];
  }
  curr[parts[parts.length - 1]] = structuredClone(value);
}

function applyDotPathUnset(target, pathKey) {
  const parts = pathKey.split(".");
  let curr = target;
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (!curr[parts[i]] || typeof curr[parts[i]] !== "object") {
      return;
    }
    curr = curr[parts[i]];
  }
  delete curr[parts[parts.length - 1]];
}

function createMockUserModel({
  initialUsers = [],
  throwOnFind = false,
  throwOnWrite = null,
  returnNullOnUpdate = false,
} = {}) {
  const users = initialUsers.map((u) => structuredClone(u));

  return {
    users,
    findOne(query) {
      return {
        async select() {
          if (throwOnFind) {
            throw new Error("DB find error");
          }
          const found = users.find((u) =>
            query.email ? u.email === query.email : u.mobile === query.mobile
          );
          return found ? structuredClone(found) : null;
        },
      };
    },
    async findByIdAndUpdate(id, update) {
      if (throwOnWrite) {
        throw throwOnWrite;
      }
      if (returnNullOnUpdate) {
        return null;
      }
      const idx = users.findIndex((u) => String(u._id) === String(id));
      if (idx === -1) return null;
      const doc = structuredClone(users[idx]);
      if (update.$set) {
        for (const [key, val] of Object.entries(update.$set)) {
          applyDotPathSet(doc, key, val);
        }
      }
      if (update.$unset) {
        for (const key of Object.keys(update.$unset)) {
          applyDotPathUnset(doc, key);
        }
      }
      users[idx] = doc;
      return structuredClone(doc);
    },
    async findByIdAndDelete(id) {
      const idx = users.findIndex((u) => String(u._id) === String(id));
      if (idx === -1) return null;
      const [removed] = users.splice(idx, 1);
      return removed;
    },
    async create(doc) {
      if (throwOnWrite) {
        throw throwOnWrite;
      }
      const created = { _id: `user-${users.length + 1}`, ...structuredClone(doc) };
      users.push(created);
      return structuredClone(created);
    },
  };
}

describe("Admin Setup CLI (scripts/setup-admin.js)", () => {
  it("validates required environment variables without leaking values", () => {
    assert.throws(
      () =>
        validateAdminSetupEnv({
          mongodbUri: "",
          adminIdentifier: "owner@nutrigram.in",
          totpEncryptionKey: TEST_HEX_KEY,
        }),
      /MONGODB_URI/
    );

    assert.throws(
      () =>
        validateAdminSetupEnv({
          mongodbUri: TEST_MONGO_URI,
          adminIdentifier: "",
          totpEncryptionKey: TEST_HEX_KEY,
        }),
      /ADMIN_IDENTIFIER/
    );

    const badKey = "z".repeat(64);
    assert.throws(
      () =>
        validateAdminSetupEnv({
          mongodbUri: TEST_MONGO_URI,
          adminIdentifier: "owner@nutrigram.in",
          totpEncryptionKey: badKey,
        }),
      (err) => {
        assert.match(err.message, /TOTP_ENCRYPTION_KEY/);
        assert.equal(err.message.includes(badKey), false);
        return true;
      }
    );
  });

  it("validates PNG data URL, strict Base64, and PNG signature bytes", () => {
    assert.deepEqual(parseDataUrlToPngBuffer(SAMPLE_QR_DATA_URL), VALID_PNG_BYTES);

    assert.throws(() => parseDataUrlToPngBuffer("data:image/jpeg;base64,AAAA"), /valid PNG QR code/);
    assert.throws(() => parseDataUrlToPngBuffer("data:image/png;base64,"), /invalid Base64/);
    assert.throws(() => parseDataUrlToPngBuffer("data:image/png;base64,not!base64"), /invalid Base64/);
    assert.throws(() => parseDataUrlToPngBuffer("data:image/png;base64,AAAA"), /PNG signature/);

    const nonPng = Buffer.from("GIF89a-not-a-png").toString("base64");
    assert.throws(
      () => parseDataUrlToPngBuffer(`data:image/png;base64,${nonPng}`),
      /PNG signature/
    );
  });

  it("creates a new admin with email, stages and promotes QR PNG, and never logs secrets", async () => {
    const userModel = createMockUserModel();
    const files = new Map();
    const chmodCalls = [];
    const logs = [];
    let disconnected = false;

    const result = await runAdminSetup({
      config: {
        mongodbUri: TEST_MONGO_URI,
        adminIdentifier: "  Owner@Nutrigram.IN ",
        totpEncryptionKey: TEST_HEX_KEY,
      },
      userModel,
      connectDb: async () => ({ readyState: 1 }),
      disconnectDb: async () => {
        disconnected = true;
      },
      createEnrollment: async ({ identifier }) => {
        assert.equal(identifier, "owner@nutrigram.in");
        return {
          secret: TEST_SECRET,
          otpauthUrl: `otpauth://totp/Nutrigram:${identifier}?secret=${TEST_SECRET}&issuer=Nutrigram`,
          qrCodeDataUrl: SAMPLE_QR_DATA_URL,
        };
      },
      readFileFn: async () => {
        throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
      },
      writeFileFn: async (filePath, buf, opts) => {
        files.set(filePath, { buf, opts });
      },
      renameFn: async (src, dest) => {
        const entry = files.get(src);
        files.delete(src);
        files.set(dest, entry);
      },
      chmodFn: async (filePath, mode) => {
        chmodCalls.push({ filePath, mode });
      },
      unlinkFn: async (filePath) => {
        files.delete(filePath);
      },
      qrOutputPath: "E:/mock/admin-setup-qr.png",
      logger: { info: (msg) => logs.push(msg) },
    });

    assert.equal(disconnected, true);
    assert.equal(result.action, "created");
    assert.equal(userModel.users.length, 1);
    const admin = userModel.users[0];
    assert.equal(admin.name, DEFAULT_ADMIN_NAME);
    assert.equal(admin.email, "owner@nutrigram.in");
    assert.equal(admin.role, "admin");
    assert.equal(admin.status, "active");
    assert.equal(admin.totp.enabled, true);
    assert.equal(admin.totp.lastUsedStep, null);

    assert.equal(files.size, 1);
    assert.deepEqual(files.get("E:/mock/admin-setup-qr.png").buf, VALID_PNG_BYTES);
    assert.equal(files.get("E:/mock/admin-setup-qr.png").opts.mode, 0o600);
    assert.equal(files.get("E:/mock/admin-setup-qr.png").opts.flag, "wx");
    assert.deepEqual(chmodCalls, [
      { filePath: "E:/mock/admin-setup-qr.png", mode: 0o600 },
    ]);

    const allLogs = logs.join("\n");
    assert.equal(allLogs.includes(TEST_SECRET), false);
    assert.equal(allLogs.includes(TEST_HEX_KEY), false);
    assert.equal(allLogs.includes(SAMPLE_QR_DATA_URL), false);
  });

  it("refreshes an existing account, preserves name, normalizes mobile, and resets lastUsedStep", async () => {
    const userModel = createMockUserModel({
      initialUsers: [
        {
          _id: "existing-1",
          name: "Omkar",
          mobile: "919876543210",
          role: "customer",
          status: "blocked",
          totp: {
            enabled: false,
            secret: { ciphertext: "old-ct", iv: "old-iv", authTag: "old-tag" },
            lastUsedStep: 123456,
          },
          security: { failedAttempts: 4, lockUntil: new Date("2026-12-01T00:00:00Z") },
        },
      ],
    });

    const result = await runAdminSetup({
      config: {
        mongodbUri: TEST_MONGO_URI,
        adminIdentifier: "98765 43210",
        totpEncryptionKey: TEST_HEX_KEY,
      },
      userModel,
      connectDb: async () => ({ readyState: 1 }),
      disconnectDb: async () => {},
      createEnrollment: async () => ({
        secret: TEST_SECRET,
        qrCodeDataUrl: SAMPLE_QR_DATA_URL,
      }),
      writeFileFn: async () => {},
      renameFn: async () => {},
      chmodFn: async () => {},
      unlinkFn: async () => {},
      logger: { info: () => {} },
    });

    assert.equal(result.action, "refreshed");
    assert.equal(result.identifier, "919876543210");
    assert.equal(userModel.users[0].name, "Omkar");
    assert.equal(userModel.users[0].role, "admin");
    assert.equal(userModel.users[0].status, "active");
    assert.equal(userModel.users[0].totp.enabled, true);
    assert.equal(userModel.users[0].totp.lastUsedStep, null);
    assert.equal(userModel.users[0].security.failedAttempts, 0);
    assert.equal(userModel.users[0].security.lockUntil, null);
  });

  it("rolls back newly created admin and cleans up temp file if QR promotion fails", async () => {
    const userModel = createMockUserModel();
    const existingQr = Buffer.from("previous-valid-qr");
    const files = new Map([["E:/mock/admin-setup-qr.png", { buf: existingQr }]]);
    const unlinked = [];

    await assert.rejects(
      () =>
        runAdminSetup({
          config: {
            mongodbUri: TEST_MONGO_URI,
            adminIdentifier: "owner@nutrigram.in",
            totpEncryptionKey: TEST_HEX_KEY,
          },
          userModel,
          connectDb: async () => ({ readyState: 1 }),
          disconnectDb: async () => {},
          createEnrollment: async () => ({
            secret: TEST_SECRET,
            qrCodeDataUrl: SAMPLE_QR_DATA_URL,
          }),
          writeFileFn: async (p, buf) => {
            files.set(p, { buf });
          },
          renameFn: async () => {
            throw new Error("Disk rename failed");
          },
          unlinkFn: async (p) => {
            unlinked.push(p);
            files.delete(p);
          },
          qrOutputPath: "E:/mock/admin-setup-qr.png",
        }),
      /rolled back/
    );

    assert.equal(userModel.users.length, 0);
    assert.equal(unlinked.length, 1);
    assert.deepEqual(files.get("E:/mock/admin-setup-qr.png").buf, existingQr);
  });

  it("restores previous existing admin state and preserves existing QR if QR promotion fails", async () => {
    const originalUser = {
      _id: "existing-1",
      name: "Omkar",
      email: "owner@nutrigram.in",
      role: "customer",
      status: "active",
      totp: {
        enabled: true,
        secret: { ciphertext: "orig-ct", iv: "orig-iv", authTag: "orig-tag" },
        lastUsedStep: 999,
      },
      security: { failedAttempts: 2, lockUntil: null },
    };
    const userModel = createMockUserModel({ initialUsers: [originalUser] });
    const existingQr = Buffer.from("existing-qr-bytes");
    const files = new Map([["E:/mock/admin-setup-qr.png", { buf: existingQr }]]);

    await assert.rejects(
      () =>
        runAdminSetup({
          config: {
            mongodbUri: TEST_MONGO_URI,
            adminIdentifier: "owner@nutrigram.in",
            totpEncryptionKey: TEST_HEX_KEY,
          },
          userModel,
          connectDb: async () => ({ readyState: 1 }),
          disconnectDb: async () => {},
          createEnrollment: async () => ({
            secret: TEST_SECRET,
            qrCodeDataUrl: SAMPLE_QR_DATA_URL,
          }),
          writeFileFn: async (p, buf) => {
            files.set(p, { buf });
          },
          renameFn: async () => {
            throw new Error("Disk rename failed");
          },
          unlinkFn: async (p) => {
            files.delete(p);
          },
          qrOutputPath: "E:/mock/admin-setup-qr.png",
        }),
      /rolled back/
    );

    assert.deepEqual(userModel.users[0], originalUser);
    assert.deepEqual(files.get("E:/mock/admin-setup-qr.png").buf, existingQr);
  });

  it("treats null findByIdAndUpdate result as failure and cleans up staged temp file", async () => {
    const userModel = createMockUserModel({
      initialUsers: [
        {
          _id: "existing-1",
          name: "Omkar",
          email: "owner@nutrigram.in",
          role: "admin",
          status: "active",
          totp: { enabled: true, secret: { ciphertext: "a", iv: "b", authTag: "c" }, lastUsedStep: 1 },
          security: { failedAttempts: 0, lockUntil: null },
        },
      ],
      returnNullOnUpdate: true,
    });
    const unlinked = [];

    await assert.rejects(
      () =>
        runAdminSetup({
          config: {
            mongodbUri: TEST_MONGO_URI,
            adminIdentifier: "owner@nutrigram.in",
            totpEncryptionKey: TEST_HEX_KEY,
          },
          userModel,
          connectDb: async () => ({ readyState: 1 }),
          disconnectDb: async () => {},
          createEnrollment: async () => ({
            secret: TEST_SECRET,
            qrCodeDataUrl: SAMPLE_QR_DATA_URL,
          }),
          writeFileFn: async () => {},
          unlinkFn: async (p) => {
            unlinked.push(p);
          },
          qrOutputPath: "E:/mock/admin-setup-qr.png",
        }),
      /no longer exists/
    );
    assert.equal(unlinked.length, 1);
  });

  it("cleans up staged temp file on DB write error and preserves primary error even if disconnect throws", async () => {
    const dupErr = new Error("E11000 duplicate key");
    dupErr.code = 11000;
    const unlinked = [];

    await assert.rejects(
      () =>
        runAdminSetup({
          config: {
            mongodbUri: TEST_MONGO_URI,
            adminIdentifier: "owner@nutrigram.in",
            totpEncryptionKey: TEST_HEX_KEY,
          },
          userModel: createMockUserModel({ throwOnWrite: dupErr }),
          connectDb: async () => ({ readyState: 1 }),
          disconnectDb: async () => {
            throw new Error("Disconnect error");
          },
          createEnrollment: async () => ({
            secret: TEST_SECRET,
            qrCodeDataUrl: SAMPLE_QR_DATA_URL,
          }),
          writeFileFn: async () => {},
          unlinkFn: async (p) => {
            unlinked.push(p);
          },
        }),
      /already exists/
    );
    assert.equal(unlinked.length, 1);

    let disconnectedOnConnFail = false;
    await assert.rejects(
      () =>
        runAdminSetup({
          config: {
            mongodbUri: TEST_MONGO_URI,
            adminIdentifier: "owner@nutrigram.in",
            totpEncryptionKey: TEST_HEX_KEY,
          },
          connectDb: async () => null,
          disconnectDb: async () => {
            disconnectedOnConnFail = true;
          },
        }),
      /Unable to connect to MongoDB/
    );
    assert.equal(disconnectedOnConnFail, true);
  });

  it("rejects create() returning null or a document without _id before QR promotion", async () => {
    for (const badCreated of [null, { email: "owner@nutrigram.in" }]) {
      const userModel = createMockUserModel();
      userModel.create = async () => badCreated;
      let renameCalled = false;

      await assert.rejects(
        () =>
          runAdminSetup({
            config: {
              mongodbUri: TEST_MONGO_URI,
              adminIdentifier: "owner@nutrigram.in",
              totpEncryptionKey: TEST_HEX_KEY,
            },
            userModel,
            connectDb: async () => ({ readyState: 1 }),
            disconnectDb: async () => {},
            createEnrollment: async () => ({
              secret: TEST_SECRET,
              qrCodeDataUrl: SAMPLE_QR_DATA_URL,
            }),
            writeFileFn: async () => {},
            renameFn: async () => {
              renameCalled = true;
            },
            unlinkFn: async () => {},
          }),
        /did not return a valid account/
      );
      assert.equal(renameCalled, false);
    }
  });

  it("reports rollback failure with original QR promotion cause when new-admin delete throws or returns null", async () => {
    const qrErr = new Error("ENOSPC disk full");

    for (const mode of ["throw", "null"]) {
      const userModel = createMockUserModel();
      userModel.findByIdAndDelete = async () => {
        if (mode === "throw") throw new Error("Rollback delete error");
        return null;
      };

      await assert.rejects(
        () =>
          runAdminSetup({
            config: {
              mongodbUri: TEST_MONGO_URI,
              adminIdentifier: "owner@nutrigram.in",
              totpEncryptionKey: TEST_HEX_KEY,
            },
            userModel,
            connectDb: async () => ({ readyState: 1 }),
            disconnectDb: async () => {},
            createEnrollment: async () => ({
              secret: TEST_SECRET,
              qrCodeDataUrl: SAMPLE_QR_DATA_URL,
            }),
            writeFileFn: async () => {},
            renameFn: async () => {
              throw qrErr;
            },
            unlinkFn: async () => {},
          }),
        (err) => {
          assert.match(err.message, /database rollback also failed/);
          assert.equal(err.cause, qrErr);
          assert.equal(err.message.includes(TEST_SECRET), false);
          assert.equal(err.message.includes(TEST_HEX_KEY), false);
          return true;
        }
      );
    }
  });

  it("reports rollback failure with original QR promotion cause when existing-admin restore throws or returns null", async () => {
    const qrErr = new Error("EACCES permission denied");

    for (const mode of ["throw", "null"]) {
      const userModel = createMockUserModel({
        initialUsers: [
          {
            _id: "existing-1",
            name: "Omkar",
            email: "owner@nutrigram.in",
            role: "customer",
            status: "active",
            totp: {
              enabled: true,
              secret: { ciphertext: "orig-ct", iv: "orig-iv", authTag: "orig-tag" },
              lastUsedStep: 999,
            },
            security: { failedAttempts: 1, lockUntil: null },
          },
        ],
      });

      let updateCall = 0;
      const origUpdate = userModel.findByIdAndUpdate.bind(userModel);
      userModel.findByIdAndUpdate = async (...args) => {
        updateCall += 1;
        if (updateCall === 1) {
          return origUpdate(...args);
        }
        if (mode === "throw") throw new Error("Rollback restore error");
        return null;
      };

      await assert.rejects(
        () =>
          runAdminSetup({
            config: {
              mongodbUri: TEST_MONGO_URI,
              adminIdentifier: "owner@nutrigram.in",
              totpEncryptionKey: TEST_HEX_KEY,
            },
            userModel,
            connectDb: async () => ({ readyState: 1 }),
            disconnectDb: async () => {},
            createEnrollment: async () => ({
              secret: TEST_SECRET,
              qrCodeDataUrl: SAMPLE_QR_DATA_URL,
            }),
            writeFileFn: async () => {},
            renameFn: async () => {
              throw qrErr;
            },
            unlinkFn: async () => {},
          }),
        (err) => {
          assert.match(err.message, /database rollback also failed/);
          assert.equal(err.cause, qrErr);
          assert.equal(err.message.includes(TEST_SECRET), false);
          assert.equal(err.message.includes(TEST_HEX_KEY), false);
          return true;
        }
      );
    }
  });

  it("unsets previously absent TOTP, name, and security fields on existing-admin rollback", async () => {
    const originalUser = {
      _id: "existing-minimal",
      email: "owner@nutrigram.in",
      role: "customer",
      status: "active",
      totp: {},
    };
    const userModel = createMockUserModel({ initialUsers: [originalUser] });

    await assert.rejects(
      () =>
        runAdminSetup({
          config: {
            mongodbUri: TEST_MONGO_URI,
            adminIdentifier: "owner@nutrigram.in",
            totpEncryptionKey: TEST_HEX_KEY,
          },
          userModel,
          connectDb: async () => ({ readyState: 1 }),
          disconnectDb: async () => {},
          createEnrollment: async () => ({
            secret: TEST_SECRET,
            qrCodeDataUrl: SAMPLE_QR_DATA_URL,
          }),
          writeFileFn: async () => {},
          renameFn: async () => {
            throw new Error("Disk rename failed");
          },
          unlinkFn: async () => {},
        }),
      /database changes were rolled back/
    );

    const restored = userModel.users[0];
    assert.equal("name" in restored, false);
    assert.equal(restored.role, "customer");
    assert.equal(restored.status, "active");
    assert.equal("enabled" in restored.totp, false);
    assert.equal("lastUsedStep" in restored.totp, false);
    assert.equal("secret" in restored.totp, false);
    assert.equal("security" in restored, false);
  });

  it("restores explicitly null lastUsedStep and lockUntil as null rather than unsetting them", async () => {
    const originalUser = {
      _id: "existing-nulls",
      name: "Omkar",
      email: "owner@nutrigram.in",
      role: "customer",
      status: "active",
      totp: {
        enabled: true,
        secret: { ciphertext: "orig-ct", iv: "orig-iv", authTag: "orig-tag" },
        lastUsedStep: null,
      },
      security: {
        failedAttempts: 0,
        lockUntil: null,
      },
    };
    const userModel = createMockUserModel({ initialUsers: [originalUser] });

    await assert.rejects(
      () =>
        runAdminSetup({
          config: {
            mongodbUri: TEST_MONGO_URI,
            adminIdentifier: "owner@nutrigram.in",
            totpEncryptionKey: TEST_HEX_KEY,
          },
          userModel,
          connectDb: async () => ({ readyState: 1 }),
          disconnectDb: async () => {},
          createEnrollment: async () => ({
            secret: TEST_SECRET,
            qrCodeDataUrl: SAMPLE_QR_DATA_URL,
          }),
          writeFileFn: async () => {},
          renameFn: async () => {
            throw new Error("Disk rename failed");
          },
          unlinkFn: async () => {},
        }),
      /database changes were rolled back/
    );

    const restored = userModel.users[0];
    assert.equal("lastUsedStep" in restored.totp, true);
    assert.equal(restored.totp.lastUsedStep, null);
    assert.equal("lockUntil" in restored.security, true);
    assert.equal(restored.security.lockUntil, null);
    assert.deepEqual(restored, originalUser);
  });

  it("restores Mongoose-like prototype-getter documents accurately via toObject({ transform: false })", async () => {
    const rawData = {
      _id: "existing-mongoose-like",
      name: "Omkar",
      email: "owner@nutrigram.in",
      role: "customer",
      status: "active",
      totp: {
        enabled: true,
        secret: { ciphertext: "orig-ct", iv: "orig-iv", authTag: "orig-tag" },
        lastUsedStep: 42,
      },
      security: {
        failedAttempts: 2,
        lockUntil: null,
      },
    };

    const userModel = createMockUserModel({ initialUsers: [rawData] });

    // Wrap findOne().select() to return a Mongoose-like doc with prototype getters
    // and a toObject() transform that strips secrets unless { transform: false } is passed.
    userModel.findOne = () => ({
      async select() {
        const totpProto = {
          get enabled() {
            return rawData.totp.enabled;
          },
          get secret() {
            return rawData.totp.secret;
          },
          get lastUsedStep() {
            return rawData.totp.lastUsedStep;
          },
        };
        const totpDoc = Object.create(totpProto);

        const docProto = {
          get _id() {
            return rawData._id;
          },
          get name() {
            return rawData.name;
          },
          get role() {
            return rawData.role;
          },
          get status() {
            return rawData.status;
          },
          get totp() {
            return totpDoc;
          },
          get security() {
            return rawData.security;
          },
          toObject(opts = {}) {
            if (opts.transform === false) {
              return structuredClone(rawData);
            }
            return {
              _id: rawData._id,
              name: rawData.name,
              role: rawData.role,
              status: rawData.status,
              totp: { enabled: rawData.totp.enabled },
              security: rawData.security,
            };
          },
        };

        return Object.create(docProto);
      },
    });

    await assert.rejects(
      () =>
        runAdminSetup({
          config: {
            mongodbUri: TEST_MONGO_URI,
            adminIdentifier: "owner@nutrigram.in",
            totpEncryptionKey: TEST_HEX_KEY,
          },
          userModel,
          connectDb: async () => ({ readyState: 1 }),
          disconnectDb: async () => {},
          createEnrollment: async () => ({
            secret: TEST_SECRET,
            qrCodeDataUrl: SAMPLE_QR_DATA_URL,
          }),
          writeFileFn: async () => {},
          renameFn: async () => {
            throw new Error("Disk rename failed");
          },
          unlinkFn: async () => {},
        }),
      /database changes were rolled back/
    );

    assert.deepEqual(userModel.users[0], rawData);
  });

  it("handles DB query failure, TOTP generation failure, and QR staging write failure before touching DB", async () => {
    await assert.rejects(
      () =>
        runAdminSetup({
          config: {
            mongodbUri: TEST_MONGO_URI,
            adminIdentifier: "owner@nutrigram.in",
            totpEncryptionKey: TEST_HEX_KEY,
          },
          userModel: createMockUserModel({ throwOnFind: true }),
          connectDb: async () => ({ readyState: 1 }),
          disconnectDb: async () => {},
          createEnrollment: async () => ({
            secret: TEST_SECRET,
            qrCodeDataUrl: SAMPLE_QR_DATA_URL,
          }),
          writeFileFn: async () => {},
          unlinkFn: async () => {},
        }),
      /Database query failed/
    );

    await assert.rejects(
      () =>
        runAdminSetup({
          config: {
            mongodbUri: TEST_MONGO_URI,
            adminIdentifier: "owner@nutrigram.in",
            totpEncryptionKey: TEST_HEX_KEY,
          },
          userModel: createMockUserModel(),
          connectDb: async () => ({ readyState: 1 }),
          disconnectDb: async () => {},
          createEnrollment: async () => {
            throw new Error("TOTP generator unavailable");
          },
        }),
      /TOTP generator unavailable/
    );

    const userModel = createMockUserModel();
    let dbWriteCalled = false;
    userModel.create = async () => {
      dbWriteCalled = true;
    };
    await assert.rejects(
      () =>
        runAdminSetup({
          config: {
            mongodbUri: TEST_MONGO_URI,
            adminIdentifier: "owner@nutrigram.in",
            totpEncryptionKey: TEST_HEX_KEY,
          },
          userModel,
          connectDb: async () => ({ readyState: 1 }),
          disconnectDb: async () => {},
          createEnrollment: async () => ({
            secret: TEST_SECRET,
            qrCodeDataUrl: SAMPLE_QR_DATA_URL,
          }),
          writeFileFn: async () => {
            throw new Error("Staging write failed");
          },
          unlinkFn: async () => {},
        }),
      /Staging write failed/
    );
    assert.equal(dbWriteCalled, false);
  });

  it("preserves all selected fields on a real Mongoose User document during rollback", async () => {
    const realDoc = new User({
      name: "Omkar",
      email: "owner@nutrigram.in",
      role: "customer",
      status: "active",
      totp: {
        enabled: true,
        secret: { ciphertext: "real-ct", iv: "real-iv", authTag: "real-tag" },
        lastUsedStep: 77,
      },
      security: {
        failedAttempts: 3,
        lockUntil: null,
      },
    });

    // Confirm default toObject() strips secret/lastUsedStep, while transform: false preserves them
    assert.equal("secret" in realDoc.toObject().totp, false);
    assert.deepEqual(realDoc.toObject({ transform: false }).totp.secret, {
      ciphertext: "real-ct",
      iv: "real-iv",
      authTag: "real-tag",
    });

    const userModel = createMockUserModel({
      initialUsers: [
        {
          ...realDoc.toObject({ transform: false }),
          _id: String(realDoc._id),
        },
      ],
    });
    userModel.findOne = () => ({
      async select() {
        return realDoc;
      },
    });

    await assert.rejects(
      () =>
        runAdminSetup({
          config: {
            mongodbUri: TEST_MONGO_URI,
            adminIdentifier: "owner@nutrigram.in",
            totpEncryptionKey: TEST_HEX_KEY,
          },
          userModel,
          connectDb: async () => ({ readyState: 1 }),
          disconnectDb: async () => {},
          createEnrollment: async () => ({
            secret: TEST_SECRET,
            qrCodeDataUrl: SAMPLE_QR_DATA_URL,
          }),
          writeFileFn: async () => {},
          renameFn: async () => {
            throw new Error("Disk rename failed");
          },
          unlinkFn: async () => {},
        }),
      /database changes were rolled back/
    );

    const restored = userModel.users[0];
    assert.equal(restored.name, "Omkar");
    assert.equal(restored.role, "customer");
    assert.equal(restored.status, "active");
    assert.equal(restored.totp.enabled, true);
    assert.equal(restored.totp.lastUsedStep, 77);
    assert.deepEqual(restored.totp.secret, {
      ciphertext: "real-ct",
      iv: "real-iv",
      authTag: "real-tag",
    });
    assert.equal(restored.security.failedAttempts, 3);
    assert.equal(restored.security.lockUntil, null);
  });

  it("uses unique exclusive temp paths across separate executions and cleans them up", async () => {
    const tempPaths = [];
    const writeOpts = [];
    const unlinked = [];

    for (let i = 0; i < 2; i += 1) {
      await runAdminSetup({
        config: {
          mongodbUri: TEST_MONGO_URI,
          adminIdentifier: "owner@nutrigram.in",
          totpEncryptionKey: TEST_HEX_KEY,
        },
        userModel: createMockUserModel(),
        connectDb: async () => ({ readyState: 1 }),
        disconnectDb: async () => {},
        createEnrollment: async () => ({
          secret: TEST_SECRET,
          qrCodeDataUrl: SAMPLE_QR_DATA_URL,
        }),
        readFileFn: async () => {
          throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
        },
        writeFileFn: async (p, _buf, opts) => {
          tempPaths.push(p);
          writeOpts.push(opts);
        },
        renameFn: async () => {},
        chmodFn: async () => {},
        unlinkFn: async (p) => {
          unlinked.push(p);
        },
        qrOutputPath: "E:/mock/admin-setup-qr.png",
        logger: { info: () => {} },
      });
    }

    assert.equal(tempPaths.length, 2);
    assert.notEqual(tempPaths[0], tempPaths[1]);
    assert.match(tempPaths[0], /\.tmp-[0-9a-f-]{36}$/);
    assert.equal(writeOpts[0].flag, "wx");
    assert.equal(writeOpts[1].flag, "wx");
    assert.equal(unlinked.length, 0);
  });

  it("restores previous QR file byte-for-byte with original permissions and rolls back DB if chmod fails", async () => {
    const originalUser = {
      _id: "existing-1",
      name: "Omkar",
      email: "owner@nutrigram.in",
      role: "customer",
      status: "active",
      totp: {
        enabled: true,
        secret: { ciphertext: "orig-ct", iv: "orig-iv", authTag: "orig-tag" },
        lastUsedStep: 12,
      },
      security: { failedAttempts: 1, lockUntil: null },
    };
    const userModel = createMockUserModel({ initialUsers: [originalUser] });
    const existingQr = Buffer.from("previous-valid-qr");
    const files = new Map([
      ["E:/mock/admin-setup-qr.png", { buf: existingQr, mode: 0o640 }],
    ]);
    const chmodErr = new Error("EPERM chmod failed");

    await assert.rejects(
      () =>
        runAdminSetup({
          config: {
            mongodbUri: TEST_MONGO_URI,
            adminIdentifier: "owner@nutrigram.in",
            totpEncryptionKey: TEST_HEX_KEY,
          },
          userModel,
          connectDb: async () => ({ readyState: 1 }),
          disconnectDb: async () => {},
          createEnrollment: async () => ({
            secret: TEST_SECRET,
            qrCodeDataUrl: SAMPLE_QR_DATA_URL,
          }),
          readFileFn: async (p) => {
            if (!files.has(p)) throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
            return files.get(p).buf;
          },
          statFn: async (p) => {
            if (!files.has(p)) throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
            return { mode: 0o100000 | files.get(p).mode };
          },
          writeFileFn: async (p, buf, opts) => {
            files.set(p, { buf, mode: opts.mode });
          },
          renameFn: async (src, dest) => {
            const entry = files.get(src);
            files.delete(src);
            files.set(dest, entry);
          },
          chmodFn: async () => {
            throw chmodErr;
          },
          unlinkFn: async (p) => {
            files.delete(p);
          },
          qrOutputPath: "E:/mock/admin-setup-qr.png",
        }),
      (err) => {
        assert.match(err.message, /QR file and database changes were rolled back/);
        assert.equal(err.cause, chmodErr);
        return true;
      }
    );

    assert.deepEqual(userModel.users[0], originalUser);
    assert.deepEqual(files.get("E:/mock/admin-setup-qr.png").buf, existingQr);
    assert.equal(files.get("E:/mock/admin-setup-qr.png").mode, 0o640);
  });

  it("still attempts DB rollback and reports QR recovery failure accurately when QR restoration fails", async () => {
    const originalUser = {
      _id: "existing-1",
      name: "Omkar",
      email: "owner@nutrigram.in",
      role: "customer",
      status: "active",
      totp: {
        enabled: true,
        secret: { ciphertext: "orig-ct", iv: "orig-iv", authTag: "orig-tag" },
        lastUsedStep: 12,
      },
      security: { failedAttempts: 1, lockUntil: null },
    };
    const userModel = createMockUserModel({ initialUsers: [originalUser] });
    const existingQr = Buffer.from("previous-valid-qr");
    const chmodErr = new Error("EPERM chmod failed");
    let writeCount = 0;

    await assert.rejects(
      () =>
        runAdminSetup({
          config: {
            mongodbUri: TEST_MONGO_URI,
            adminIdentifier: "owner@nutrigram.in",
            totpEncryptionKey: TEST_HEX_KEY,
          },
          userModel,
          connectDb: async () => ({ readyState: 1 }),
          disconnectDb: async () => {},
          createEnrollment: async () => ({
            secret: TEST_SECRET,
            qrCodeDataUrl: SAMPLE_QR_DATA_URL,
          }),
          readFileFn: async () => existingQr,
          statFn: async () => ({ mode: 0o100600 }),
          writeFileFn: async () => {
            writeCount += 1;
            if (writeCount === 2) {
              throw new Error("Disk write failed during QR restore");
            }
          },
          renameFn: async () => {},
          chmodFn: async () => {
            throw chmodErr;
          },
          unlinkFn: async () => {},
          qrOutputPath: "E:/mock/admin-setup-qr.png",
        }),
      (err) => {
        assert.match(err.message, /QR file recovery failed, database changes were rolled back/);
        assert.equal(err.cause, chmodErr);
        return true;
      }
    );

    assert.deepEqual(userModel.users[0], originalUser);
  });

  it("removes newly promoted QR file when no previous QR existed and reports DB rollback failure accurately", async () => {
    const userModel = createMockUserModel();
    userModel.findByIdAndDelete = async () => null;
    const files = new Map();
    const chmodErr = new Error("EPERM chmod failed");

    await assert.rejects(
      () =>
        runAdminSetup({
          config: {
            mongodbUri: TEST_MONGO_URI,
            adminIdentifier: "owner@nutrigram.in",
            totpEncryptionKey: TEST_HEX_KEY,
          },
          userModel,
          connectDb: async () => ({ readyState: 1 }),
          disconnectDb: async () => {},
          createEnrollment: async () => ({
            secret: TEST_SECRET,
            qrCodeDataUrl: SAMPLE_QR_DATA_URL,
          }),
          readFileFn: async () => {
            throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
          },
          writeFileFn: async (p, buf) => {
            files.set(p, buf);
          },
          renameFn: async (src, dest) => {
            const buf = files.get(src);
            files.delete(src);
            files.set(dest, buf);
          },
          chmodFn: async () => {
            throw chmodErr;
          },
          unlinkFn: async (p) => {
            files.delete(p);
          },
          qrOutputPath: "E:/mock/admin-setup-qr.png",
        }),
      (err) => {
        assert.match(err.message, /QR file was recovered, database rollback failed/);
        assert.equal(err.cause, chmodErr);
        return true;
      }
    );

    assert.equal(files.has("E:/mock/admin-setup-qr.png"), false);
  });

  it("fails safely on temp-file EEXIST collision without touching DB or unlinking colliding file", async () => {
    const userModel = createMockUserModel();
    let dbQueried = false;
    userModel.findOne = () => ({
      async select() {
        dbQueried = true;
        return null;
      },
    });
    let unlinked = false;
    const eexistErr = Object.assign(new Error("EEXIST: file already exists"), {
      code: "EEXIST",
    });

    await assert.rejects(
      () =>
        runAdminSetup({
          config: {
            mongodbUri: TEST_MONGO_URI,
            adminIdentifier: "owner@nutrigram.in",
            totpEncryptionKey: TEST_HEX_KEY,
          },
          userModel,
          connectDb: async () => ({ readyState: 1 }),
          disconnectDb: async () => {},
          createEnrollment: async () => ({
            secret: TEST_SECRET,
            qrCodeDataUrl: SAMPLE_QR_DATA_URL,
          }),
          writeFileFn: async (_p, _buf, opts) => {
            assert.equal(opts.flag, "wx");
            throw eexistErr;
          },
          unlinkFn: async () => {
            unlinked = true;
          },
        }),
      /EEXIST/
    );

    assert.equal(dbQueried, false);
    assert.equal(unlinked, false);
  });

  it("aborts before DB mutation on EACCES or EIO when reading existing QR file", async () => {
    for (const code of ["EACCES", "EIO"]) {
      const userModel = createMockUserModel();
      let dbTouched = false;
      userModel.findOne = () => ({
        async select() {
          dbTouched = true;
          return null;
        },
      });
      const existingQr = Buffer.from("protected-qr");
      const files = new Map([["E:/mock/admin-setup-qr.png", existingQr]]);
      const readErr = Object.assign(new Error(`${code}: read failed`), { code });

      await assert.rejects(
        () =>
          runAdminSetup({
            config: {
              mongodbUri: TEST_MONGO_URI,
              adminIdentifier: "owner@nutrigram.in",
              totpEncryptionKey: TEST_HEX_KEY,
            },
            userModel,
            connectDb: async () => ({ readyState: 1 }),
            disconnectDb: async () => {},
            createEnrollment: async () => ({
              secret: TEST_SECRET,
              qrCodeDataUrl: SAMPLE_QR_DATA_URL,
            }),
            readFileFn: async () => {
              throw readErr;
            },
            writeFileFn: async (p, buf) => {
              files.set(p, buf);
            },
            unlinkFn: async (p) => {
              files.delete(p);
            },
            qrOutputPath: "E:/mock/admin-setup-qr.png",
          }),
        (err) => {
          assert.match(err.message, /Failed to read existing QR code file/);
          assert.equal(err.cause, readErr);
          return true;
        }
      );

      assert.equal(dbTouched, false);
      assert.deepEqual(files.get("E:/mock/admin-setup-qr.png"), existingQr);
      assert.equal(files.size, 1);
    }
  });

  it("aborts before DB mutation if statFn fails unexpectedly after reading existing QR", async () => {
    const userModel = createMockUserModel();
    let dbTouched = false;
    userModel.findOne = () => ({
      async select() {
        dbTouched = true;
        return null;
      },
    });
    const statErr = Object.assign(new Error("EIO: stat failed"), { code: "EIO" });
    const unlinked = [];

    await assert.rejects(
      () =>
        runAdminSetup({
          config: {
            mongodbUri: TEST_MONGO_URI,
            adminIdentifier: "owner@nutrigram.in",
            totpEncryptionKey: TEST_HEX_KEY,
          },
          userModel,
          connectDb: async () => ({ readyState: 1 }),
          disconnectDb: async () => {},
          createEnrollment: async () => ({
            secret: TEST_SECRET,
            qrCodeDataUrl: SAMPLE_QR_DATA_URL,
          }),
          readFileFn: async () => Buffer.from("existing-qr"),
          statFn: async () => {
            throw statErr;
          },
          writeFileFn: async () => {},
          unlinkFn: async (p) => {
            unlinked.push(p);
          },
          qrOutputPath: "E:/mock/admin-setup-qr.png",
        }),
      (err) => {
        assert.match(err.message, /Failed to inspect existing QR code file permissions/);
        assert.equal(err.cause, statErr);
        return true;
      }
    );

    assert.equal(dbTouched, false);
    assert.equal(unlinked.length, 1);
  });
});
