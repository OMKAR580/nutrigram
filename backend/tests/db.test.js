import { describe, it, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { connectDatabase, resetDatabaseCache } from "../src/config/db.js";
import { createDatabaseMiddleware } from "../src/middleware/db.middleware.js";
import { createApp } from "../src/app.js";
import { createHealthController } from "../src/controllers/health.controller.js";
import { sendSuccess } from "../src/utils/apiResponse.js";

describe("Serverless database initialization", () => {
  const servers = [];

  beforeEach(() => {
    resetDatabaseCache();
  });

  after(() => {
    resetDatabaseCache();
    for (const srv of servers) {
      srv.close();
    }
  });

  function listen(expressApp) {
    const srv = expressApp.listen(0);
    servers.push(srv);
    return srv.address().port;
  }

  it("skips connection when MONGODB_URI is absent in local development", async () => {
    let connectorCalls = 0;
    const result = await connectDatabase("", async () => {
      connectorCalls += 1;
      return {};
    });

    assert.equal(result, null);
    assert.equal(connectorCalls, 0);
  });

  it("reuses the same in-flight promise across concurrent connectDatabase calls", async () => {
    let connectorCalls = 0;
    let resolveConnector;
    const fakeConnection = { readyState: 1 };

    const connector = () => {
      connectorCalls += 1;
      return new Promise((resolve) => {
        resolveConnector = () => resolve({ connection: fakeConnection });
      });
    };

    const p1 = connectDatabase("mongodb://localhost:27017/nutrigram", connector);
    const p2 = connectDatabase("mongodb://localhost:27017/nutrigram", connector);
    const p3 = connectDatabase("mongodb://localhost:27017/nutrigram", connector);

    assert.equal(connectorCalls, 1);
    resolveConnector();

    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
    assert.equal(r1, fakeConnection);
    assert.equal(r2, fakeConnection);
    assert.equal(r3, fakeConnection);
  });

  it("handles connection failures gracefully and resets cached promise", async () => {
    let connectorCalls = 0;
    const failingConnector = async () => {
      connectorCalls += 1;
      throw new Error("ECONNREFUSED");
    };

    const first = await connectDatabase(
      "mongodb://localhost:27017/nutrigram",
      failingConnector
    );
    const second = await connectDatabase(
      "mongodb://localhost:27017/nutrigram",
      failingConnector
    );

    assert.equal(first, null);
    assert.equal(second, null);
    assert.equal(connectorCalls, 2);
  });

  it("initializes DB for API requests and reuses connection across concurrent requests", async () => {
    let connected = false;
    let connectCalls = 0;
    let inFlight = null;

    const connectDb = async () => {
      if (!inFlight) {
        connectCalls += 1;
        inFlight = new Promise((resolve) => {
          setTimeout(() => {
            connected = true;
            resolve({ readyState: 1 });
          }, 20);
        });
      }
      return inFlight;
    };

    const router = express.Router();
    router.get(
      "/health",
      createHealthController({
        getDbStatus: () => (connected ? "connected" : "disconnected"),
        isDbExpected: () => true,
      })
    );
    router.get("/ping-db", (_req, res) => sendSuccess(res, { pong: true }));

    const testApp = createApp({
      databaseMiddleware: createDatabaseMiddleware({
        connectDb,
        isDbConnected: () => connected,
        getDbUri: () => "mongodb+srv://cluster.example.com/nutrigram",
      }),
      healthRouter: router,
    });

    const port = listen(testApp);
    const [res1, res2] = await Promise.all([
      fetch(`http://127.0.0.1:${port}/api/health`),
      fetch(`http://127.0.0.1:${port}/api/ping-db`),
    ]);

    const body1 = await res1.json();
    const body2 = await res2.json();

    assert.equal(connectCalls, 1);
    assert.equal(res1.status, 200);
    assert.equal(body1.data.database, "connected");
    assert.equal(res2.status, 200);
    assert.equal(body2.data.pong, true);
  });

  it("returns 503 DATABASE_UNAVAILABLE for DB-dependent routes and health when DB fails", async () => {
    const router = express.Router();
    router.get(
      "/health",
      createHealthController({
        getDbStatus: () => "disconnected",
        isDbExpected: () => true,
      })
    );
    router.get("/ping-db", (_req, res) => sendSuccess(res, { pong: true }));

    const testApp = createApp({
      databaseMiddleware: createDatabaseMiddleware({
        connectDb: async () => null,
        isDbConnected: () => false,
        getDbUri: () => "mongodb+srv://cluster.example.com/nutrigram",
      }),
      healthRouter: router,
    });

    const port = listen(testApp);
    const [dbRes, healthRes] = await Promise.all([
      fetch(`http://127.0.0.1:${port}/api/ping-db`),
      fetch(`http://127.0.0.1:${port}/api/health`),
    ]);

    const dbBody = await dbRes.json();
    const healthBody = await healthRes.json();

    assert.equal(dbRes.status, 503);
    assert.equal(dbBody.success, false);
    assert.equal(dbBody.error.code, "DATABASE_UNAVAILABLE");

    assert.equal(healthRes.status, 503);
    assert.equal(healthBody.success, false);
    assert.equal(healthBody.error.code, "DATABASE_UNAVAILABLE");
    assert.equal(healthBody.error.details.database, "disconnected");
  });

  it("does not attempt connection when MONGODB_URI is absent in local dev", async () => {
    let connectCalls = 0;
    const router = express.Router();
    router.get(
      "/health",
      createHealthController({
        getDbStatus: () => "disconnected",
        isDbExpected: () => false,
      })
    );

    const testApp = createApp({
      databaseMiddleware: createDatabaseMiddleware({
        connectDb: async () => {
          connectCalls += 1;
          return null;
        },
        isDbConnected: () => false,
        getDbUri: () => "",
      }),
      healthRouter: router,
    });

    const port = listen(testApp);
    const res = await fetch(`http://127.0.0.1:${port}/api/health`);
    const body = await res.json();

    assert.equal(connectCalls, 0);
    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.data.database, "disconnected");
  });

  it("reconnects after an unexpected disconnect and reuses cached connection when healthy", async () => {
    let connectorCalls = 0;
    const firstConn = { readyState: 1, id: "conn-1" };
    const secondConn = { readyState: 1, id: "conn-2" };

    const connector = async () => {
      connectorCalls += 1;
      return { connection: connectorCalls === 1 ? firstConn : secondConn };
    };

    // 1. Initial successful connection
    const initial = await connectDatabase(
      "mongodb://localhost:27017/nutrigram",
      connector
    );
    assert.equal(initial, firstConn);
    assert.equal(connectorCalls, 1);

    // Subsequent call while connected reuses cached connection
    const cached = await connectDatabase(
      "mongodb://localhost:27017/nutrigram",
      connector
    );
    assert.equal(cached, firstConn);
    assert.equal(connectorCalls, 1);

    // 2. Simulate unexpected disconnect
    firstConn.readyState = 0;

    // 3. Reconnects with a fresh connection
    const reconnected = await connectDatabase(
      "mongodb://localhost:27017/nutrigram",
      connector
    );
    assert.equal(reconnected, secondConn);
    assert.equal(connectorCalls, 2);
  });

  it("deduplicates concurrent reconnection attempts after an unexpected disconnect", async () => {
    let connectorCalls = 0;
    const firstConn = { readyState: 1, id: "conn-1" };
    const secondConn = { readyState: 1, id: "conn-2" };
    let resolveReconnect;

    const connector = () => {
      connectorCalls += 1;
      if (connectorCalls === 1) {
        return Promise.resolve({ connection: firstConn });
      }
      return new Promise((resolve) => {
        resolveReconnect = () => resolve({ connection: secondConn });
      });
    };

    await connectDatabase("mongodb://localhost:27017/nutrigram", connector);
    firstConn.readyState = 0;

    // Concurrent calls during reconnection share one attempt
    const p1 = connectDatabase("mongodb://localhost:27017/nutrigram", connector);
    const p2 = connectDatabase("mongodb://localhost:27017/nutrigram", connector);
    const p3 = connectDatabase("mongodb://localhost:27017/nutrigram", connector);

    assert.equal(connectorCalls, 2);
    resolveReconnect();

    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
    assert.equal(r1, secondConn);
    assert.equal(r2, secondConn);
    assert.equal(r3, secondConn);
  });

  it("allows retrying after a failed reconnection attempt", async () => {
    let connectorCalls = 0;
    const firstConn = { readyState: 1, id: "conn-1" };
    const recoveredConn = { readyState: 1, id: "conn-3" };

    const connector = async () => {
      connectorCalls += 1;
      if (connectorCalls === 1) {
        return { connection: firstConn };
      }
      if (connectorCalls === 2) {
        throw new Error("Network timeout");
      }
      return { connection: recoveredConn };
    };

    await connectDatabase("mongodb://localhost:27017/nutrigram", connector);
    firstConn.readyState = 0;

    // Failed reconnection returns null
    const failed = await connectDatabase(
      "mongodb://localhost:27017/nutrigram",
      connector
    );
    assert.equal(failed, null);
    assert.equal(connectorCalls, 2);

    // Subsequent retry succeeds
    const recovered = await connectDatabase(
      "mongodb://localhost:27017/nutrigram",
      connector
    );
    assert.equal(recovered, recoveredConn);
    assert.equal(connectorCalls, 3);
  });
});

