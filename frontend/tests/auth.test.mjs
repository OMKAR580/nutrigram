import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, "..");

const {
  validateName,
  validateIdentifier,
  validateTotpCode,
  isSafeInternalPath,
  resolvePostLoginRedirect,
} = await import("../src/lib/auth.ts");

const {
  loginWithTotp,
  startCustomerSignup,
  verifyCustomerSignup,
  fetchCurrentSession,
  logoutSession,
  verifyAdminAccess,
  ApiClientError,
} = await import("../src/lib/api.ts");

test("validateIdentifier normalizes email and 10-13 digit mobile numbers per Section 9.1", () => {
  const emailRes = validateIdentifier("  User.Name@Example.COM  ");
  assert.equal(emailRes.valid, true);
  assert.equal(emailRes.type, "email");
  assert.equal(emailRes.normalized, "user.name@example.com");

  const mobile10 = validateIdentifier("+91 98765-43210");
  assert.equal(mobile10.valid, true);
  assert.equal(mobile10.type, "mobile");
  assert.equal(mobile10.normalized, "919876543210");

  const mobilePlain10 = validateIdentifier("9876543210");
  assert.equal(mobilePlain10.valid, true);
  assert.equal(mobilePlain10.normalized, "919876543210");

  assert.equal(validateIdentifier("").valid, false);
  assert.equal(validateIdentifier("   ").valid, false);
  assert.equal(validateIdentifier("not-an-email").valid, false);
  assert.equal(validateIdentifier("12345").valid, false);
  assert.equal(validateIdentifier(`${"a".repeat(92)}@test.com`).valid, false);
});

test("validateTotpCode enforces 6-digit authenticator code", () => {
  assert.deepEqual(validateTotpCode(" 123456 "), {
    valid: true,
    code: "123456",
  });
  assert.equal(validateTotpCode("").valid, false);
  assert.equal(validateTotpCode("12345").valid, false);
  assert.equal(validateTotpCode("1234567").valid, false);
  assert.equal(validateTotpCode("12ab56").valid, false);
});

test("resolvePostLoginRedirect enforces role-based routing and rejects unsafe returnTo", () => {
  assert.equal(resolvePostLoginRedirect("customer", null), "/");
  assert.equal(resolvePostLoginRedirect("customer", "/orders"), "/orders");
  assert.equal(resolvePostLoginRedirect("customer", "/checkout?step=1"), "/checkout?step=1");

  // Unsafe redirects rejected
  assert.equal(resolvePostLoginRedirect("customer", "//evil.com"), "/");
  assert.equal(resolvePostLoginRedirect("customer", "https://evil.com"), "/");
  assert.equal(resolvePostLoginRedirect("customer", "/\\evil.com"), "/");
  assert.equal(resolvePostLoginRedirect("customer", "/auth"), "/");
  assert.equal(resolvePostLoginRedirect("customer", "/login"), "/");

  // Customer cannot redirect into /admin
  assert.equal(resolvePostLoginRedirect("customer", "/admin"), "/");
  assert.equal(resolvePostLoginRedirect("customer", "/admin/orders"), "/");

  // Admin always redirects to /admin regardless of customer returnTo
  assert.equal(resolvePostLoginRedirect("admin", null), "/admin");
  assert.equal(resolvePostLoginRedirect("admin", "/orders"), "/admin");
  assert.equal(resolvePostLoginRedirect("admin", "//evil.com"), "/admin");

  assert.equal(isSafeInternalPath("/orders"), true);
  assert.equal(isSafeInternalPath("//evil.com"), false);
});

test("loginWithTotp sends credentials: include, x-requested-with: nutrigram, and no role field", async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = "";
  let capturedInit = null;

  globalThis.fetch = async (url, init) => {
    capturedUrl = String(url);
    capturedInit = init;
    return new Response(
      JSON.stringify({
        success: true,
        data: { name: "Aditi", role: "customer" },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  try {
    const user = await loginWithTotp({
      identifier: "aditi@example.com",
      code: "123456",
    });
    assert.equal(capturedUrl, "/api/auth/login");
    assert.equal(capturedInit.method, "POST");
    assert.equal(capturedInit.credentials, "include");
    assert.equal(capturedInit.headers["x-requested-with"], "nutrigram");
    const parsedBody = JSON.parse(capturedInit.body);
    assert.deepEqual(parsedBody, {
      identifier: "aditi@example.com",
      code: "123456",
    });
    assert.equal("role" in parsedBody, false);
    assert.equal(user.role, "customer");
    assert.equal(user.name, "Aditi");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("loginWithTotp supports admin role determination and safe error mapping", async () => {
  const originalFetch = globalThis.fetch;

  try {
    // Admin login
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: { name: "Owner", role: "admin" },
        }),
        { status: 200 }
      );
    const admin = await loginWithTotp({
      identifier: "owner@nutrigram.in",
      code: "654321",
    });
    assert.equal(admin.role, "admin");

    // 401 invalid credentials
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          success: false,
          error: { code: "INVALID_CREDENTIALS", message: "Invalid details or code" },
        }),
        { status: 401 }
      );
    await assert.rejects(
      () => loginWithTotp({ identifier: "a@b.com", code: "000000" }),
      (err) => err instanceof ApiClientError && err.status === 401 && err.message === "Invalid details or code"
    );

    // 429 account locked
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          success: false,
          error: { code: "ACCOUNT_LOCKED", message: "Too many wrong codes. Try again in 15 minutes." },
        }),
        { status: 429 }
      );
    await assert.rejects(
      () => loginWithTotp({ identifier: "a@b.com", code: "000000" }),
      (err) => err instanceof ApiClientError && err.status === 429 && err.code === "ACCOUNT_LOCKED"
    );

    // Network failure
    globalThis.fetch = async () => {
      throw new TypeError("Failed to fetch");
    };
    await assert.rejects(
      () => loginWithTotp({ identifier: "a@b.com", code: "123456" }),
      (err) => err instanceof ApiClientError && err.status === 0
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fetchCurrentSession, logoutSession, and verifyAdminAccess enforce cookies, CSRF, and role auth", async () => {
  const originalFetch = globalThis.fetch;
  try {
    // Guest session (data: null)
    globalThis.fetch = async (url, init) => {
      assert.equal(String(url), "/api/auth/me");
      assert.equal(init.credentials, "include");
      return new Response(JSON.stringify({ success: true, data: null }), { status: 200 });
    };
    assert.equal(await fetchCurrentSession(), null);

    // Authenticated session restoration
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: { name: "Rohan", email: "rohan@test.com", phone: null, role: "customer" },
        }),
        { status: 200 }
      );
    const restored = await fetchCurrentSession();
    assert.equal(restored?.role, "customer");
    assert.equal(restored?.name, "Rohan");

    // Logout sends credentials + x-requested-with
    let logoutInit = null;
    globalThis.fetch = async (url, init) => {
      assert.equal(String(url), "/api/auth/logout");
      logoutInit = init;
      return new Response(JSON.stringify({ success: true, data: null }), { status: 200 });
    };
    await logoutSession();
    assert.equal(logoutInit.method, "POST");
    assert.equal(logoutInit.credentials, "include");
    assert.equal(logoutInit.headers["x-requested-with"], "nutrigram");

    // Customer denied on admin API (403 -> false)
    globalThis.fetch = async () => new Response(JSON.stringify({ success: false }), { status: 403 });
    assert.equal(await verifyAdminAccess(), false);

    // Admin permitted on admin API (200 -> true)
    globalThis.fetch = async () => new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
    assert.equal(await verifyAdminAccess(), true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("AuthContext does not store secrets in browser storage or clear cart", () => {
  const ctxSrc = fs.readFileSync(
    path.join(frontendRoot, "src/context/AuthContext.tsx"),
    "utf8"
  );
  assert.equal(ctxSrc.includes("localStorage"), false);
  assert.equal(ctxSrc.includes("sessionStorage"), false);
  assert.equal(ctxSrc.includes("clearCart"), false);
});

test("validateName enforces 2-80 trimmed characters per backend registerSchema", () => {
  assert.equal(validateName("").valid, false);
  assert.equal(validateName("A").valid, false);
  assert.equal(validateName("a".repeat(81)).valid, false);
  const ok = validateName("  Aarav Sharma  ");
  assert.equal(ok.valid, true);
  assert.equal(ok.name, "Aarav Sharma");
});

test("startCustomerSignup sends POST /api/auth/register with CSRF header and handles duplicate/rate-limit errors", async () => {
  const originalFetch = globalThis.fetch;
  try {
    let capturedUrl = "";
    let capturedInit = null;
    globalThis.fetch = async (url, init) => {
      capturedUrl = String(url);
      capturedInit = init;
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            qrCodeDataUrl: "data:image/png;base64,iVBORw0KGgo=",
            manualKey: "JBSWY3DPEHPK3PXP",
          },
        }),
        { status: 201 }
      );
    };

    const result = await startCustomerSignup({
      name: "Aarav Sharma",
      identifier: "919876543210",
    });
    assert.equal(capturedUrl, "/api/auth/register");
    assert.equal(capturedInit.method, "POST");
    assert.equal(capturedInit.credentials, "include");
    assert.equal(capturedInit.headers["x-requested-with"], "nutrigram");
    const parsedBody = JSON.parse(capturedInit.body);
    assert.equal(parsedBody.name, "Aarav Sharma");
    assert.equal(parsedBody.identifier, "919876543210");
    assert.equal("role" in parsedBody, false);
    assert.equal(result.manualKey, "JBSWY3DPEHPK3PXP");

    // Duplicate account -> exact spec message
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          success: false,
          error: { code: "ACCOUNT_EXISTS", message: "Account already exists. Please log in." },
        }),
        { status: 409 }
      );
    await assert.rejects(
      () => startCustomerSignup({ name: "Aarav", identifier: "aarav@example.com" }),
      (err) => err instanceof ApiClientError && err.message === "Account already exists. Please log in."
    );

    // Rate limit -> exact spec message
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ success: false }), { status: 429 });
    await assert.rejects(
      () => startCustomerSignup({ name: "Aarav", identifier: "aarav@example.com" }),
      (err) => err instanceof ApiClientError && err.message === "Too many attempts. Try again later."
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("verifyCustomerSignup sends POST /api/auth/register/verify and maps invalid code error", async () => {
  const originalFetch = globalThis.fetch;
  try {
    let capturedUrl = "";
    let capturedInit = null;
    globalThis.fetch = async (url, init) => {
      capturedUrl = String(url);
      capturedInit = init;
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            name: "Aarav Sharma",
            email: "aarav@example.com",
            phone: null,
            role: "customer",
          },
        }),
        { status: 200 }
      );
    };

    const user = await verifyCustomerSignup({
      identifier: "aarav@example.com",
      code: "123456",
    });
    assert.equal(capturedUrl, "/api/auth/register/verify");
    assert.equal(capturedInit.method, "POST");
    assert.equal(capturedInit.credentials, "include");
    assert.equal(capturedInit.headers["x-requested-with"], "nutrigram");
    assert.equal(user.role, "customer");

    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          success: false,
          error: {
            code: "INVALID_SIGNUP_CODE",
            message: "Invalid or expired code. Check your authenticator app.",
          },
        }),
        { status: 400 }
      );
    await assert.rejects(
      () => verifyCustomerSignup({ identifier: "aarav@example.com", code: "000000" }),
      (err) =>
        err instanceof ApiClientError &&
        err.message === "Invalid or expired code. Check your authenticator app."
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("AuthComponent does not persist temporary signup secrets or expose OAuth/role selectors", () => {
  const uiSrc = fs.readFileSync(
    path.join(frontendRoot, "src/components/ui/sign-up.tsx"),
    "utf8"
  );
  assert.equal(uiSrc.includes("localStorage"), false);
  assert.equal(uiSrc.includes("sessionStorage"), false);
  assert.equal(uiSrc.includes("clearTemporarySignupSecrets"), true);
  assert.equal(uiSrc.includes('type="password"'), false);
});

test("AdminPortalPage prevents logout-to-auth navigation race and shows Admins only", () => {
  const adminSrc = fs.readFileSync(
    path.join(frontendRoot, "src/app/admin/page.tsx"),
    "utf8"
  );
  assert.equal(adminSrc.includes("loggingOutRef"), true);
  assert.equal(adminSrc.includes('router.replace("/")'), true);
  assert.equal(adminSrc.includes('router.replace("/auth?returnTo=/admin")'), true);
  assert.equal(adminSrc.includes("Admins only"), true);
});

