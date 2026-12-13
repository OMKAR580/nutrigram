import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createApp } from "../src/app.js";
import { sendSuccess } from "../src/utils/apiResponse.js";

describe("Central /api CSRF header enforcement", () => {
  const servers = [];

  after(() => {
    for (const srv of servers) {
      srv.close();
    }
  });

  function setupApp() {
    let dbMiddlewareCalls = 0;
    const customRouter = express.Router();
    customRouter.get("/health", (_req, res) =>
      sendSuccess(res, { status: "ok" })
    );
    customRouter.post("/orders", (_req, res) =>
      sendSuccess(res, { created: true }, 201)
    );

    const app = createApp({
      databaseMiddleware: (_req, _res, next) => {
        dbMiddlewareCalls += 1;
        next();
      },
      healthRouter: customRouter,
      authRouter: express.Router(),
    });

    const srv = app.listen(0);
    servers.push(srv);
    return { port: srv.address().port, getDbCalls: () => dbMiddlewareCalls };
  }

  it("rejects POST requests to any /api write route without x-requested-with before DB middleware", async () => {
    const { port, getDbCalls } = setupApp();

    const res = await fetch(`http://127.0.0.1:${port}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const body = await res.json();

    assert.equal(res.status, 403);
    assert.equal(body.success, false);
    assert.equal(body.error.code, "CSRF_HEADER_REQUIRED");
    assert.equal(getDbCalls(), 0);
  });

  it("rejects POST requests with an incorrect x-requested-with header", async () => {
    const { port, getDbCalls } = setupApp();

    const res = await fetch(`http://127.0.0.1:${port}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "wrong-origin",
      },
      body: JSON.stringify({}),
    });
    const body = await res.json();

    assert.equal(res.status, 403);
    assert.equal(body.error.code, "CSRF_HEADER_REQUIRED");
    assert.equal(getDbCalls(), 0);
  });

  it("allows POST requests with x-requested-with: nutrigram", async () => {
    const { port, getDbCalls } = setupApp();

    const res = await fetch(`http://127.0.0.1:${port}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "nutrigram",
      },
      body: JSON.stringify({}),
    });
    const body = await res.json();

    assert.equal(res.status, 201);
    assert.equal(body.success, true);
    assert.equal(body.data.created, true);
    assert.equal(getDbCalls(), 1);
  });

  it("allows GET /api/health without x-requested-with header", async () => {
    const { port } = setupApp();

    const res = await fetch(`http://127.0.0.1:${port}/api/health`);
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.data.status, "ok");
  });
});
