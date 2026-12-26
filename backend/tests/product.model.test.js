import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Product, calculateFinalPrice } from "../src/models/Product.js";

function validProductData(overrides = {}) {
  return {
    name: "Multigrain Atta",
    description: "Stone-ground multigrain flour blend.",
    price: 180,
    stock: 25,
    ...overrides,
  };
}

describe("Product Mongoose model", () => {
  it("validates a product and applies category, packSize, discountPercent, and shown defaults", async () => {
    const product = new Product(validProductData());
    await product.validate();

    assert.equal(product.name, "Multigrain Atta");
    assert.equal(product.description, "Stone-ground multigrain flour blend.");
    assert.equal(product.category, "General");
    assert.equal(product.packSize, "1 kg");
    assert.equal(product.price, 180);
    assert.equal(product.discountPercent, 0);
    assert.equal(product.stock, 25);
    assert.equal(product.shown, true);
    assert.equal(product.image, undefined);
  });

  it("rejects missing required fields (name, price, stock) and allows omitted description", async () => {
    const empty = new Product({});
    await assert.rejects(() => empty.validate(), (err) => {
      assert.equal(err.name, "ValidationError");
      assert.ok(err.errors.name);
      assert.equal(err.errors.description, undefined);
      assert.ok(err.errors.price);
      assert.ok(err.errors.stock);
      return true;
    });

    const withoutDescription = new Product({
      name: "Flax Seeds",
      price: 150,
      stock: 10,
    });
    await withoutDescription.validate();
    assert.equal(withoutDescription.description, undefined);
  });

  it("enforces name (2–120) and description (<= 1000) length boundaries", async () => {
    await new Product(
      validProductData({
        name: "AB",
        description: "x".repeat(1000),
      })
    ).validate();

    await new Product(
      validProductData({
        name: "x".repeat(120),
      })
    ).validate();

    await assert.rejects(() =>
      new Product(validProductData({ name: "A" })).validate()
    );
    await assert.rejects(() =>
      new Product(validProductData({ name: "x".repeat(121) })).validate()
    );
    await assert.rejects(() =>
      new Product(validProductData({ description: "x".repeat(1001) })).validate()
    );
  });

  it("validates category (2–40) and packSize (1–30) bounds", async () => {
    await new Product(
      validProductData({ category: "Fl", packSize: "g" })
    ).validate();

    await assert.rejects(() =>
      new Product(validProductData({ category: "F" })).validate()
    );
    await assert.rejects(() =>
      new Product(validProductData({ category: "x".repeat(41) })).validate()
    );
    await assert.rejects(() =>
      new Product(validProductData({ packSize: "x".repeat(31) })).validate()
    );
  });

  it("validates price as integer between 0 and 1,000,000", async () => {
    await new Product(validProductData({ price: 0 })).validate();
    await new Product(validProductData({ price: 1000000 })).validate();

    await assert.rejects(() =>
      new Product(validProductData({ price: -1 })).validate()
    );
    await assert.rejects(() =>
      new Product(validProductData({ price: 1000001 })).validate()
    );
    await assert.rejects(() =>
      new Product(validProductData({ price: 99.5 })).validate()
    );
  });

  it("validates discountPercent as integer between 0 and 90", async () => {
    await new Product(validProductData({ discountPercent: 0 })).validate();
    await new Product(validProductData({ discountPercent: 90 })).validate();

    await assert.rejects(() =>
      new Product(validProductData({ discountPercent: -1 })).validate()
    );
    await assert.rejects(() =>
      new Product(validProductData({ discountPercent: 91 })).validate()
    );
    await assert.rejects(() =>
      new Product(validProductData({ discountPercent: 12.5 })).validate()
    );
  });

  it("validates stock as integer between 0 and 1,000,000", async () => {
    await new Product(validProductData({ stock: 0 })).validate();
    await new Product(validProductData({ stock: 1000000 })).validate();

    await assert.rejects(() =>
      new Product(validProductData({ stock: -1 })).validate()
    );
    await assert.rejects(() =>
      new Product(validProductData({ stock: 1000001 })).validate()
    );
    await assert.rejects(() =>
      new Product(validProductData({ stock: 2.5 })).validate()
    );
  });

  it("validates optional Cloudinary image URLs and omits _id on nested image", async () => {
    const withImage = new Product(
      validProductData({
        image: {
          url: "https://res.cloudinary.com/nutrigram/image/upload/v1/atta.webp",
          publicId: "nutrigram/atta",
        },
      })
    );
    await withImage.validate();
    assert.equal(withImage.image._id, undefined);

    await assert.rejects(() =>
      new Product(
        validProductData({
          image: {
            url: "https://evil.example.com/image.png",
            publicId: "evil/img",
          },
        })
      ).validate()
    );

    await assert.rejects(() =>
      new Product(
        validProductData({
          image: {
            url: "http://res.cloudinary.com/nutrigram/image/upload/v1/atta.webp",
            publicId: "nutrigram/atta",
          },
        })
      ).validate()
    );

    await assert.rejects(() =>
      new Product(
        validProductData({
          image: {
            url: "https://res.cloudinary.com/nutrigram/image/upload/v1/atta.webp",
          },
        })
      ).validate()
    );
  });

  it("calculates finalPrice accurately without persisting it in MongoDB", () => {
    assert.equal(Product.schema.path("finalPrice"), undefined);
    assert.equal(calculateFinalPrice(100, 0), 100);
    assert.equal(calculateFinalPrice(199, 15), 169);
    assert.equal(calculateFinalPrice(250, 90), 25);

    const product = new Product(
      validProductData({ price: 199, discountPercent: 15 })
    );
    assert.equal(product.finalPrice, 169);
  });

  it("represents 500 g and 1 kg pack sizes as independent Product documents", async () => {
    const pack500g = new Product(
      validProductData({
        name: "Flax Seeds",
        category: "Seeds",
        packSize: "500 g",
        price: 120,
        discountPercent: 10,
        stock: 15,
      })
    );
    const pack1kg = new Product(
      validProductData({
        name: "Flax Seeds",
        category: "Seeds",
        packSize: "1 kg",
        price: 220,
        discountPercent: 15,
        stock: 8,
      })
    );

    await pack500g.validate();
    await pack1kg.validate();

    assert.notEqual(String(pack500g._id), String(pack1kg._id));
    assert.equal(pack500g.packSize, "500 g");
    assert.equal(pack1kg.packSize, "1 kg");
    assert.equal(pack500g.finalPrice, 108);
    assert.equal(pack1kg.finalPrice, 187);
  });

  it("defines justified indexes for shown/newest and category filtering", () => {
    const indexes = Product.schema.indexes().map(([fields]) => fields);

    assert.ok(
      indexes.some(
        (idx) => idx.shown === 1 && idx.createdAt === -1 && idx.category === undefined
      ),
      "Expected { shown: 1, createdAt: -1 } index"
    );
    assert.ok(
      indexes.some(
        (idx) => idx.category === 1 && idx.shown === 1 && idx.createdAt === -1
      ),
      "Expected { category: 1, shown: 1, createdAt: -1 } index"
    );
  });

  it("serializes safely without exposing __v or duplicate id while including finalPrice", () => {
    const product = new Product(
      validProductData({ price: 200, discountPercent: 25 })
    );
    const serialized = product.toSafeJSON();

    assert.equal("__v" in serialized, false);
    assert.equal("id" in serialized, false);
    assert.equal(serialized.finalPrice, 150);
    assert.equal(serialized.shown, true);
  });
});

