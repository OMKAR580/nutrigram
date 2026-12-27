import { describe, it } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import DefaultOrder, {
  Order,
  ORDER_STATUSES,
  MAX_ORDER_ITEMS,
  MAX_ITEM_QUANTITY,
} from "../src/models/Order.js";

function validOrderData(overrides = {}) {
  return {
    orderNumber: "NGM4K2X9A1",
    customer: new mongoose.Types.ObjectId(),
    items: [
      {
        product: new mongoose.Types.ObjectId(),
        name: "Multigrain Atta",
        packSize: "1 kg",
        price: 162,
        quantity: 2,
      },
    ],
    total: 324,
    deliveryDetails: {
      name: "Aarav Sharma",
      phone: "+91 98765-43210",
      address: "42 MG Road, Indiranagar\nBengaluru 560038",
      note: "Call before delivery",
    },
    ...overrides,
  };
}

describe("Order Mongoose model", () => {
  it("exports named and default Order model with expected collection, timestamps, and defaults", async () => {
    assert.equal(Order, DefaultOrder);
    assert.equal(Order.modelName, "Order");
    assert.equal(Order.collection.collectionName, "orders");
    assert.equal(Order.schema.options.timestamps, true);
    assert.equal(Order.schema.path("customer").options.ref, "User");
    assert.equal(
      Order.schema.path("items").schema.path("product").options.ref,
      "Product"
    );

    const order = new Order(validOrderData());
    await order.validate();

    assert.equal(order.orderNumber, "NGM4K2X9A1");
    assert.equal(order.status, "pending");
    assert.equal(order.total, 324);
    assert.equal(order.items.length, 1);
  });

  it("supports every permitted order status", async () => {
    assert.deepEqual(ORDER_STATUSES, [
      "pending",
      "confirmed",
      "delivered",
      "cancelled",
    ]);

    for (const status of ORDER_STATUSES) {
      const order = new Order(validOrderData({ status }));
      await order.validate();
      assert.equal(order.status, status);
    }
  });

  it("rejects missing required fields and invalid ObjectId references", async () => {
    const empty = new Order({});
    await assert.rejects(() => empty.validate(), (err) => {
      assert.equal(err.name, "ValidationError");
      assert.ok(err.errors.orderNumber);
      assert.ok(err.errors.customer);
      assert.ok(err.errors.items);
      assert.ok(err.errors.total);
      assert.ok(err.errors.deliveryDetails);
      return true;
    });

    await assert.rejects(() =>
      new Order(validOrderData({ customer: "not-an-object-id" })).validate()
    );

    await assert.rejects(() =>
      new Order(
        validOrderData({
          items: [
            {
              product: "bad-product-id",
              name: "Atta",
              packSize: "1 kg",
              price: 100,
              quantity: 1,
            },
          ],
        })
      ).validate()
    );
  });

  it("enforces orderNumber format and item count bounds (1 to 30)", async () => {
    await assert.rejects(() =>
      new Order(validOrderData({ orderNumber: "ORD12345" })).validate()
    );
    await assert.rejects(() =>
      new Order(validOrderData({ items: [] })).validate()
    );

    const tooManyItems = Array.from({ length: MAX_ORDER_ITEMS + 1 }, () => ({
      product: new mongoose.Types.ObjectId(),
      name: "Flax Seeds",
      packSize: "500 g",
      price: 120,
      quantity: 1,
    }));
    await assert.rejects(() =>
      new Order(validOrderData({ items: tooManyItems })).validate()
    );
  });

  it("enforces item quantity (1 to 50), integer prices, integer total, and valid status", async () => {
    await assert.rejects(() =>
      new Order(
        validOrderData({
          items: [
            {
              product: new mongoose.Types.ObjectId(),
              name: "Atta",
              packSize: "1 kg",
              price: 100,
              quantity: 0,
            },
          ],
        })
      ).validate()
    );

    await assert.rejects(() =>
      new Order(
        validOrderData({
          items: [
            {
              product: new mongoose.Types.ObjectId(),
              name: "Atta",
              packSize: "1 kg",
              price: 100,
              quantity: MAX_ITEM_QUANTITY + 1,
            },
          ],
        })
      ).validate()
    );

    await assert.rejects(() =>
      new Order(
        validOrderData({
          items: [
            {
              product: new mongoose.Types.ObjectId(),
              name: "Atta",
              packSize: "1 kg",
              price: 99.5,
              quantity: 1,
            },
          ],
        })
      ).validate()
    );

    await assert.rejects(() =>
      new Order(validOrderData({ total: -1 })).validate()
    );
    await assert.rejects(() =>
      new Order(validOrderData({ total: 100.25 })).validate()
    );
    await assert.rejects(() =>
      new Order(validOrderData({ status: "shipped" })).validate()
    );
  });

  it("validates deliveryDetails fields per Section 7.4", async () => {
    // Omitted note is valid
    const noNote = new Order(
      validOrderData({
        deliveryDetails: {
          name: "Ab",
          phone: "987654321",
          address: "12345678",
        },
      })
    );
    await noNote.validate();

    // Invalid name (< 2 or > 80)
    await assert.rejects(() =>
      new Order(
        validOrderData({
          deliveryDetails: {
            ...validOrderData().deliveryDetails,
            name: "A",
          },
        })
      ).validate()
    );

    // Invalid phone (too few digits or invalid chars)
    for (const badPhone of ["12345678", "9876543210123456", "++919876543210", "98765abc10"]) {
      await assert.rejects(() =>
        new Order(
          validOrderData({
            deliveryDetails: {
              ...validOrderData().deliveryDetails,
              phone: badPhone,
            },
          })
        ).validate()
      );
    }

    // Invalid address (< 8 or > 300)
    await assert.rejects(() =>
      new Order(
        validOrderData({
          deliveryDetails: {
            ...validOrderData().deliveryDetails,
            address: "Short",
          },
        })
      ).validate()
    );
    await assert.rejects(() =>
      new Order(
        validOrderData({
          deliveryDetails: {
            ...validOrderData().deliveryDetails,
            address: "x".repeat(301),
          },
        })
      ).validate()
    );

    // Invalid note (> 200)
    await assert.rejects(() =>
      new Order(
        validOrderData({
          deliveryDetails: {
            ...validOrderData().deliveryDetails,
            note: "x".repeat(201),
          },
        })
      ).validate()
    );
  });

  it("preserves historical item snapshots and serializes safely without __v", async () => {
    const order = new Order(validOrderData());
    await order.validate();

    const safe = order.toSafeJSON();
    assert.equal(safe.orderNumber, "NGM4K2X9A1");
    assert.equal(safe.items[0].name, "Multigrain Atta");
    assert.equal(safe.items[0].packSize, "1 kg");
    assert.equal(safe.items[0].price, 162);
    assert.equal(safe.items[0].quantity, 2);
    assert.equal(safe.total, 324);
    assert.equal(safe.status, "pending");
    assert.equal("__v" in safe, false);
    assert.equal("id" in safe, false);
  });

  it("defines unique orderNumber, customer/createdAt, createdAt, and status/createdAt indexes", () => {
    const indexes = Order.schema.indexes();

    const orderNumberIdx = indexes.find(([fields]) => fields.orderNumber === 1);
    assert.ok(orderNumberIdx);
    assert.equal(orderNumberIdx[1].unique, true);

    const customerIdx = indexes.find(
      ([fields]) => fields.customer === 1 && fields.createdAt === -1
    );
    assert.ok(customerIdx);

    const newestIdx = indexes.find(
      ([fields]) => fields.createdAt === -1 && Object.keys(fields).length === 1
    );
    assert.ok(newestIdx);

    const statusIdx = indexes.find(
      ([fields]) => fields.status === 1 && fields.createdAt === -1
    );
    assert.ok(statusIdx);
  });

  it("enforces delivery name upper boundary (80 accepted, 81 rejected)", async () => {
    await new Order(
      validOrderData({
        deliveryDetails: {
          ...validOrderData().deliveryDetails,
          name: "x".repeat(80),
        },
      })
    ).validate();

    await assert.rejects(() =>
      new Order(
        validOrderData({
          deliveryDetails: {
            ...validOrderData().deliveryDetails,
            name: "x".repeat(81),
          },
        })
      ).validate()
    );
  });

  it("enforces item name boundaries (2 and 120 accepted; 1 and 121 rejected)", async () => {
    for (const validName of ["AB", "x".repeat(120)]) {
      await new Order(
        validOrderData({
          items: [{ ...validOrderData().items[0], name: validName }],
        })
      ).validate();
    }

    for (const invalidName of ["A", "x".repeat(121)]) {
      await assert.rejects(() =>
        new Order(
          validOrderData({
            items: [{ ...validOrderData().items[0], name: invalidName }],
          })
        ).validate()
      );
    }
  });

  it("enforces packSize boundaries (1 and 30 accepted; empty and 31 rejected)", async () => {
    for (const validPack of ["g", "x".repeat(30)]) {
      await new Order(
        validOrderData({
          items: [{ ...validOrderData().items[0], packSize: validPack }],
        })
      ).validate();
    }

    for (const invalidPack of ["", "   ", "x".repeat(31)]) {
      await assert.rejects(() =>
        new Order(
          validOrderData({
            items: [{ ...validOrderData().items[0], packSize: invalidPack }],
          })
        ).validate()
      );
    }
  });

  it("enforces item price boundaries (0 and 1,000,000 accepted; -1, 1,000,001, and fractional rejected)", async () => {
    for (const validPrice of [0, 1000000]) {
      await new Order(
        validOrderData({
          items: [{ ...validOrderData().items[0], price: validPrice }],
        })
      ).validate();
    }

    for (const invalidPrice of [-1, 1000001, 49.95]) {
      await assert.rejects(() =>
        new Order(
          validOrderData({
            items: [{ ...validOrderData().items[0], price: invalidPrice }],
          })
        ).validate()
      );
    }
  });

  it("enforces delivery phone upper digit boundary (15 digits accepted; misplaced + rejected)", async () => {
    await new Order(
      validOrderData({
        deliveryDetails: {
          ...validOrderData().deliveryDetails,
          phone: "+123 456-789012345",
        },
      })
    ).validate();

    await assert.rejects(() =>
      new Order(
        validOrderData({
          deliveryDetails: {
            ...validOrderData().deliveryDetails,
            phone: "91+9876543210",
          },
        })
      ).validate()
    );
  });
});

