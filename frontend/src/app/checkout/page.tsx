"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Lock,
  MessageCircle,
  Minus,
  Plus,
  ShoppingBag,
  ShoppingCart,
  Trash2,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { createCustomerOrder, type CustomerOrder } from "@/lib/api";
import {
  canSubmitCheckout,
  resolveOrderWhatsAppHref,
  validateDeliveryDetails,
} from "@/lib/orders";
import { Navbar } from "@/components/hero/Navbar";
import { FooterSection } from "@/components/footer/FooterSection";

export default function CheckoutPage() {
  const { user, status } = useAuth();
  const { items, totalItems, updateQuantity, removeItem, clearCart } = useCart();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<"name" | "phone" | "address" | "note", string>>
  >({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [savedOrder, setSavedOrder] = useState<CustomerOrder | null>(null);

  useEffect(() => {
    if (!user) return;
    setName((prev) => (prev.trim() ? prev : user.name ?? ""));
    setPhone((prev) => (prev.trim() ? prev : user.phone ?? ""));
  }, [user]);

  const subtotal = items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return;
    if (!canSubmitCheckout(items.length, status === "authenticated", submitting)) {
      return;
    }

    setApiError(null);
    const validation = validateDeliveryDetails({ name, phone, address, note });
    if (!validation.valid || !validation.sanitized) {
      setFieldErrors(validation.errors);
      return;
    }

    setFieldErrors({});
    submittingRef.current = true;
    setSubmitting(true);

    try {
      const order = await createCustomerOrder({
        items: items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
        })),
        deliveryDetails: validation.sanitized,
      });

      clearCart();
      setSavedOrder(order);

      const waHref = resolveOrderWhatsAppHref(order);
      if (waHref) {
        window.open(waHref, "_blank", "noopener,noreferrer");
      }
    } catch (err) {
      setApiError(
        err instanceof Error
          ? err.message
          : "Unable to place order right now. Please try again."
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const savedWaHref = savedOrder ? resolveOrderWhatsAppHref(savedOrder) : null;

  return (
    <div id="top" className="ng-subpage-shell">
      <Navbar />

      <main className="ng-subpage-main">
        <div className="ng-subpage-head">
          <div>
            <Link href="/store" className="ng-subpage-back">
              <ArrowLeft size={15} aria-hidden="true" />
              <span>Back to Store</span>
            </Link>
            <h1 className="ng-subpage-title">Checkout</h1>
            <p className="ng-subpage-subtitle">
              Review your cart and enter delivery details to place your order on WhatsApp.
            </p>
          </div>
        </div>

        {savedOrder ? (
          <section className="ng-subpage-card ng-checkout-success" aria-live="polite">
            <div className="ng-checkout-success-head">
              <CheckCircle2
                size={28}
                color="#1f6b43"
                style={{ flexShrink: 0, marginTop: 2 }}
                aria-hidden="true"
              />
              <div>
                <h2 className="ng-checkout-card-title">Order saved</h2>
                <p className="ng-subpage-subtitle" style={{ marginTop: 4 }}>
                  Order <strong>{savedOrder.orderNumber}</strong> · Total{" "}
                  <strong>₹{savedOrder.total}</strong>
                </p>
              </div>
            </div>

            <ul className="ng-checkout-success-items">
              {savedOrder.items.map((line, idx) => (
                <li
                  key={`${line.product}-${idx}`}
                  className="ng-order-item-row"
                >
                  <span>
                    {line.name} ({line.packSize}) × {line.quantity}
                  </span>
                  <strong>₹{line.price * line.quantity}</strong>
                </li>
              ))}
            </ul>

            <div className="ng-checkout-success-actions">
              {savedWaHref && (
                <a
                  href={savedWaHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ng-subpage-btn-primary"
                >
                  <MessageCircle size={16} aria-hidden="true" />
                  <span>Open WhatsApp</span>
                  <ExternalLink size={14} aria-hidden="true" />
                </a>
              )}
              <Link href="/orders" className="ng-subpage-btn-secondary">
                <span>View My Orders</span>
              </Link>
              <Link href="/store" className="ng-subpage-back" style={{ marginBottom: 0 }}>
                <span>Continue Shopping</span>
              </Link>
            </div>
          </section>
        ) : (
          <div className="ng-checkout-grid">
            {/* Left: Cart Review */}
            <section className="ng-subpage-card">
              <div className="ng-checkout-card-head">
                <h2 className="ng-checkout-card-title">
                  <ShoppingBag size={18} color="#26432f" aria-hidden="true" />
                  <span>Your Cart ({totalItems})</span>
                </h2>
                {items.length > 0 && (
                  <button
                    type="button"
                    onClick={clearCart}
                    className="ng-checkout-clear-btn"
                  >
                    Clear cart
                  </button>
                )}
              </div>

              {items.length === 0 ? (
                <div className="ng-subpage-empty" style={{ border: 0, boxShadow: "none", padding: "2.25rem 0.5rem" }}>
                  <span className="ng-subpage-empty-icon" aria-hidden="true">
                    <ShoppingCart size={24} />
                  </span>
                  <p className="ng-subpage-empty-title">Your cart is empty</p>
                  <p className="ng-subpage-empty-sub">
                    Add fresh flours, seeds, or oils before placing an order.
                  </p>
                  <Link href="/store" className="ng-subpage-btn-primary">
                    <span>Browse Store</span>
                  </Link>
                </div>
              ) : (
                <>
                  <ul className="ng-checkout-cart-list">
                    {items.map((item) => (
                      <li key={item.productId} className="ng-checkout-cart-item">
                        <div className="ng-checkout-cart-info">
                          <p className="ng-checkout-cart-name">{item.name}</p>
                          <p className="ng-checkout-cart-meta">
                            {item.packSize} · ₹{item.price} each
                          </p>
                        </div>

                        <div className="ng-checkout-cart-controls">
                          <div className="ng-checkout-qty">
                            <button
                              type="button"
                              aria-label={`Decrease quantity of ${item.name}`}
                              onClick={() =>
                                updateQuantity(item.productId, item.quantity - 1)
                              }
                            >
                              <Minus size={13} aria-hidden="true" />
                            </button>
                            <span>{item.quantity}</span>
                            <button
                              type="button"
                              aria-label={`Increase quantity of ${item.name}`}
                              onClick={() =>
                                updateQuantity(item.productId, item.quantity + 1)
                              }
                            >
                              <Plus size={13} aria-hidden="true" />
                            </button>
                          </div>

                          <span className="ng-checkout-line-price">
                            ₹{item.price * item.quantity}
                          </span>

                          <button
                            type="button"
                            aria-label={`Remove ${item.name}`}
                            onClick={() => removeItem(item.productId)}
                            className="ng-checkout-remove-btn"
                          >
                            <Trash2 size={15} aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>

                  <div className="ng-checkout-subtotal">
                    <span>Estimated Total</span>
                    <strong>₹{subtotal}</strong>
                  </div>
                </>
              )}
            </section>

            {/* Right: Delivery Details or Auth Prompt */}
            <section className="ng-subpage-card">
              <div className="ng-checkout-card-head">
                <h2 className="ng-checkout-card-title">Delivery Details</h2>
              </div>

              {status === "loading" ? (
                <p className="ng-subpage-subtitle" style={{ padding: "1.5rem 0" }}>
                  Checking your session…
                </p>
              ) : status !== "authenticated" ? (
                <div className="ng-subpage-empty" style={{ border: 0, boxShadow: "none", padding: "2.25rem 0.5rem" }}>
                  <span className="ng-subpage-empty-icon" aria-hidden="true">
                    <Lock size={20} />
                  </span>
                  <p className="ng-subpage-empty-title">
                    Log in to order. Your cart will be waiting.
                  </p>
                  <p className="ng-subpage-empty-sub">
                    Sign in with Google Authenticator to save your order and send it on WhatsApp.
                  </p>
                  <Link
                    href="/auth?returnTo=/checkout"
                    className="ng-subpage-btn-primary"
                  >
                    <span>Log in / Sign up</span>
                  </Link>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="ng-checkout-form" noValidate>
                  {apiError && (
                    <div role="alert" className="ng-subpage-alert">
                      <div className="ng-subpage-alert-body">
                        <AlertCircle size={17} aria-hidden="true" />
                        <span>{apiError}</span>
                      </div>
                    </div>
                  )}

                  <div className="ng-checkout-field">
                    <label htmlFor="checkout-name">Name *</label>
                    <input
                      id="checkout-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={80}
                      required
                      placeholder="Your full name"
                    />
                    {fieldErrors.name && (
                      <p className="ng-checkout-field-error">{fieldErrors.name}</p>
                    )}
                  </div>

                  <div className="ng-checkout-field">
                    <label htmlFor="checkout-phone">Phone Number *</label>
                    <input
                      id="checkout-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      maxLength={20}
                      required
                      placeholder="e.g. 9876543210"
                    />
                    {fieldErrors.phone && (
                      <p className="ng-checkout-field-error">{fieldErrors.phone}</p>
                    )}
                  </div>

                  <div className="ng-checkout-field">
                    <label htmlFor="checkout-address">Full Address *</label>
                    <textarea
                      id="checkout-address"
                      rows={3}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      maxLength={300}
                      required
                      placeholder="House/Flat no., street, landmark, city, pincode"
                    />
                    {fieldErrors.address && (
                      <p className="ng-checkout-field-error">
                        {fieldErrors.address}
                      </p>
                    )}
                  </div>

                  <div className="ng-checkout-field">
                    <label htmlFor="checkout-note">Note (optional)</label>
                    <input
                      id="checkout-note"
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      maxLength={200}
                      placeholder="e.g. Call before delivery"
                    />
                    {fieldErrors.note && (
                      <p className="ng-checkout-field-error">{fieldErrors.note}</p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={
                      !canSubmitCheckout(
                        items.length,
                        status === "authenticated",
                        submitting
                      )
                    }
                    className="ng-subpage-btn-primary"
                    style={{ width: "100%", paddingBlock: "0.85rem" }}
                  >
                    <MessageCircle size={16} aria-hidden="true" />
                    <span>
                      {submitting
                        ? "Placing order…"
                        : "Place order on WhatsApp"}
                    </span>
                  </button>
                </form>
              )}
            </section>
          </div>
        )}
      </main>

      <FooterSection />
    </div>
  );
}
