"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Minus,
  Plus,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  X,
} from "lucide-react";
import { useCart } from "@/context/CartContext";
import { DEFAULT_NUTRIGRAM_PRODUCTS } from "@/components/ui/nutrigram-product-shelf";

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function CartDrawer({ open, onClose }: CartDrawerProps) {
  const { items, totalItems, updateQuantity, removeItem, clearCart } = useCart();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open, onClose]);

  const cartSubtotal = items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="ng-cart-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
        >
          <motion.aside
            className="ng-cart-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Shopping Cart"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ng-cart-header">
              <div className="ng-cart-header-title">
                <ShoppingBag size={19} strokeWidth={2} aria-hidden="true" />
                <h2>Your Cart ({totalItems})</h2>
              </div>
              <button
                type="button"
                className="ng-cart-close"
                aria-label="Close cart"
                onClick={onClose}
              >
                <X size={18} strokeWidth={2.2} aria-hidden="true" />
              </button>
            </div>

            <div className="ng-cart-body">
              {items.length === 0 ? (
                <div className="ng-cart-empty">
                  <span className="ng-cart-empty-icon" aria-hidden="true">
                    <ShoppingCart size={26} strokeWidth={1.8} />
                  </span>
                  <p className="ng-cart-empty-title">Your cart is empty</p>
                  <p className="ng-cart-empty-sub">
                    Explore our pantry essentials and add items to your bag.
                  </p>
                  <Link
                    href="/store"
                    className="ng-cart-primary-btn"
                    onClick={onClose}
                  >
                    <span>Browse Store</span>
                    <ArrowRight size={15} strokeWidth={2.2} aria-hidden="true" />
                  </Link>
                </div>
              ) : (
                <ul className="ng-cart-list">
                  {items.map((item) => {
                    const resolvedImage =
                      item.imageUrl ??
                      DEFAULT_NUTRIGRAM_PRODUCTS.find(
                        (p) => p.id === item.productId
                      )?.imageUrl;
                    return (
                    <li key={item.productId} className="ng-cart-item">
                      <div className="ng-cart-item-thumb">
                        {resolvedImage ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img src={resolvedImage} alt={item.name} />
                        ) : (
                          <ShoppingBag size={20} strokeWidth={1.8} aria-hidden="true" />
                        )}
                      </div>
                      <div className="ng-cart-item-info">
                        <div className="ng-cart-item-top">
                          <h3>{item.name}</h3>
                          <button
                            type="button"
                            className="ng-cart-remove-btn"
                            aria-label={`Remove ${item.name} from cart`}
                            onClick={() => removeItem(item.productId)}
                          >
                            <Trash2 size={15} strokeWidth={2} aria-hidden="true" />
                          </button>
                        </div>
                        <p className="ng-cart-item-meta">
                          {item.packSize} · ₹{item.price} each
                        </p>
                        <div className="ng-cart-item-bottom">
                          <div className="ng-cart-qty">
                            <button
                              type="button"
                              aria-label={`Decrease quantity of ${item.name}`}
                              onClick={() =>
                                updateQuantity(item.productId, item.quantity - 1)
                              }
                            >
                              <Minus size={13} strokeWidth={2.4} aria-hidden="true" />
                            </button>
                            <span>{item.quantity}</span>
                            <button
                              type="button"
                              aria-label={`Increase quantity of ${item.name}`}
                              onClick={() =>
                                updateQuantity(item.productId, item.quantity + 1)
                              }
                            >
                              <Plus size={13} strokeWidth={2.4} aria-hidden="true" />
                            </button>
                          </div>
                          <span className="ng-cart-item-total">
                            ₹{item.price * item.quantity}
                          </span>
                        </div>
                      </div>
                    </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {items.length > 0 && (
              <div className="ng-cart-footer">
                <div className="ng-cart-subtotal">
                  <span>Subtotal</span>
                  <strong>₹{cartSubtotal}</strong>
                </div>
                <div className="ng-cart-footer-actions">
                  <button
                    type="button"
                    className="ng-cart-clear-btn"
                    onClick={clearCart}
                  >
                    Clear cart
                  </button>
                  <Link
                    href="/checkout"
                    onClick={onClose}
                    className="ng-cart-primary-btn"
                  >
                    <span>Proceed to Checkout</span>
                    <ArrowRight size={15} strokeWidth={2.2} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            )}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

