"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ExternalLink,
  MessageCircle,
  Package,
  RefreshCw,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { fetchMyOrders, type CustomerOrder } from "@/lib/api";
import {
  formatOrderDateTime,
  getOrderStatusBadgeTone,
  resolveOrderWhatsAppHref,
} from "@/lib/orders";
import { Navbar } from "@/components/hero/Navbar";
import { FooterSection } from "@/components/footer/FooterSection";

export default function MyOrdersPage() {
  const router = useRouter();
  const { status } = useAuth();

  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOrders = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchMyOrders(signal);
      if (!signal?.aborted) {
        setOrders(data);
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      if (!signal?.aborted) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load your orders right now."
        );
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (status === "loading") return;
    if (status === "unauthenticated") {
      router.replace("/auth?returnTo=/orders");
      return;
    }

    const controller = new AbortController();
    loadOrders(controller.signal);
    return () => controller.abort();
  }, [status, router, loadOrders]);

  return (
    <div id="top" className="ng-subpage-shell">
      <Navbar />

      <main className="ng-subpage-main ng-subpage-main--narrow">
        <div className="ng-subpage-head">
          <div>
            <Link href="/store" className="ng-subpage-back">
              <ArrowLeft size={15} aria-hidden="true" />
              <span>Back to Store</span>
            </Link>
            <h1 className="ng-subpage-title">My Orders</h1>
            <p className="ng-subpage-subtitle">
              Your latest 50 Nutrigram orders, newest first.
            </p>
          </div>

          {status === "authenticated" && (
            <button
              type="button"
              onClick={() => loadOrders()}
              disabled={loading}
              className="ng-subpage-btn-secondary"
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>Refresh</span>
            </button>
          )}
        </div>

        {(status === "loading" || loading) && (
          <div className="ng-subpage-empty" aria-busy="true">
            <p className="ng-subpage-empty-sub" style={{ marginBottom: 0 }}>
              Loading your orders…
            </p>
          </div>
        )}

        {status === "authenticated" && !loading && error && (
          <div role="alert" className="ng-subpage-alert">
            <div className="ng-subpage-alert-body">
              <AlertCircle size={18} aria-hidden="true" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => loadOrders()}
              className="ng-subpage-btn-secondary"
            >
              <RefreshCw size={13} aria-hidden="true" />
              <span>Try again</span>
            </button>
          </div>
        )}

        {status === "authenticated" && !loading && !error && orders.length === 0 && (
          <div className="ng-subpage-empty">
            <span className="ng-subpage-empty-icon" aria-hidden="true">
              <Package size={26} />
            </span>
            <p className="ng-subpage-empty-title">No orders yet.</p>
            <p className="ng-subpage-empty-sub">
              Once you place an order, it will appear here with its status and WhatsApp link.
            </p>
            <Link href="/store" className="ng-subpage-btn-primary">
              <span>Browse Store</span>
            </Link>
          </div>
        )}

        {status === "authenticated" && !loading && !error && orders.length > 0 && (
          <div className="ng-orders-list">
            {orders.map((order) => {
              const badge = getOrderStatusBadgeTone(order.status);
              const waHref = resolveOrderWhatsAppHref(order);

              return (
                <article key={order._id} className="ng-order-card">
                  <div className="ng-order-card-head">
                    <div>
                      <div className="ng-order-number">{order.orderNumber}</div>
                      <p className="ng-order-date">
                        {formatOrderDateTime(order.createdAt)}
                      </p>
                    </div>

                    <span
                      className="ng-order-status"
                      style={{
                        backgroundColor: badge.bg,
                        color: badge.color,
                        border: `1px solid ${badge.border}`,
                      }}
                    >
                      {badge.label}
                    </span>
                  </div>

                  <ul className="ng-order-items">
                    {order.items.map((item, idx) => (
                      <li
                        key={`${order._id}-${item.product}-${idx}`}
                        className="ng-order-item-row"
                      >
                        <span>
                          {item.name} ({item.packSize}) × {item.quantity}
                        </span>
                        <strong>₹{item.price * item.quantity}</strong>
                      </li>
                    ))}
                  </ul>

                  <div className="ng-order-card-foot">
                    <div className="ng-order-total">
                      <span>Total: </span>
                      <strong>₹{order.total}</strong>
                    </div>

                    {waHref && (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ng-subpage-btn-secondary"
                      >
                        <MessageCircle size={14} aria-hidden="true" />
                        <span>Send on WhatsApp again</span>
                        <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      <FooterSection />
    </div>
  );
}
