import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, "..");

const {
  validateDeliveryDetails,
  canSubmitCheckout,
  getOrderStatusBadgeTone,
  resolveOrderWhatsAppHref,
} = await import("../src/lib/orders.ts");

const { createCustomerOrder, fetchMyOrders } = await import("../src/lib/api.ts");
const { resolvePostLoginRedirect } = await import("../src/lib/auth.ts");

test("validateDeliveryDetails enforces spec rules for name, phone, address, and note", () => {
  const valid = validateDeliveryDetails({
    name: "  Asha Verma ",
    phone: "+91 98765-43210",
    address: "123 Grain Market Road, Jaipur",
    note: " Call before delivery ",
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.sanitized, {
    name: "Asha Verma",
    phone: "+91 98765-43210",
    address: "123 Grain Market Road, Jaipur",
    note: "Call before delivery",
  });

  const invalid = validateDeliveryDetails({
    name: "A",
    phone: "12345",
    address: "Short",
    note: "x".repeat(201),
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.name);
  assert.ok(invalid.errors.phone);
  assert.ok(invalid.errors.address);
  assert.ok(invalid.errors.note);
});

test("canSubmitCheckout prevents empty cart, unauthenticated, and duplicate submissions", () => {
  assert.equal(canSubmitCheckout(0, true, false), false);
  assert.equal(canSubmitCheckout(2, false, false), false);
  assert.equal(canSubmitCheckout(2, true, true), false);
  assert.equal(canSubmitCheckout(2, true, false), true);
});

test("createCustomerOrder sends POST /api/orders with credentials and CSRF header", async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = "";
  let capturedInit = null;

  globalThis.fetch = async (url, init) => {
    capturedUrl = String(url);
    capturedInit = init;
    return new Response(
      JSON.stringify({
        success: true,
        data: {
          _id: "65f000000000000000000001",
          orderNumber: "NGM4K2X9A1",
          items: [
            {
              product: "65f000000000000000000002",
              name: "Multigrain Atta",
              packSize: "1 kg",
              price: 185,
              quantity: 2,
            },
          ],
          total: 370,
          deliveryDetails: {
            name: "Asha Verma",
            phone: "9876543210",
            address: "123 Grain Market Road",
          },
          status: "pending",
          createdAt: "2026-12-31T00:00:00.000Z",
          whatsappLink: "https://wa.me/919721132989?text=Order",
        },
      }),
      { status: 201, headers: { "Content-Type": "application/json" } }
    );
  };

  try {
    const order = await createCustomerOrder({
      items: [{ productId: "65f000000000000000000002", quantity: 2 }],
      deliveryDetails: {
        name: "Asha Verma",
        phone: "9876543210",
        address: "123 Grain Market Road",
      },
    });
    assert.equal(capturedUrl, "/api/orders");
    assert.equal(capturedInit.method, "POST");
    assert.equal(capturedInit.credentials, "include");
    assert.equal(capturedInit.headers["x-requested-with"], "nutrigram");
    assert.equal(order.orderNumber, "NGM4K2X9A1");
    assert.equal(order.total, 370);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fetchMyOrders calls GET /api/orders/mine with credentials: include", async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = "";
  let capturedInit = null;

  globalThis.fetch = async (url, init) => {
    capturedUrl = String(url);
    capturedInit = init;
    return new Response(JSON.stringify({ success: true, data: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    const orders = await fetchMyOrders();
    assert.equal(capturedUrl, "/api/orders/mine");
    assert.equal(capturedInit.credentials, "include");
    assert.deepEqual(orders, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("order status badge and WhatsApp link helpers behave as specified", () => {
  assert.equal(getOrderStatusBadgeTone("pending").label, "Pending");
  assert.equal(getOrderStatusBadgeTone("confirmed").label, "Confirmed");
  assert.equal(getOrderStatusBadgeTone("delivered").label, "Delivered");
  assert.equal(getOrderStatusBadgeTone("cancelled").label, "Cancelled");

  assert.equal(
    resolveOrderWhatsAppHref({
      orderNumber: "NG1",
      items: [],
      total: 100,
      deliveryDetails: { name: "A", phone: "9876543210", address: "12345678" },
      whatsappLink: "https://wa.me/919721132989?text=hi",
    }),
    "https://wa.me/919721132989?text=hi"
  );
  assert.equal(
    resolveOrderWhatsAppHref({
      orderNumber: "NG1",
      items: [],
      total: 100,
      deliveryDetails: { name: "A", phone: "9876543210", address: "12345678" },
      whatsappLink: "https://evil.example.com",
    }),
    null
  );
});

test("resolvePostLoginRedirect preserves safe /checkout and /orders returnTo for customers", () => {
  assert.equal(resolvePostLoginRedirect("customer", "/checkout"), "/checkout");
  assert.equal(resolvePostLoginRedirect("customer", "/orders"), "/orders");
  assert.equal(resolvePostLoginRedirect("customer", "//evil.com"), "/");
  assert.equal(resolvePostLoginRedirect("customer", "/admin"), "/");
});

test("checkout, orders, navbar, cart, footer, and security headers match specification", () => {
  const checkoutSrc = fs.readFileSync(
    path.join(frontendRoot, "src/app/checkout/page.tsx"),
    "utf8"
  );
  assert.ok(checkoutSrc.includes("/auth?returnTo=/checkout"));
  assert.ok(checkoutSrc.includes("createCustomerOrder"));
  assert.ok(checkoutSrc.includes("clearCart()"));

  const ordersSrc = fs.readFileSync(
    path.join(frontendRoot, "src/app/orders/page.tsx"),
    "utf8"
  );
  assert.ok(ordersSrc.includes("/auth?returnTo=/orders"));
  assert.ok(ordersSrc.includes("fetchMyOrders"));
  assert.ok(ordersSrc.includes("Send on WhatsApp again"));
  assert.ok(ordersSrc.includes("No orders yet."));

  const navbarSrc = fs.readFileSync(
    path.join(frontendRoot, "src/components/hero/Navbar.tsx"),
    "utf8"
  );
  assert.ok(navbarSrc.includes('href="/orders"'));
  assert.ok(navbarSrc.includes("My orders"));

  const cartSrc = fs.readFileSync(
    path.join(frontendRoot, "src/components/cart/CartDrawer.tsx"),
    "utf8"
  );
  assert.ok(cartSrc.includes('href="/checkout"'));
  assert.equal(cartSrc.includes("wa.me"), false);

  const nextConfigSrc = fs.readFileSync(
    path.join(frontendRoot, "next.config.mjs"),
    "utf8"
  );
  assert.ok(nextConfigSrc.includes("X-Frame-Options"));
  assert.ok(nextConfigSrc.includes("X-Content-Type-Options"));
  assert.ok(nextConfigSrc.includes("Referrer-Policy"));
  assert.ok(nextConfigSrc.includes("Permissions-Policy"));
});

