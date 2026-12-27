import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { z } from "zod";
import { createApp } from "../src/app.js";
import { validateRequest } from "../src/middleware/validate.middleware.js";
import { errorHandler } from "../src/middleware/error.middleware.js";
import { sendSuccess } from "../src/utils/apiResponse.js";

describe("Request validation & centralized error handling", () => {
  const servers = [];

  after(() => {
    for (const srv of servers) {
      srv.close();
    }
  });

  function createTestApp() {
    const testApp = express();
    testApp.use(express.json({ limit: "1mb" }));

    testApp.post(
      "/items/:id",
      validateRequest({
        params: z.object({ id: z.string().min(2) }),
        query: z.object({ mode: z.enum(["full", "brief"]).optional() }),
        body: z.object({ name: z.string().min(1) }),
      }),
      (req, res) => {
        return sendSuccess(res, {
          params: req.params,
          query: req.query,
          body: req.body,
        });
      }
    );

    testApp.get("/boom", () => {
      throw new Error("Sensitive internal failure details");
    });

    testApp.use(errorHandler);
    return testApp;
  }

  function listen(testApp) {
    const srv = testApp.listen(0);
    servers.push(srv);
    return srv.address().port;
  }

  it("validates body, query, and params and discards unknown fields", async () => {
    const port = listen(createTestApp());
    const response = await fetch(
      `http://127.0.0.1:${port}/items/abc?mode=brief&extraQuery=ignored`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Millet Flour", extraField: "dropped" }),
      }
    );
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.success, true);
    assert.deepEqual(body.data.body, { name: "Millet Flour" });
    assert.deepEqual(body.data.query, { mode: "brief" });
    assert.deepEqual(body.data.params, { id: "abc" });
  });

  it("returns 400 VALIDATION_ERROR for invalid input", async () => {
    const port = listen(createTestApp());
    const response = await fetch(`http://127.0.0.1:${port}/items/a`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "" }),
    });
    const body = await response.json();

    assert.equal(response.status, 400);
    assert.equal(body.success, false);
    assert.equal(body.error.code, "VALIDATION_ERROR");
    assert.ok(Array.isArray(body.error.details));
    assert.ok(body.error.details.length >= 2);
  });

  it("returns 400 INVALID_JSON for malformed JSON payloads", async () => {
    const port = listen(createTestApp());
    const response = await fetch(`http://127.0.0.1:${port}/items/abc`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad-json",
    });
    const body = await response.json();

    assert.equal(response.status, 400);
    assert.equal(body.success, false);
    assert.equal(body.error.code, "INVALID_JSON");
  });

  it("returns safe 500 error without leaking internal message or stack trace", async () => {
    const port = listen(createTestApp());
    const response = await fetch(`http://127.0.0.1:${port}/boom`);
    const body = await response.json();

    assert.equal(response.status, 500);
    assert.equal(body.success, false);
    assert.equal(body.error.code, "INTERNAL_ERROR");
    assert.equal(body.error.message, "Something went wrong");
    assert.equal(JSON.stringify(body).includes("Sensitive internal"), false);
  });

  it("enforces the 20 KB JSON body limit on the Express app with standardized 413 PAYLOAD_TOO_LARGE", async () => {
    const app = createApp({
      databaseMiddleware: (_req, _res, next) => next(),
    });
    const port = listen(app);

    const oversizedPayload = JSON.stringify({
      name: "A".repeat(25 * 1024),
    });

    const response = await fetch(`http://127.0.0.1:${port}/api/auth/logout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "nutrigram",
      },
      body: oversizedPayload,
    });
    const body = await response.json();

    assert.equal(response.status, 413);
    assert.equal(body.success, false);
    assert.equal(body.error.code, "PAYLOAD_TOO_LARGE");
    assert.equal(body.error.message, "Request payload exceeds the 20 KB limit.");
  });
});

