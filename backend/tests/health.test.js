import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import app from "../src/app.js";

describe("Nutrigram API", () => {
  let server;

  after(() => {
    if (server) {
      server.close();
    }
  });

  it("GET /api/health returns 200 operational status", async () => {
    server = app.listen(0);
    const { port } = server.address();

    const response = await fetch(`http://127.0.0.1:${port}/api/health`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.status, "ok");
    assert.equal(body.service, "nutrigram-api");
    assert.ok(typeof body.timestamp === "string");
  });

  it("GET /api/unknown-route returns 404 JSON error", async () => {
    if (!server) {
      server = app.listen(0);
    }
    const { port } = server.address();

    const response = await fetch(`http://127.0.0.1:${port}/api/unknown-route`);
    const body = await response.json();

    assert.equal(response.status, 404);
    assert.equal(body.error, "Not Found");
  });
});

