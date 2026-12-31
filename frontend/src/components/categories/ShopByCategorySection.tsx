"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MotionConfig, motion } from "framer-motion";
import { AlertCircle, ArrowUpRight, RefreshCw, Sparkles, Wheat } from "lucide-react";
import { fetchPublicProducts } from "@/lib/api";
import { DEFAULT_NUTRIGRAM_PRODUCTS } from "@/components/ui/nutrigram-product-shelf";
import {
  extractUniqueCategories,
  filterProductsByCategory,
  reconcileSelectedCategory,
  type CategorySummary,
} from "@/lib/categories";
import type { Product } from "@/types/product";
import { ProductCard } from "@/components/products/ProductCard";

const FALLBACK_CATEGORIES: CategorySummary[] = Array.from(
  DEFAULT_NUTRIGRAM_PRODUCTS.reduce((map, item) => {
    const key = item.category.trim().toLowerCase();
    if (!map.has(key)) {
      map.set(key, {
        key,
        label: item.category,
        imageUrl: item.imageUrl ?? undefined,
      });
    }
    return map;
  }, new Map<string, CategorySummary>()).values()
);

function CategoryCard({
  category,
  index,
  isSelected,
  onSelect,
}: {
  category: CategorySummary;
  index: number;
  isSelected: boolean;
  onSelect: (label: string) => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const showImage = Boolean(category.imageUrl) && !imageFailed;

  useEffect(() => {
    setImageFailed(false);
  }, [category.imageUrl]);

  return (
    <motion.button
      type="button"
      className={`ng-category-card${isSelected ? " ng-category-card--active" : ""}`}
      aria-pressed={isSelected}
      onClick={() => onSelect(category.label)}
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{
        duration: 0.4,
        delay: Math.min(index, 7) * 0.05,
        ease: [0.22, 1, 0.36, 1],
      }}
    >
      <span className="ng-category-thumb">
        {showImage && category.imageUrl ? (
          <Image
            src={category.imageUrl}
            alt={category.label}
            fill
            sizes="(max-width: 639px) 84px, 96px"
            className="ng-category-thumb-img"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <span className="ng-category-thumb-fallback" aria-hidden="true">
            <Wheat size={22} strokeWidth={2} />
          </span>
        )}
      </span>

      <span className="ng-category-copy">
        <span className="ng-category-name">{category.label}</span>
        <span className="ng-category-action">
          {isSelected ? "Showing items" : "Browse category"}
        </span>
      </span>

      <span className="ng-category-arrow" aria-hidden="true">
        <ArrowUpRight size={17} strokeWidth={2} />
      </span>
    </motion.button>
  );
}

export function ShopByCategorySection() {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadCategories = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      const data = await fetchPublicProducts(controller.signal);
      if (!controller.signal.aborted) {
        setProducts(data);
        const nextCategories = extractUniqueCategories(data);
        setSelectedCategory((prev) =>
          reconcileSelectedCategory(prev, nextCategories)
        );
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
      if (!controller.signal.aborted) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load categories right now. Please try again."
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadCategories();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadCategories]);

  const categories = useMemo(
    () => extractUniqueCategories(products),
    [products]
  );

  const filteredProducts = useMemo(() => {
    if (!selectedCategory) return [];
    return filterProductsByCategory(products, selectedCategory);
  }, [products, selectedCategory]);

  function handleSelectCategory(label: string) {
    router.push(`/store?category=${encodeURIComponent(label)}`);
  }

  return (
    <MotionConfig reducedMotion="user">
      <section
        id="shop-by-category"
        className="ng-categories-section"
        aria-labelledby="shop-by-category-heading"
      >
        <div className="ng-journey-dots-bg" aria-hidden="true" />
        <div className="ng-journey-header-glow" aria-hidden="true" />
        <div className="ng-categories-inner">
          <header className="ng-journey-header" style={{ marginBottom: "2.5rem" }}>
            <div className="ng-journey-badge">
              <Sparkles className="ng-journey-badge-icon" aria-hidden="true" />
              <span>SHOP BY CATEGORY</span>
            </div>
            <h2
              id="shop-by-category-heading"
              className="ng-journey-heading"
            >
              Browse by{" "}
              <span className="ng-journey-heading-gradient">pantry</span>{" "}
              <span className="ng-journey-heading-accent">aisle.</span>
            </h2>
            <p className="ng-journey-sub">
              Select a category to preview available essentials from our
              collection.
            </p>
          </header>

          {loading && (
            <div aria-busy="true" aria-live="polite">
              <p className="ng-products-loading-label">Loading categories…</p>
              <div className="ng-categories-grid">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="ng-category-skeleton"
                    aria-hidden="true"
                  >
                    <div className="ng-category-skeleton-thumb" />
                    <div className="ng-category-skeleton-text">
                      <div className="ng-skeleton-line ng-skeleton-line--lg" />
                      <div className="ng-skeleton-line ng-skeleton-line--sm" />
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
                onClick={loadCategories}
              >
                <RefreshCw size={15} strokeWidth={2.2} aria-hidden="true" />
                <span>Try again</span>
              </button>
            </div>
          )}

          {!loading && !error && categories.length === 0 && (
            <>
              <div className="ng-categories-grid">
                {FALLBACK_CATEGORIES.map((category, index) => (
                  <CategoryCard
                    key={category.key}
                    category={category}
                    index={index}
                    isSelected={selectedCategory === category.label}
                    onSelect={handleSelectCategory}
                  />
                ))}
              </div>

              {selectedCategory && (
                <div
                  className="ng-category-preview"
                  aria-live="polite"
                  aria-label={`Products in ${selectedCategory}`}
                >
                  <div className="ng-category-preview-bar">
                    <h3 className="ng-category-preview-title">
                      {selectedCategory}
                    </h3>
                    <button
                      type="button"
                      className="ng-category-clear-btn"
                      onClick={() => setSelectedCategory(null)}
                    >
                      Clear filter
                    </button>
                  </div>

                  <div className="ng-showcase-grid">
                    {DEFAULT_NUTRIGRAM_PRODUCTS.filter(
                      (item) =>
                        item.category.toLowerCase() ===
                        selectedCategory.toLowerCase()
                    ).map((item) => (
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
                          <span className="ng-showcase-price">
                            ₹{item.price}
                          </span>
                          {item.compareAt && item.compareAt > item.price ? (
                            <span className="ng-showcase-compare">
                              <s>₹{item.compareAt}</s>
                              <span className="ng-showcase-off">
                                ₹{item.compareAt - item.price} Off
                              </span>
                            </span>
                          ) : (
                            <span className="ng-showcase-size">
                              {item.sizes[0]}
                            </span>
                          )}
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {!loading && !error && categories.length > 0 && (
            <>
              <div className="ng-categories-grid">
                {categories.map((category, index) => (
                  <CategoryCard
                    key={category.key}
                    category={category}
                    index={index}
                    isSelected={selectedCategory === category.label}
                    onSelect={handleSelectCategory}
                  />
                ))}
              </div>

              {selectedCategory && (
                <div
                  className="ng-category-preview"
                  aria-live="polite"
                  aria-label={`Products in ${selectedCategory}`}
                >
                  <div className="ng-category-preview-bar">
                    <h3 className="ng-category-preview-title">
                      {selectedCategory}
                    </h3>
                    <button
                      type="button"
                      className="ng-category-clear-btn"
                      onClick={() => setSelectedCategory(null)}
                    >
                      Clear filter
                    </button>
                  </div>

                  <div className="ng-products-grid">
                    {filteredProducts.map((product, idx) => (
                      <ProductCard
                        key={product._id}
                        product={product}
                        index={idx}
                      />
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </MotionConfig>
  );
}

