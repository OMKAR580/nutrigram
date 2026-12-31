"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MotionConfig } from "framer-motion";
import { AlertCircle, RefreshCw, Sparkles } from "lucide-react";
import Link from "next/link";
import { fetchPublicProducts } from "@/lib/api";
import { DEFAULT_NUTRIGRAM_PRODUCTS } from "@/components/ui/nutrigram-product-shelf";
import { LiquidMetalButton } from "@/components/ui/liquid-metal-button";
import {
  formatPriceInr,
  isValidProductImageUrl,
  type Product,
} from "@/types/product";

const MAX_FEATURED_PRODUCTS = 4;
const SHOWCASE_PRODUCT_IDS = [
  "multigrain-atta",
  "chia-seeds",
  "pumpkin-seeds",
  "mustard-oil",
];
const SHOWCASE_PRODUCTS = DEFAULT_NUTRIGRAM_PRODUCTS.filter((item) =>
  SHOWCASE_PRODUCT_IDS.includes(item.id)
);

export function FeaturedProductsSection() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadProducts = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      const data = await fetchPublicProducts(controller.signal);
      if (!controller.signal.aborted) {
        setProducts(data.slice(0, MAX_FEATURED_PRODUCTS));
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
      if (!controller.signal.aborted) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load products right now. Please try again."
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadProducts();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadProducts]);

  return (
    <MotionConfig reducedMotion="user">
      <section
        id="collection-preview"
        className="ng-products-section"
        aria-labelledby="featured-products-heading"
      >
        <div className="ng-journey-dots-bg" aria-hidden="true" />
        <div className="ng-journey-header-glow" aria-hidden="true" />
        <div className="ng-products-inner">
          <header className="ng-journey-header" style={{ marginBottom: "2.5rem" }}>
            <div className="ng-journey-badge">
              <Sparkles className="ng-journey-badge-icon" aria-hidden="true" />
              <span>OUR COLLECTION</span>
            </div>
            <h2 id="featured-products-heading" className="ng-journey-heading">
              A little{" "}
              <span className="ng-journey-heading-gradient">goodness,</span>{" "}
              <span className="ng-journey-heading-accent">every day.</span>
            </h2>
            <p className="ng-journey-sub">
              Explore wholesome essentials selected to bring natural goodness
              into your everyday kitchen.
            </p>
          </header>

          {loading && (
            <div aria-busy="true" aria-live="polite">
              <p className="ng-products-loading-label">Loading products…</p>
              <div className="ng-products-grid">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="ng-product-skeleton"
                    aria-hidden="true"
                  >
                    <div className="ng-skeleton-media" />
                    <div className="ng-skeleton-body">
                      <div className="ng-skeleton-line ng-skeleton-line--sm" />
                      <div className="ng-skeleton-line ng-skeleton-line--lg" />
                      <div className="ng-skeleton-line ng-skeleton-line--md" />
                      <div className="ng-skeleton-btn" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!loading && error && (
            <div className="ng-products-error" role="alert">
              <div className="ng-products-error-content">
                <AlertCircle size={20} strokeWidth={2} aria-hidden="true" />
                <p>{error}</p>
              </div>
              <button
                type="button"
                className="ng-products-retry-btn"
                onClick={loadProducts}
              >
                <RefreshCw size={15} strokeWidth={2.2} aria-hidden="true" />
                <span>Try again</span>
              </button>
            </div>
          )}

          {!loading && !error && products.length === 0 && (
            <div className="ng-showcase-grid">
              {SHOWCASE_PRODUCTS.map((item) => (
                <Link
                  key={item.id}
                  href={`/store?product=${encodeURIComponent(item.id)}`}
                  className="ng-showcase-card"
                >
                  <div className="ng-showcase-media">
                    {item.imageUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        className="ng-showcase-img"
                      />
                    ) : null}
                  </div>
                  <h3 className="ng-showcase-title">{item.name}</h3>
                  <p className="ng-showcase-tagline">{item.tagline}</p>
                  <div className="ng-showcase-price-wrap">
                    <span className="ng-showcase-price">₹{item.price}</span>
                    {item.compareAt && item.compareAt > item.price ? (
                      <span className="ng-showcase-compare">
                        <s>₹{item.compareAt}</s>
                        <span className="ng-showcase-off">
                          ₹{item.compareAt - item.price} Off
                        </span>
                      </span>
                    ) : (
                      <span className="ng-showcase-size">{item.sizes[0]}</span>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          )}

          {!loading && !error && products.length > 0 && (
            <div className="ng-showcase-grid">
              {products.map((product) => {
                const hasDiscount =
                  product.discountPercent > 0 &&
                  product.finalPrice < product.price;
                const hasValidImage = isValidProductImageUrl(
                  product.image?.url
                );

                return (
                  <Link
                    key={product._id}
                    href={`/store?product=${encodeURIComponent(product._id)}`}
                    className="ng-showcase-card"
                  >
                    <div className="ng-showcase-media">
                      {hasValidImage && product.image?.url ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={product.image.url}
                          alt={product.name}
                          className="ng-showcase-img"
                        />
                      ) : (
                        <div
                          className="ng-product-fallback"
                          role="img"
                          aria-label={product.name}
                        >
                          <span>
                            {product.name.trim().charAt(0).toUpperCase() || "N"}
                          </span>
                        </div>
                      )}

                      {hasDiscount && (
                        <span
                          className="ng-discount-stamp"
                          aria-label={`${product.discountPercent}% off`}
                        >
                          {product.discountPercent}% off
                        </span>
                      )}
                    </div>

                    <h3 className="ng-showcase-title">{product.name}</h3>
                    {product.description?.trim() && (
                      <p className="ng-showcase-tagline">
                        {product.description.trim()}
                      </p>
                    )}

                    <div className="ng-showcase-price-wrap">
                      <span className="ng-showcase-price">
                        {formatPriceInr(product.finalPrice)}
                      </span>
                      {hasDiscount ? (
                        <span className="ng-showcase-compare">
                          <s>{formatPriceInr(product.price)}</s>
                          <span className="ng-showcase-off">
                            {formatPriceInr(product.price - product.finalPrice)}{" "}
                            Off
                          </span>
                        </span>
                      ) : product.packSize ? (
                        <span className="ng-showcase-size">
                          {product.packSize}
                        </span>
                      ) : null}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}

          {!loading && !error && (
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                marginTop: "2.25rem",
              }}
            >
              <LiquidMetalButton
                label="Explore All Products"
                href="/store"
                width={220}
                height={46}
                showArrow
              />
            </div>
          )}
        </div>
      </section>
    </MotionConfig>
  );
}

