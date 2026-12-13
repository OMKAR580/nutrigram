import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_MS,
  getSessionCookieOptions,
  getClearSessionCookieOptions,
  setSessionCookie,
  clearSessionCookie,
} from "../src/utils/sessionCookie.js";

describe("Session cookie utility", () => {
  it("builds development cookie options with secure=false and 7-day maxAge", () => {
    const opts = getSessionCookieOptions({ nodeEnv: "development" });
    assert.deepEqual(opts, {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_MAX_AGE_MS,
    });
    assert.equal(SESSION_MAX_AGE_MS, 7 * 24 * 60 * 60 * 1000);
  });

  it("builds production cookie options with secure=true", () => {
    const opts = getSessionCookieOptions({ nodeEnv: "production" });
    assert.equal(opts.httpOnly, true);
    assert.equal(opts.secure, true);
    assert.equal(opts.sameSite, "lax");
    assert.equal(opts.path, "/");
    assert.equal(opts.maxAge, SESSION_MAX_AGE_MS);
  });

  it("sets the HTTP-only session cookie without returning the token", () => {
    const calls = [];
    const mockRes = {
      cookie(name, value, options) {
        calls.push({ name, value, options });
      },
    };

    const returnVal = setSessionCookie(mockRes, "jwt-token-placeholder", {
      nodeEnv: "production",
    });

    assert.equal(returnVal, undefined);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].name, SESSION_COOKIE_NAME);
    assert.equal(calls[0].value, "jwt-token-placeholder");
    assert.equal(calls[0].options.httpOnly, true);
    assert.equal(calls[0].options.secure, true);
    assert.equal(calls[0].options.sameSite, "lax");
    assert.equal(calls[0].options.path, "/");
  });

  it("clears the session cookie using matching path, sameSite, httpOnly, and secure options", () => {
    const calls = [];
    const mockRes = {
      clearCookie(name, options) {
        calls.push({ name, options });
      },
    };

    clearSessionCookie(mockRes, { nodeEnv: "production" });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].name, SESSION_COOKIE_NAME);
    assert.deepEqual(
      calls[0].options,
      getClearSessionCookieOptions({ nodeEnv: "production" })
    );
    assert.equal(calls[0].options.secure, true);
    assert.equal(calls[0].options.sameSite, "lax");
    assert.equal(calls[0].options.path, "/");
    assert.equal(calls[0].options.httpOnly, true);
  });
});
