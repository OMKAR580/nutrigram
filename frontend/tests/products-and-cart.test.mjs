import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, "..");

function loadTsModule(relativePath, extraMocks = {}) {
  const fullPath = path.join(frontendRoot, relativePath);
  const source = fs.readFileSync(fullPath, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
    fileName: fullPath,
  });

  const mod = { exports: {} };
  const customRequire = (specifier) => {
    if (extraMocks[specifier]) {
      return extraMocks[specifier];
    }
    if (specifier === "@/types/product") {
      return loadTsModule("src/types/product.ts");
    }
    if (specifier.startsWith("@/")) {
      return loadTsModule(`src/${specifier.slice(2)}.ts`, extraMocks);
    }
    return require(specifier);
  };

  const fn = new vm.Script(
    `(function(exports, require, module, __filename, __dirname) { ${outputText} \n})`,
    { filename: fullPath }
  );
  const compiled = fn.runInThisContext();
  compiled(mod.exports, customRequire, mod, fullPath, path.dirname(fullPath));
  return mod.exports;
}

const { isValidPublicProduct } = loadTsModule("src/lib/api.ts");
const {
  addProductToCartLines,
  getMaxAllowedQuantity,
  mergeHydratedCart,
  sanitizeStoredCart,
  updateCartLineQuantity,
} = loadTsModule("src/context/CartContext.tsx");
const {
  extractUniqueCategories,
  filterProductsByCategory,
  reconcileSelectedCategory,
} = loadTsModule("src/lib/categories.ts");

function makeValidProduct(overrides = {}) {
  return {
    _id: "65f1a2b3c4d5e6f7a8b9c0d1",
    name: "Stone-Milled Whole Wheat Flour",
    category: "Flours",
    packSize: "1 kg",
    price: 120,
    discountPercent: 10,
    finalPrice: 108,
    stock: 15,
    shown: true,
    ...overrides,
  };
}

test("isValidPublicProduct enforces shown === true strictly", () => {
  assert.equal(isValidPublicProduct(makeValidProduct({ shown: true })), true);
  assert.equal(isValidPublicProduct(makeValidProduct({ shown: false })), false);
  assert.equal(isValidPublicProduct(makeValidProduct({ shown: undefined })), false);
  assert.equal(isValidPublicProduct(makeValidProduct({ shown: null })), false);
});

test("isValidPublicProduct rejects NaN, Infinity, negative, and non-integer stock", () => {
  assert.equal(isValidPublicProduct(makeValidProduct({ price: Number.NaN })), false);
  assert.equal(isValidPublicProduct(makeValidProduct({ price: Infinity })), false);
  assert.equal(isValidPublicProduct(makeValidProduct({ price: -1 })), false);
  assert.equal(isValidPublicProduct(makeValidProduct({ finalPrice: -5 })), false);
  assert.equal(isValidPublicProduct(makeValidProduct({ finalPrice: Infinity })), false);
  assert.equal(isValidPublicProduct(makeValidProduct({ stock: -1 })), false);
  assert.equal(isValidPublicProduct(makeValidProduct({ stock: 2.5 })), false);
  assert.equal(isValidPublicProduct(makeValidProduct({ stock: Number.NaN })), false);
});

test("isValidPublicProduct validates discountPercent in 0-90 range", () => {
  assert.equal(isValidPublicProduct(makeValidProduct({ discountPercent: 0 })), true);
  assert.equal(isValidPublicProduct(makeValidProduct({ discountPercent: 90 })), true);
  assert.equal(isValidPublicProduct(makeValidProduct({ discountPercent: -1 })), false);
  assert.equal(isValidPublicProduct(makeValidProduct({ discountPercent: 91 })), false);
  assert.equal(isValidPublicProduct(makeValidProduct({ discountPercent: Number.NaN })), false);
});

test("isValidPublicProduct validates optional description and image safely", () => {
  assert.equal(
    isValidPublicProduct(
      makeValidProduct({
        description: "Freshly milled",
        image: {
          url: "https://res.cloudinary.com/demo/image/upload/v1/sample.jpg",
          publicId: "nutrigram/products/sample",
        },
      })
    ),
    true
  );
  assert.equal(isValidPublicProduct(makeValidProduct({ description: 123 })), false);
  assert.equal(isValidPublicProduct(makeValidProduct({ image: { url: 123 } })), false);
  assert.equal(isValidPublicProduct(makeValidProduct({ name: "  " })), false);
});

test("addProductToCartLines supports rapid consecutive & duplicate additions up to stock/50 cap", () => {
  const lowStockProduct = makeValidProduct({ stock: 3 });
  let lines = [];

  for (let i = 0; i < 3; i++) {
    const res = addProductToCartLines(lines, lowStockProduct);
    assert.equal(res.added, true);
    lines = res.nextLines;
  }

  assert.equal(lines.length, 1);
  assert.equal(lines[0].quantity, 3);

  const fourth = addProductToCartLines(lines, lowStockProduct);
  assert.equal(fourth.added, false);
  assert.equal(fourth.nextLines[0].quantity, 3);

  const highStockProduct = makeValidProduct({ _id: "65f1a2b3c4d5e6f7a8b9c0d2", stock: 120 });
  let highLines = [];
  for (let i = 0; i < 50; i++) {
    const res = addProductToCartLines(highLines, highStockProduct);
    assert.equal(res.added, true);
    highLines = res.nextLines;
  }
  assert.equal(highLines[0].quantity, 50);

  const over50 = addProductToCartLines(highLines, highStockProduct);
  assert.equal(over50.added, false);
  assert.equal(over50.nextLines[0].quantity, 50);
});

test("addProductToCartLines rejects out-of-stock products", () => {
  const outOfStock = makeValidProduct({ stock: 0 });
  const res = addProductToCartLines([], outOfStock);
  assert.equal(res.added, false);
  assert.equal(res.nextLines.length, 0);
});

test("updateCartLineQuantity removes line when stockSeen is zero or invalid, and clamps valid quantities", () => {
  const initial = [
    {
      productId: "p1",
      name: "Flax Seeds",
      packSize: "250 g",
      price: 90,
      quantity: 2,
      stockSeen: 0,
    },
    {
      productId: "p2",
      name: "Chia Seeds",
      packSize: "250 g",
      price: 150,
      quantity: 1,
      stockSeen: 4,
    },
  ];

  const afterZeroStockUpdate = updateCartLineQuantity(initial, "p1", 3);
  assert.equal(afterZeroStockUpdate.some((l) => l.productId === "p1"), false);

  const clamped = updateCartLineQuantity(afterZeroStockUpdate, "p2", 10);
  assert.equal(clamped[0].quantity, 4);

  const removedOnZeroQty = updateCartLineQuantity(clamped, "p2", 0);
  assert.equal(removedOnZeroQty.length, 0);
});

test("sanitizeStoredCart ignores corrupted payloads and clamps excessive quantities", () => {
  assert.deepEqual(sanitizeStoredCart("not-an-array"), []);
  assert.deepEqual(sanitizeStoredCart(null), []);

  const sanitized = sanitizeStoredCart([
    null,
    { productId: "", name: "Bad", packSize: "1kg", price: 10, quantity: 1, stockSeen: 5 },
    { productId: "p1", name: "Good", packSize: "1kg", price: 100, quantity: 99, stockSeen: 6 },
    { productId: "p1", name: "Duplicate", packSize: "1kg", price: 100, quantity: 1, stockSeen: 6 },
    { productId: "p2", name: "ZeroStock", packSize: "1kg", price: 50, quantity: 1, stockSeen: 0 },
  ]);

  assert.equal(sanitized.length, 1);
  assert.equal(sanitized[0].productId, "p1");
  assert.equal(sanitized[0].quantity, 6);
  assert.equal(getMaxAllowedQuantity(0), 0);
  assert.equal(getMaxAllowedQuantity(80), 50);
});

test("mergeHydratedCart preserves stored & pre-hydration lines and caps merged duplicates", () => {
  const stored = [
    {
      productId: "p1",
      name: "Old Flour Name",
      packSize: "1 kg",
      price: 100,
      quantity: 3,
      stockSeen: 5,
    },
    {
      productId: "p2",
      name: "Stored Seeds",
      packSize: "250 g",
      price: 120,
      quantity: 2,
      stockSeen: 10,
    },
  ];

  const preHydration = [
    {
      productId: "p1",
      name: "Fresh Flour Name",
      packSize: "1 kg",
      price: 108,
      quantity: 4,
      stockSeen: 5,
    },
    {
      productId: "p3",
      name: "Added Before Hydration",
      packSize: "500 g",
      price: 95,
      quantity: 1,
      stockSeen: 60,
    },
  ];

  const merged = mergeHydratedCart(stored, preHydration);
  assert.equal(merged.length, 3);

  const p1 = merged.find((l) => l.productId === "p1");
  assert.equal(p1.quantity, 5);
  assert.equal(p1.name, "Fresh Flour Name");
  assert.equal(p1.price, 108);

  const p2 = merged.find((l) => l.productId === "p2");
  assert.equal(p2.quantity, 2);

  const p3 = merged.find((l) => l.productId === "p3");
  assert.equal(p3.quantity, 1);
});

test("extractUniqueCategories deduplicates case-insensitively, skips invalid values, and picks valid image", () => {
  const products = [
    makeValidProduct({ _id: "1", category: "  Flours  " }),
    makeValidProduct({
      _id: "2",
      category: "flours",
      image: {
        url: "https://res.cloudinary.com/demo/image/upload/v1/flour.jpg",
        publicId: "nutrigram/products/flour",
      },
    }),
    makeValidProduct({ _id: "3", category: "   " }),
    makeValidProduct({ _id: "4", category: "" }),
    makeValidProduct({ _id: "5", category: 42 }),
    makeValidProduct({ _id: "6", category: "Seeds" }),
  ];

  const categories = extractUniqueCategories(products);
  assert.equal(categories.length, 2);
  assert.equal(categories[0].label, "Flours");
  assert.equal(
    categories[0].imageUrl,
    "https://res.cloudinary.com/demo/image/upload/v1/flour.jpg"
  );
  assert.equal(categories[1].label, "Seeds");
  assert.equal(categories[1].imageUrl, undefined);

  assert.deepEqual(extractUniqueCategories([]), []);
});

test("filterProductsByCategory filters products case-insensitively", () => {
  const products = [
    makeValidProduct({ _id: "1", category: "Flours" }),
    makeValidProduct({ _id: "2", category: "Seeds" }),
    makeValidProduct({ _id: "3", category: "flours" }),
  ];

  const flours = filterProductsByCategory(products, "Flours");
  assert.equal(flours.length, 2);
  assert.deepEqual(
    flours.map((p) => p._id),
    ["1", "3"]
  );
  assert.deepEqual(filterProductsByCategory(products, "   "), []);
});

test("reconcileSelectedCategory preserves matching category across casing changes and clears missing/empty", () => {
  const categories = extractUniqueCategories([
    makeValidProduct({ _id: "1", category: "Flours" }),
    makeValidProduct({ _id: "2", category: "Seeds" }),
  ]);

  assert.equal(reconcileSelectedCategory("Flours", categories), "Flours");
  assert.equal(reconcileSelectedCategory("flours", categories), "Flours");
  assert.equal(reconcileSelectedCategory("Millets", categories), null);
  assert.equal(reconcileSelectedCategory("Flours", []), null);
  assert.equal(reconcileSelectedCategory(null, categories), null);
});

