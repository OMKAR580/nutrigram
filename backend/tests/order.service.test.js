import { describe, it } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createOrder, generateOrderNumber } from "../src/services/order.service.js";
import { Product } from "../src/models/Product.js";
import { Order, MAX_ORDER_ITEMS, MAX_ITEM_QUANTITY } from "../src/models/Order.js";

function createInMemoryProductModel(
  initialProducts = [],
  {
    throwOnUpdate = false,
    throwOnFind = false,
    failRestoreForId = null,
    nullRestoreForId = null,
  } = {}
) {
  const items = initialProducts.map((p) =>
    p instanceof Product ? p : new Product(p)
  );

  return {
    items,
    async findOneAndUpdate(filter, update) {
      if (throwOnUpdate) {
        throw new Error("DB update error");
      }
      const idx = items.findIndex((item) => {
        if (String(item._id) !== String(filter._id)) return false;
        if (filter.shown !== undefined && item.shown !== filter.shown) return false;
        if (
          filter.stock?.$gte !== undefined &&
          item.stock < filter.stock.$gte
        ) {
          return false;
        }
        return true;
      });
      if (idx === -1) return null;
      if (update.$inc?.stock !== undefined) {
        items[idx].stock += update.$inc.stock;
      }
      return items[idx];
    },
    async findById(id) {
      if (throwOnFind) {
        throw new Error("DB find error");
      }
      return items.find((item) => String(item._id) === String(id)) || null;
    },
    async findByIdAndUpdate(id, update) {
      if (failRestoreForId && String(id) === String(failRestoreForId)) {
        throw new Error("Rollback DB error");
      }
      if (nullRestoreForId && String(id) === String(nullRestoreForId)) {
        return null;
      }
      const idx = items.findIndex((item) => String(item._id) === String(id));
      if (idx === -1) return null;
      if (update.$inc?.stock !== undefined) {
        items[idx].stock += update.$inc.stock;
      }
      return items[idx];
    },
  };
}

function createInMemoryOrderModel({
  throwOnCreate = null,
  duplicateCollisions = 0,
} = {}) {
  const orders = [];
  let collisionCount = 0;
  let createAttempts = 0;

  return {
    orders,
    get createAttempts() {
      return createAttempts;
    },
    async create(docData) {
      createAttempts += 1;
      if (collisionCount < duplicateCollisions) {
        collisionCount += 1;
        throw Object.assign(new Error("E11000 duplicate key error"), {
          code: 11000,
          keyPattern: { orderNumber: 1 },
        });
      }
      if (throwOnCreate) {
        throw throwOnCreate;
      }
      const doc = new Order(docData);
      await doc.validate();
      orders.push(doc);
      return doc;
    },
  };
}

function validDelivery(overrides = {}) {
  return {
    name: "Aarav Sharma",
    phone: "+91 98765-43210",
    address: "42 MG Road, Indiranagar\nBengaluru 560038",
    note: "Ring bell",
    ...overrides,
  };
}

describe("Order creation service", () => {
  const customerId = String(new mongoose.Types.ObjectId());

  describe("Cart & delivery validation", () => {
    it("rejects empty cart, > 30 lines, invalid product IDs, and invalid quantities without touching stock", async () => {
      const product = new Product({
        name: "Millet Atta",
        price: 180,
        stock: 10,
      });
      const productModel = createInMemoryProductModel([product]);
      const orderModel = createInMemoryOrderModel();

      await assert.rejects(
        () =>
          createOrder(
            { customerId, items: [], deliveryDetails: validDelivery() },
            { productModel, orderModel }
          ),
        (err) => err.statusCode === 400 && err.code === "INVALID_CART"
      );

      const tooMany = Array.from({ length: MAX_ORDER_ITEMS + 1 }, () => ({
        productId: String(new mongoose.Types.ObjectId()),
        quantity: 1,
      }));
      await assert.rejects(
        () =>
          createOrder(
            { customerId, items: tooMany, deliveryDetails: validDelivery() },
            { productModel, orderModel }
          ),
        (err) => err.statusCode === 400 && err.code === "INVALID_CART"
      );

      await assert.rejects(
        () =>
          createOrder(
            {
              customerId,
              items: [{ productId: "bad-id", quantity: 1 }],
              deliveryDetails: validDelivery(),
            },
            { productModel, orderModel }
          ),
        (err) => err.statusCode === 400 && err.code === "INVALID_PRODUCT_ID"
      );

      for (const badQty of [0, -2, 1.5, MAX_ITEM_QUANTITY + 1]) {
        await assert.rejects(
          () =>
            createOrder(
              {
                customerId,
                items: [{ productId: String(product._id), quantity: badQty }],
                deliveryDetails: validDelivery(),
              },
              { productModel, orderModel }
            ),
          (err) => err.statusCode === 400 && err.code === "INVALID_QUANTITY"
        );
      }

      assert.equal(product.stock, 10);
      assert.equal(orderModel.orders.length, 0);
    });

    it("merges duplicate product IDs (case-insensitive ObjectId) and rejects merged quantity above 50", async () => {
      const product = new Product({
        name: "Ragi Flour",
        price: 100,
        stock: 60,
      });
      let reserveCalls = 0;
      const productModel = createInMemoryProductModel([product]);
      const origFindOneAndUpdate = productModel.findOneAndUpdate.bind(productModel);
      productModel.findOneAndUpdate = async (...args) => {
        reserveCalls += 1;
        return origFindOneAndUpdate(...args);
      };
      const orderModel = createInMemoryOrderModel();

      const idLower = String(product._id).toLowerCase();
      const idUpper = String(product._id).toUpperCase();

      const created = await createOrder(
        {
          customerId,
          items: [
            { productId: idLower, quantity: 2 },
            { productId: idUpper, quantity: 3 },
          ],
          deliveryDetails: validDelivery(),
        },
        { productModel, orderModel }
      );

      assert.equal(reserveCalls, 1);
      assert.equal(created.items.length, 1);
      assert.equal(created.items[0].quantity, 5);
      assert.equal(created.total, 500);
      assert.equal(product.stock, 55);

      await assert.rejects(
        () =>
          createOrder(
            {
              customerId,
              items: [
                { productId: idLower, quantity: 30 },
                { productId: idUpper, quantity: 21 },
              ],
              deliveryDetails: validDelivery(),
            },
            { productModel, orderModel }
          ),
        (err) => err.statusCode === 400 && err.code === "INVALID_QUANTITY"
      );
    });

    it("validates all deliveryDetails rules before touching stock", async () => {
      const product = new Product({ name: "Oats", price: 120, stock: 5 });
      const productModel = createInMemoryProductModel([product]);
      const orderModel = createInMemoryOrderModel();

      const badDeliveries = [
        validDelivery({ name: "A" }),
        validDelivery({ name: "x".repeat(81) }),
        validDelivery({ address: "Short" }),
        validDelivery({ address: "x".repeat(301) }),
        validDelivery({ phone: "12345678" }),
        validDelivery({ phone: "9876543210123456" }),
        validDelivery({ phone: "++919876543210" }),
        validDelivery({ phone: "91+9876543210" }),
        validDelivery({ phone: "98765abc10" }),
        validDelivery({ note: "x".repeat(201) }),
      ];

      for (const badDelivery of badDeliveries) {
        await assert.rejects(
          () =>
            createOrder(
              {
                customerId,
                items: [{ productId: String(product._id), quantity: 1 }],
                deliveryDetails: badDelivery,
              },
              { productModel, orderModel }
            ),
          (err) => err.statusCode === 400 && err.code === "INVALID_DELIVERY_DETAILS"
        );
      }
      assert.equal(product.stock, 5);

      // Valid multiline address, 9-digit & 15-digit phone, 200-char note, and empty note
      const withMaxNote = await createOrder(
        {
          customerId,
          items: [{ productId: String(product._id), quantity: 1 }],
          deliveryDetails: {
            name: "Ab",
            phone: "987654321",
            address: "Line 1\nLine 2\nBengaluru",
            note: "x".repeat(200),
          },
        },
        { productModel, orderModel }
      );
      assert.equal(withMaxNote.deliveryDetails.note.length, 200);
      assert.equal(withMaxNote.deliveryDetails.address, "Line 1\nLine 2\nBengaluru");

      const withEmptyNote = await createOrder(
        {
          customerId,
          items: [{ productId: String(product._id), quantity: 1 }],
          deliveryDetails: {
            name: "Aarav",
            phone: "+123 456-789012345",
            address: "12345678",
            note: "   ",
          },
        },
        { productModel, orderModel }
      );
      assert.equal(withEmptyNote.deliveryDetails.note, undefined);
    });
  });

  describe("Product verification, server-side pricing, and snapshots", () => {
    it("ignores client price/name/total/orderNumber, uses DB finalPrice, and snapshots independently", async () => {
      const p1 = new Product({
        name: "Multigrain Atta",
        packSize: "1 kg",
        price: 200,
        discountPercent: 15, // finalPrice = 170
        stock: 5,
      });
      const p2 = new Product({
        name: "Chia Seeds",
        packSize: "500 g",
        price: 300,
        discountPercent: 10, // finalPrice = 270
        stock: 3,
      });
      const productModel = createInMemoryProductModel([p1, p2]);
      const orderModel = createInMemoryOrderModel();

      const otherCustomerId = String(new mongoose.Types.ObjectId());
      const created = await createOrder(
        {
          customerId,
          customer: otherCustomerId,
          status: "delivered",
          items: [
            {
              productId: String(p1._id),
              quantity: 2,
              name: "Hacked Name",
              price: 1,
              discountPercent: 99,
              stock: 999,
            },
            {
              productId: String(p2._id),
              quantity: 3,
              packSize: "10 kg",
              price: 1,
            },
          ],
          deliveryDetails: validDelivery(),
          total: 2,
          orderNumber: "NGHACKED",
        },
        {
          productModel,
          orderModel,
          nowFn: () => 1700000000000,
        }
      );

      assert.equal(created.orderNumber, generateOrderNumber({ now: 1700000000000 }));
      assert.match(created.orderNumber, /^NG[0-9A-Z]+$/);
      assert.equal(String(created.customer), customerId);
      assert.equal(created.status, "pending");
      assert.equal(created.items[0].name, "Multigrain Atta");
      assert.equal(created.items[0].price, 170);
      assert.equal(created.items[1].packSize, "500 g");
      assert.equal(created.items[1].price, 270);
      assert.equal(created.total, 2 * 170 + 3 * 270); // 1150
      assert.equal(p1.stock, 3);
      assert.equal(p2.stock, 0); // exact depletion
      assert.equal("__v" in created, false);

      // Mutate product prices later; historical order snapshot remains unchanged
      p1.price = 999;
      assert.equal(created.items[0].price, 170);
    });

    it("rejects missing or hidden products", async () => {
      const hidden = new Product({
        name: "Hidden Flour",
        price: 100,
        stock: 10,
        shown: false,
      });
      const productModel = createInMemoryProductModel([hidden]);
      const orderModel = createInMemoryOrderModel();

      await assert.rejects(
        () =>
          createOrder(
            {
              customerId,
              items: [{ productId: String(new mongoose.Types.ObjectId()), quantity: 1 }],
              deliveryDetails: validDelivery(),
            },
            { productModel, orderModel }
          ),
        (err) =>
          err.statusCode === 409 &&
          err.code === "PRODUCT_UNAVAILABLE" &&
          err.message === "An item in your cart is no longer available"
      );

      await assert.rejects(
        () =>
          createOrder(
            {
              customerId,
              items: [{ productId: String(hidden._id), quantity: 1 }],
              deliveryDetails: validDelivery(),
            },
            { productModel, orderModel }
          ),
        (err) => err.statusCode === 409 && err.code === "PRODUCT_UNAVAILABLE"
      );
    });
  });

  describe("Atomic stock, concurrency, rollback, and orderNumber collisions", () => {
    it("allows only one concurrent order to claim the last pack", async () => {
      const lastPack = new Product({
        name: "Flax Seeds",
        price: 150,
        stock: 1,
      });
      const productModel = createInMemoryProductModel([lastPack]);
      const orderModel = createInMemoryOrderModel();

      const results = await Promise.allSettled([
        createOrder(
          {
            customerId,
            items: [{ productId: String(lastPack._id), quantity: 1 }],
            deliveryDetails: validDelivery(),
          },
          { productModel, orderModel, nowFn: () => 1700000000001 }
        ),
        createOrder(
          {
            customerId,
            items: [{ productId: String(lastPack._id), quantity: 1 }],
            deliveryDetails: validDelivery(),
          },
          { productModel, orderModel, nowFn: () => 1700000000002 }
        ),
      ]);

      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter((r) => r.status === "rejected");

      assert.equal(fulfilled.length, 1);
      assert.equal(rejected.length, 1);
      assert.equal(rejected[0].reason.code, "PRODUCT_UNAVAILABLE");
      assert.equal(lastPack.stock, 0);
      assert.equal(orderModel.orders.length, 1);
    });

    it("rolls back earlier stock decrements when a later item has insufficient stock", async () => {
      const p1 = new Product({ name: "Atta", price: 150, stock: 5 });
      const p2 = new Product({ name: "Seeds", price: 200, stock: 2 });
      const productModel = createInMemoryProductModel([p1, p2]);
      const orderModel = createInMemoryOrderModel();

      await assert.rejects(
        () =>
          createOrder(
            {
              customerId,
              items: [
                { productId: String(p1._id), quantity: 3 },
                { productId: String(p2._id), quantity: 4 },
              ],
              deliveryDetails: validDelivery(),
            },
            { productModel, orderModel }
          ),
        (err) =>
          err.statusCode === 409 &&
          err.code === "INSUFFICIENT_STOCK" &&
          err.message === "Only 2 of Seeds left"
      );

      assert.equal(p1.stock, 5);
      assert.equal(p2.stock, 2);
      assert.equal(orderModel.orders.length, 0);
    });

    it("retries orderNumber collisions without re-decrementing stock, stops after 5 collisions, and does not retry unrelated 11000 errors", async () => {
      const p1 = new Product({ name: "Atta", price: 150, stock: 10 });
      let reserveCalls = 0;
      const productModel = createInMemoryProductModel([p1]);
      const origReserve = productModel.findOneAndUpdate.bind(productModel);
      productModel.findOneAndUpdate = async (...args) => {
        reserveCalls += 1;
        return origReserve(...args);
      };

      const retryModel = createInMemoryOrderModel({ duplicateCollisions: 2 });
      const created = await createOrder(
        {
          customerId,
          items: [{ productId: String(p1._id), quantity: 2 }],
          deliveryDetails: validDelivery(),
        },
        { productModel, orderModel: retryModel, nowFn: () => 1700000000000 }
      );
      assert.equal(created.orderNumber, generateOrderNumber({ now: 1700000000000, attempt: 2 }));
      assert.equal(reserveCalls, 1);
      assert.equal(retryModel.createAttempts, 3);
      assert.equal(p1.stock, 8);

      // Exhaust all 5 orderNumber collision retries -> 503 ORDER_NUMBER_CONFLICT + stock restored
      const exhaustedModel = createInMemoryOrderModel({ duplicateCollisions: 5 });
      await assert.rejects(
        () =>
          createOrder(
            {
              customerId,
              items: [{ productId: String(p1._id), quantity: 2 }],
              deliveryDetails: validDelivery(),
            },
            { productModel, orderModel: exhaustedModel }
          ),
        (err) => err.statusCode === 503 && err.code === "ORDER_NUMBER_CONFLICT"
      );
      assert.equal(exhaustedModel.createAttempts, 5);
      assert.equal(p1.stock, 8);

      // Non-orderNumber duplicate-key error must NOT retry and must restore stock
      const unrelatedDupErr = Object.assign(new Error("E11000 duplicate externalRef"), {
        code: 11000,
        keyPattern: { externalRef: 1 },
      });
      const unrelatedDupModel = createInMemoryOrderModel({
        throwOnCreate: unrelatedDupErr,
      });
      await assert.rejects(
        () =>
          createOrder(
            {
              customerId,
              items: [{ productId: String(p1._id), quantity: 2 }],
              deliveryDetails: validDelivery(),
            },
            { productModel, orderModel: unrelatedDupModel }
          ),
        (err) => err.statusCode === 503 && err.code === "DATABASE_UNAVAILABLE"
      );
      assert.equal(unrelatedDupModel.createAttempts, 1);
      assert.equal(p1.stock, 8);
    });

    it("surfaces STOCK_ROLLBACK_FAILED on thrown or null rollback and still attempts remaining products", async () => {
      const p1 = new Product({ name: "Atta", price: 150, stock: 5 });
      const p2 = new Product({ name: "Seeds", price: 200, stock: 5 });

      const productModelThrow = createInMemoryProductModel([p1, p2], {
        failRestoreForId: p1._id,
      });
      const failSaveModel = createInMemoryOrderModel({
        throwOnCreate: new Error("DB write error"),
      });

      await assert.rejects(
        () =>
          createOrder(
            {
              customerId,
              items: [
                { productId: String(p1._id), quantity: 2 },
                { productId: String(p2._id), quantity: 2 },
              ],
              deliveryDetails: validDelivery(),
            },
            { productModel: productModelThrow, orderModel: failSaveModel }
          ),
        (err) => err.statusCode === 500 && err.code === "STOCK_ROLLBACK_FAILED"
      );
      // p2 was still restored even though p1's rollback threw
      assert.equal(p2.stock, 5);

      const p3 = new Product({ name: "Millet", price: 100, stock: 5 });
      const p4 = new Product({ name: "Ragi", price: 100, stock: 5 });
      const productModelNull = createInMemoryProductModel([p3, p4], {
        nullRestoreForId: p3._id,
      });

      await assert.rejects(
        () =>
          createOrder(
            {
              customerId,
              items: [
                { productId: String(p3._id), quantity: 2 },
                { productId: String(p4._id), quantity: 2 },
              ],
              deliveryDetails: validDelivery(),
            },
            { productModel: productModelNull, orderModel: failSaveModel }
          ),
        (err) => err.statusCode === 500 && err.code === "STOCK_ROLLBACK_FAILED"
      );
      assert.equal(p4.stock, 5);
    });

    it("restores just-decremented stock if calculateFinalPrice throws after reservation", async () => {
      const p1 = new Product({ name: "Atta", price: 150, stock: 5 });
      const productModel = createInMemoryProductModel([p1]);
      const orderModel = createInMemoryOrderModel();

      await assert.rejects(
        () =>
          createOrder(
            {
              customerId,
              items: [{ productId: String(p1._id), quantity: 2 }],
              deliveryDetails: validDelivery(),
            },
            {
              productModel,
              orderModel,
              calculateFinalPriceFn: () => {
                throw new Error("Pricing failure");
              },
            }
          ),
        /Pricing failure/
      );

      assert.equal(p1.stock, 5);
      assert.equal(orderModel.orders.length, 0);
    });

    it("does not restore stock if serialization throws after order persistence succeeds", async () => {
      const p1 = new Product({ name: "Atta", price: 150, stock: 5 });
      const productModel = createInMemoryProductModel([p1]);
      const persistedOrders = [];
      const orderModel = {
        async create(docData) {
          const doc = new Order(docData);
          await doc.validate();
          persistedOrders.push(doc);
          return {
            toSafeJSON() {
              throw new Error("Serialization failure");
            },
          };
        },
      };

      await assert.rejects(
        () =>
          createOrder(
            {
              customerId,
              items: [{ productId: String(p1._id), quantity: 2 }],
              deliveryDetails: validDelivery(),
            },
            { productModel, orderModel }
          ),
        /Serialization failure/
      );

      assert.equal(persistedOrders.length, 1);
      assert.equal(p1.stock, 3);
    });
  });
});

