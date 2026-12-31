import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createApp } from "../src/app.js";
import { createHealthController } from "../src/controllers/health.controller.js";

describe("Nutrigram API Health & Routing", () => {
  const servers = [];

  after(() => {
    for (const srv of servers) {
      srv.close();
    }
  });

  function listen(expressApp) {
    const srv = expressApp.listen(0);
    servers.push(srv);
    return srv.address().port;
  }

  function createIsolatedTestApp() {
    const healthRouter = express.Router();
    healthRouter.get(
      "/health",
      createHealthController({
        getDbStatus: () => "disconnected",
        isDbExpected: () => false,
      })
    );
    return createApp({
      databaseMiddleware: (_req, _res, next) => next(),
      healthRouter,
    });
  }

  it("GET /api/health returns 200 operational status when DB is not configured locally", async () => {
    const port = listen(createIsolatedTestApp());
    const response = await fetch(`http://127.0.0.1:${port}/api/health`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.data.status, "ok");
    assert.equal(body.data.service, "nutrigram-api");
    assert.equal(body.data.database, "disconnected");
    assert.ok(typeof body.data.timestamp === "string");
  });

  it("GET /api/health returns 200 with connected status when DB is connected", async () => {
    const testApp = express();
    testApp.get(
      "/api/health",
      createHealthController({
        getDbStatus: () => "connected",
        isDbExpected: () => true,
      })
    );

    const port = listen(testApp);
    const response = await fetch(`http://127.0.0.1:${port}/api/health`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.data.database, "connected");
  });

  it("GET /api/health returns 503 when DB is expected but disconnected", async () => {
    const testApp = express();
    testApp.get(
      "/api/health",
      createHealthController({
        getDbStatus: () => "disconnected",
        isDbExpected: () => true,
      })
    );

    const port = listen(testApp);
    const response = await fetch(`http://127.0.0.1:${port}/api/health`);
    const body = await response.json();

    assert.equal(response.status, 503);
    assert.equal(body.success, false);
    assert.equal(body.error.code, "DATABASE_UNAVAILABLE");
    assert.equal(body.error.details.database, "disconnected");
  });

  it("GET /api/unknown-route returns standardized 404 JSON error", async () => {
    const port = listen(createIsolatedTestApp());
    const response = await fetch(`http://127.0.0.1:${port}/api/unknown-route`);
    const body = await response.json();

    assert.equal(response.status, 404);
    assert.equal(body.success, false);
    assert.equal(body.error.code, "NOT_FOUND");
  });
});
