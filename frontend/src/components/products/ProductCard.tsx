"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { Check, ShoppingBag } from "lucide-react";
import { motion } from "framer-motion";
import { getMaxAllowedQuantity, useCart } from "@/context/CartContext";
import {
  formatPriceInr,
  isValidProductImageUrl,
  type Product,
} from "@/types/product";

interface ProductCardProps {
  product: Product;
  index: number;
}

export function ProductCard({ product, index }: ProductCardProps) {
  const { getItemQuantity, addItem } = useCart();
  const [imageFailed, setImageFailed] = useState(false);
  const [justAdded, setJustAdded] = useState(false);

  const inCart = getItemQuantity(product._id);
  const maxAllowed = getMaxAllowedQuantity(product.stock);
  const isOutOfStock = product.stock <= 0;
  const isAtMax = !isOutOfStock && inCart >= maxAllowed;
  const isDisabled = isOutOfStock || isAtMax;

  const hasDiscount =
    product.discountPercent > 0 && product.finalPrice < product.price;

  const hasValidImage =
    isValidProductImageUrl(product.image?.url) && !imageFailed;

  const fallbackInitial =
    product.name.trim().charAt(0).toUpperCase() || "N";

  const trimmedDescription = product.description?.trim() ?? "";

  useEffect(() => {
    if (!justAdded) return;
    const timer = window.setTimeout(() => setJustAdded(false), 900);
    return () => window.clearTimeout(timer);
  }, [justAdded]);

  function handleAddToCart() {
    if (isDisabled) return;
    const added = addItem(product);
    if (added) {
      setJustAdded(true);
    }
  }

  let buttonLabel = "Add to cart";
  if (isOutOfStock) {
    buttonLabel = "Out of stock";
  } else if (isAtMax) {
    buttonLabel = `Max in cart (${inCart} in cart)`;
  } else if (inCart > 0) {
    buttonLabel = `Add one more (${inCart} in cart)`;
  }

  return (
    <motion.article
      className="ng-product-card"
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{
        duration: 0.45,
        delay: Math.min(index, 7) * 0.05,
        ease: [0.22, 1, 0.36, 1],
      }}
    >
      <div className="ng-product-media">
        {hasValidImage && product.image?.url ? (
          <Image
            src={product.image.url}
            alt={product.name}
            fill
            sizes="(max-width: 639px) 92vw, (max-width: 1023px) 46vw, 24vw"
            className="ng-product-card-img"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <div
            className="ng-product-fallback"
            role="img"
            aria-label={product.name}
          >
            <span>{fallbackInitial}</span>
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

      <div className="ng-product-body">
        <div className="ng-product-meta">
          <span className="ng-product-category">{product.category}</span>
          {product.packSize && (
            <span className="ng-product-pack">{product.packSize}</span>
          )}
        </div>

        <h3 className="ng-product-title">{product.name}</h3>

        {trimmedDescription && (
          <p className="ng-product-desc">{trimmedDescription}</p>
        )}

        <div className="ng-product-footer">
          <div className="ng-product-price-row">
            <span className="ng-product-price">
              {formatPriceInr(product.finalPrice)}
            </span>
            {hasDiscount && (
              <span className="ng-product-old-price">
                {formatPriceInr(product.price)}
              </span>
            )}
          </div>

          {product.stock >= 1 && product.stock <= 5 && (
            <p className="ng-product-low-stock">
              Only {product.stock} left
            </p>
          )}

          <button
            type="button"
            className={`ng-product-btn${justAdded ? " ng-product-btn--added" : ""}`}
            disabled={isDisabled}
            aria-disabled={isDisabled}
            onClick={handleAddToCart}
          >
            {justAdded ? (
              <Check size={16} strokeWidth={2.4} aria-hidden="true" />
            ) : (
              <ShoppingBag size={16} strokeWidth={2} aria-hidden="true" />
            )}
            <span>{buttonLabel}</span>
          </button>
        </div>
      </div>
    </motion.article>
  );
}

