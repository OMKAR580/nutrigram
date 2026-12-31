"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Download,
  ExternalLink,
  KeyRound,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Store as StoreIcon,
  Trash2,
  Upload,
} from "lucide-react";
import {
  createAdminProduct,
  deleteAdminProduct,
  deleteAdminStoreLogo,
  fetchAdminCustomers,
  fetchAdminOrders,
  fetchAdminProducts,
  fetchStoreSettings,
  resetAdminCustomer2fa,
  updateAdminCustomerStatus,
  updateAdminOrderStatus,
  updateAdminProduct,
  uploadAdminProductImage,
  uploadAdminStoreLogo,
  type AdminCustomer,
  type AdminOrder,
  type AdminProductInput,
  type AdminReset2faResult,
  type OrderStatus,
  type StoreSettingsData,
} from "@/lib/api";
import type { Product } from "@/types/product";

const ORDER_STATUS_OPTIONS: readonly OrderStatus[] = [
  "pending",
  "confirmed",
  "delivered",
  "cancelled",
];

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

function formatInr(value: number): string {
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function exportCsv(filename: string, rows: (string | number)[][]) {
  const csv = rows
    .map((row) =>
      row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")
    )
    .join("\r\n");
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" })
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function phoneToWhatsappHref(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return null;
  return `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`;
}

function validateImageFile(file: File): string | null {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return "Only JPG, PNG, or WebP images are allowed.";
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return "Image size must be 2 MB or less.";
  }
  return null;
}

/* ============================================================
   1. ORDERS VIEW (Section 8.1)
   ============================================================ */

function formatRelativeTime(iso: string): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return iso;
  const diffMin = Math.max(0, Math.floor((Date.now() - t) / 60000));
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays} d ago`;
  return formatDateTime(iso);
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "C";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function OrdersView() {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<OrderStatus | "all">("all");
  const [query, setQuery] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminOrders("all");
      setOrders(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load orders."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const counts = useMemo(() => {
    const map: Record<OrderStatus | "all", number> = {
      all: orders.length,
      pending: 0,
      confirmed: 0,
      delivered: 0,
      cancelled: 0,
    };
    for (const o of orders) {
      map[o.status] += 1;
    }
    return map;
  }, [orders]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== "all" && o.status !== statusFilter) return false;
      if (!q) return true;
      return [
        o.orderNumber,
        o.deliveryDetails.name,
        o.deliveryDetails.phone,
        o.deliveryDetails.address,
        o.status,
        ...o.items.map((i) => i.name),
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [orders, statusFilter, query]);

  const stats = useMemo(() => {
    const open = orders.filter(
      (o) => o.status === "pending" || o.status === "confirmed"
    );
    const openValue = open.reduce((s, o) => s + o.total, 0);
    const readyCount = counts.confirmed;
    const sevenDaysAgo = Date.now() - 7 * 86400 * 1000;
    const recentActive = orders.filter((o) => {
      if (o.status === "cancelled") return false;
      const t = new Date(o.createdAt).getTime();
      return Number.isFinite(t) && t >= sevenDaysAgo;
    });
    const sales7d = recentActive.reduce((s, o) => s + o.total, 0);
    const activeAll = orders.filter((o) => o.status !== "cancelled");
    const avgOrder =
      activeAll.length > 0
        ? activeAll.reduce((s, o) => s + o.total, 0) / activeAll.length
        : 0;
    return {
      openCount: open.length,
      openValue,
      readyCount,
      sales7d,
      sales7dCount: recentActive.length,
      avgOrder,
    };
  }, [orders, counts.confirmed]);

  async function handleStatusChange(orderId: string, nextStatus: OrderStatus) {
    setSavingId(orderId);
    setError(null);
    try {
      const updated = await updateAdminOrderStatus(orderId, nextStatus);
      setOrders((prev) =>
        prev.map((o) => (o._id === orderId ? updated : o))
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update order status."
      );
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="gd-admin-stack">
      {/* 4 Reference-style KPI Cards */}
      <div className="gd-admin-kpis">
        <div className="gd-metric" data-tone="teal">
          <div className="gd-metric-head">
            <span>Open orders</span>
          </div>
          <strong className="gd-metric-value">{stats.openCount}</strong>
          <div className="gd-metric-caption">
            <span>{formatInr(stats.openValue)} waiting to fulfill</span>
          </div>
        </div>

        <div className="gd-metric">
          <div className="gd-metric-head">
            <span>Confirmed</span>
          </div>
          <strong className="gd-metric-value">{stats.readyCount}</strong>
          <div className="gd-metric-caption">
            <span>Ready for dispatch</span>
          </div>
        </div>

        <div className="gd-metric">
          <div className="gd-metric-head">
            <span>Sales, last 7 days</span>
          </div>
          <strong className="gd-metric-value">{formatInr(stats.sales7d)}</strong>
          <div className="gd-metric-caption">
            <span>{stats.sales7dCount} orders</span>
          </div>
        </div>

        <div className="gd-metric">
          <div className="gd-metric-head">
            <span>Average order</span>
          </div>
          <strong className="gd-metric-value">{formatInr(stats.avgOrder)}</strong>
          <div className="gd-metric-caption">
            <span>Across active orders</span>
          </div>
        </div>
      </div>

      {/* Segmented Status Filter Bar + Search */}
      <div className="gd-ord-controls">
        <div className="gd-ord-tabs" role="tablist" aria-label="Filter by order status">
          {(["all", ...ORDER_STATUS_OPTIONS] as const).map((st) => {
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                role="tab"
                aria-selected={active}
                className={`gd-ord-tab${active ? " is-active" : ""}`}
                onClick={() => setStatusFilter(st)}
              >
                <span>{st === "all" ? "All" : st.charAt(0).toUpperCase() + st.slice(1)}</span>
                <i aria-hidden="true">{counts[st]}</i>
              </button>
            );
          })}
        </div>

        <div className="gd-admin-toolbar-actions">
          <label className="gd-search gd-admin-search" style={{ minWidth: 220 }}>
            <Search aria-hidden="true" />
            <input
              type="search"
              placeholder="Order #, customer or phone..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>

          <button
            type="button"
            className="gd-secondary gd-admin-btn"
            onClick={loadOrders}
            disabled={loading}
          >
            <RefreshCw aria-hidden="true" />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            className="gd-primary gd-admin-btn"
            onClick={() =>
              exportCsv("nutrigram-orders.csv", [
                ["Order #", "Date", "Customer", "Phone", "Address", "Status", "Total (INR)"],
                ...filtered.map((o) => [
                  o.orderNumber,
                  formatDateTime(o.createdAt),
                  o.deliveryDetails.name,
                  o.deliveryDetails.phone,
                  o.deliveryDetails.address,
                  o.status,
                  o.total,
                ]),
              ])
            }
          >
            <Download aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="gd-admin-alert gd-admin-alert--error" role="alert">
          <AlertCircle aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="gd-card gd-admin-empty">Loading orders…</div>
      ) : filtered.length === 0 ? (
        <div className="gd-card gd-admin-empty">
          No orders match the current filter.
        </div>
      ) : (
        <div className="gd-card gd-admin-table-wrap">
          <table className="gd-table gd-admin-table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Customer</th>
                <th>Placed</th>
                <th>Items</th>
                <th>Total</th>
                <th>Status</th>
                <th>Contact</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((order) => {
                const waHref = phoneToWhatsappHref(order.deliveryDetails.phone);
                const isCancelled = order.status === "cancelled";
                const packCount = order.items.reduce((s, i) => s + i.quantity, 0);
                const isExpanded = expandedId === order._id;

                return (
                  <>
                    <tr
                      key={order._id}
                      onClick={() =>
                        setExpandedId((prev) =>
                          prev === order._id ? null : order._id
                        )
                      }
                      style={{ cursor: "pointer" }}
                    >
                      <td>
                        <strong>#{order.orderNumber}</strong>
                      </td>
                      <td>
                        <div className="gd-ord-cust">
                          <span className="gd-ord-avatar" aria-hidden="true">
                            {initialsOf(order.deliveryDetails.name)}
                          </span>
                          <div>
                            <strong>{order.deliveryDetails.name}</strong>
                            <small>{order.deliveryDetails.address}</small>
                          </div>
                        </div>
                      </td>
                      <td title={formatDateTime(order.createdAt)}>
                        {formatRelativeTime(order.createdAt)}
                      </td>
                      <td>{packCount}</td>
                      <td>
                        <strong>{formatInr(order.total)}</strong>
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <select
                          aria-label={`Order ${order.orderNumber} status`}
                          className={`gd-admin-select gd-admin-status--${order.status}`}
                          value={order.status}
                          disabled={isCancelled || savingId === order._id}
                          onChange={(e) =>
                            handleStatusChange(
                              order._id,
                              e.target.value as OrderStatus
                            )
                          }
                        >
                          {ORDER_STATUS_OPTIONS.map((st) => (
                            <option key={st} value={st}>
                              {st.charAt(0).toUpperCase() + st.slice(1)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        {waHref ? (
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="gd-admin-wa-link"
                          >
                            <MessageCircle aria-hidden="true" />
                            <span>{order.deliveryDetails.phone}</span>
                          </a>
                        ) : (
                          <span>{order.deliveryDetails.phone}</span>
                        )}
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr key={`${order._id}-details`} className="gd-ord-detail-row">
                        <td colSpan={7}>
                          <div className="gd-ord-detail-box">
                            <ul className="gd-admin-order-items">
                              {order.items.map((item, idx) => (
                                <li key={`${order._id}-item-${idx}`}>
                                  <span>
                                    {item.name} ({item.packSize}) × {item.quantity}
                                  </span>
                                  <strong>{formatInr(item.lineTotal)}</strong>
                                </li>
                              ))}
                            </ul>
                            <div className="gd-ord-detail-meta">
                              <span>
                                <strong>Address:</strong> {order.deliveryDetails.address}
                              </span>
                              {order.deliveryDetails.note && (
                                <span className="gd-admin-order-note">
                                  <strong>Note:</strong> {order.deliveryDetails.note}
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ============================================================
   2. INVENTORY VIEW (Section 8.2)
   ============================================================ */

interface ProductFormState {
  name: string;
  category: string;
  packSize: string;
  price: string;
  discountPercent: string;
  stock: string;
  description: string;
  shown: boolean;
}

const EMPTY_FORM: ProductFormState = {
  name: "",
  category: "General",
  packSize: "1 kg",
  price: "0",
  discountPercent: "0",
  stock: "0",
  description: "",
  shown: true,
};

export function InventoryView() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [savingStockId, setSavingStockId] = useState<string | null>(null);

  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [form, setForm] = useState<ProductFormState>(EMPTY_FORM);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingForm, setSavingForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminProducts();
      setProducts(data);
      const nextDrafts: Record<string, string> = {};
      for (const p of data) {
        nextDrafts[p._id] = String(p.stock);
      }
      setStockDrafts(nextDrafts);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load inventory."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) =>
      `${p.name} ${p.category} ${p.packSize}`.toLowerCase().includes(q)
    );
  }, [products, query]);

  function openAddModal() {
    setEditing("new");
    setForm(EMPTY_FORM);
    setPhotoFile(null);
    setPhotoPreview(null);
    setFormError(null);
  }

  function openEditModal(product: Product) {
    setEditing(product);
    setForm({
      name: product.name,
      category: product.category,
      packSize: product.packSize,
      price: String(product.price),
      discountPercent: String(product.discountPercent ?? 0),
      stock: String(product.stock),
      description: product.description ?? "",
      shown: product.shown,
    });
    setPhotoFile(null);
    setPhotoPreview(product.image?.url ?? null);
    setFormError(null);
  }

  async function handleQuickStockSave(product: Product) {
    const raw = stockDrafts[product._id] ?? String(product.stock);
    const parsed = Number(raw);
    if (
      !Number.isInteger(parsed) ||
      parsed < 0 ||
      parsed > 1000000 ||
      parsed === product.stock
    ) {
      setStockDrafts((prev) => ({
        ...prev,
        [product._id]: String(product.stock),
      }));
      return;
    }

    setSavingStockId(product._id);
    setError(null);
    try {
      const updated = await updateAdminProduct(product._id, { stock: parsed });
      setProducts((prev) =>
        prev.map((p) => (p._id === product._id ? updated : p))
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update stock."
      );
      setStockDrafts((prev) => ({
        ...prev,
        [product._id]: String(product.stock),
      }));
    } finally {
      setSavingStockId(null);
    }
  }

  async function handlePhotoSelected(file: File | undefined) {
    if (!file) return;
    const validationErr = validateImageFile(file);
    if (validationErr) {
      setFormError(validationErr);
      return;
    }
    setFormError(null);

    if (editing && editing !== "new") {
      setUploadingPhoto(true);
      try {
        const updated = await uploadAdminProductImage(editing._id, file);
        setPhotoPreview(updated.image?.url ?? null);
        setProducts((prev) =>
          prev.map((p) => (p._id === editing._id ? updated : p))
        );
      } catch (err) {
        setFormError(
          err instanceof Error ? err.message : "Photo upload failed."
        );
      } finally {
        setUploadingPhoto(false);
      }
    } else {
      setPhotoFile(file);
      const localUrl = URL.createObjectURL(file);
      setPhotoPreview(localUrl);
    }
  }

  async function handleSaveProduct(e: FormEvent) {
    e.preventDefault();
    if (savingForm || uploadingPhoto) return;
    setFormError(null);

    const price = Number(form.price);
    const discountPercent = Number(form.discountPercent || 0);
    const stock = Number(form.stock);

    if (form.name.trim().length < 2 || form.name.trim().length > 120) {
      setFormError("Name must be 2 to 120 characters.");
      return;
    }
    if (!Number.isInteger(price) || price < 0 || price > 1000000) {
      setFormError("Price must be a whole number from 0 to 1,000,000.");
      return;
    }
    if (
      !Number.isInteger(discountPercent) ||
      discountPercent < 0 ||
      discountPercent > 90
    ) {
      setFormError("Discount must be a whole number from 0 to 90.");
      return;
    }
    if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) {
      setFormError("Stock must be a whole number from 0 to 1,000,000.");
      return;
    }

    const payload: AdminProductInput = {
      name: form.name.trim(),
      category: form.category.trim() || "General",
      packSize: form.packSize.trim() || "1 kg",
      price,
      discountPercent,
      stock,
      description: form.description.trim(),
      shown: form.shown,
    };

    setSavingForm(true);
    try {
      if (editing === "new") {
        let created = await createAdminProduct(payload);
        if (photoFile) {
          setUploadingPhoto(true);
          created = await uploadAdminProductImage(created._id, photoFile);
        }
        setProducts((prev) => [created, ...prev]);
        setStockDrafts((prev) => ({
          ...prev,
          [created._id]: String(created.stock),
        }));
      } else if (editing) {
        const updated = await updateAdminProduct(editing._id, payload);
        setProducts((prev) =>
          prev.map((p) => (p._id === editing._id ? updated : p))
        );
        setStockDrafts((prev) => ({
          ...prev,
          [updated._id]: String(updated.stock),
        }));
      }
      setEditing(null);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Unable to save product."
      );
    } finally {
      setSavingForm(false);
      setUploadingPhoto(false);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDelete || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteAdminProduct(confirmDelete._id);
      setProducts((prev) => prev.filter((p) => p._id !== confirmDelete._id));
      setConfirmDelete(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to delete product."
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="gd-admin-stack">
      <div className="gd-card gd-admin-toolbar">
        <label className="gd-search gd-admin-search">
          <Search aria-hidden="true" />
          <input
            type="search"
            placeholder="Search products, category, or pack size..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>

        <div className="gd-admin-toolbar-actions">
          <button
            type="button"
            className="gd-secondary gd-admin-btn"
            onClick={loadProducts}
            disabled={loading}
          >
            <RefreshCw aria-hidden="true" />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            className="gd-secondary gd-admin-btn"
            onClick={() =>
              exportCsv("nutrigram-inventory.csv", [
                ["Name", "Category", "Pack Size", "Price", "Discount %", "Final Price", "Stock", "Shown"],
                ...filtered.map((p) => [
                  p.name,
                  p.category,
                  p.packSize,
                  p.price,
                  p.discountPercent ?? 0,
                  p.finalPrice,
                  p.stock,
                  p.shown ? "Yes" : "Hidden",
                ]),
              ])
            }
          >
            <Download aria-hidden="true" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            className="gd-primary gd-admin-btn"
            onClick={openAddModal}
          >
            <Plus aria-hidden="true" />
            <span>Add new item</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="gd-admin-alert gd-admin-alert--error" role="alert">
          <AlertCircle aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="gd-card gd-admin-empty">Loading inventory…</div>
      ) : filtered.length === 0 ? (
        <div className="gd-card gd-admin-empty">
          No products found. Click &ldquo;Add new item&rdquo; to publish your first product.
        </div>
      ) : (
        <div className="gd-card gd-admin-table-wrap">
          <table className="gd-table gd-admin-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Category</th>
                <th>Price</th>
                <th>Stock</th>
                <th>Visibility</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p._id}>
                  <td>
                    <div className="gd-admin-prod-cell">
                      <div className="gd-admin-thumb">
                        {p.image?.url ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img src={p.image.url} alt={p.name} />
                        ) : (
                          <span>{p.name.charAt(0).toUpperCase()}</span>
                        )}
                      </div>
                      <div>
                        <strong>{p.name}</strong>
                        <small>{p.packSize}</small>
                      </div>
                    </div>
                  </td>
                  <td>{p.category}</td>
                  <td>
                    <strong>{formatInr(p.finalPrice)}</strong>
                    {p.discountPercent > 0 && (
                      <small className="gd-admin-discount-note">
                        {formatInr(p.price)} · {p.discountPercent}% off
                      </small>
                    )}
                  </td>
                  <td>
                    <input
                      type="number"
                      min={0}
                      max={1000000}
                      aria-label={`Stock for ${p.name}`}
                      className="gd-admin-stock-input"
                      value={stockDrafts[p._id] ?? String(p.stock)}
                      disabled={savingStockId === p._id}
                      onChange={(e) =>
                        setStockDrafts((prev) => ({
                          ...prev,
                          [p._id]: e.target.value,
                        }))
                      }
                      onBlur={() => handleQuickStockSave(p)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.currentTarget.blur();
                        }
                      }}
                    />
                  </td>
                  <td>
                    <span
                      className={`gd-admin-status ${
                        p.shown
                          ? "gd-admin-status--delivered"
                          : "gd-admin-status--cancelled"
                      }`}
                    >
                      {p.shown ? "Shown" : "Hidden"}
                    </span>
                  </td>
                  <td>
                    <div className="gd-admin-row-actions">
                      <button
                        type="button"
                        className="gd-secondary gd-admin-btn-sm"
                        onClick={() => openEditModal(p)}
                      >
                        <Pencil aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        className="gd-secondary gd-admin-btn-sm gd-admin-btn-danger"
                        onClick={() => setConfirmDelete(p)}
                      >
                        <Trash2 aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing !== null && (
        <div
          className="gd-admin-modal-backdrop"
          onClick={() => !savingForm && !uploadingPhoto && setEditing(null)}
        >
          <div
            className="gd-admin-modal"
            role="dialog"
            aria-modal="true"
            aria-label={editing === "new" ? "Add new item" : "Edit product"}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="gd-admin-modal-head">
              <h2>{editing === "new" ? "Add new item" : `Edit ${editing.name}`}</h2>
              <button
                type="button"
                className="gd-icon-button"
                onClick={() => setEditing(null)}
                disabled={savingForm || uploadingPhoto}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            {formError && (
              <div className="gd-admin-alert gd-admin-alert--error" role="alert">
                <AlertCircle aria-hidden="true" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSaveProduct} className="gd-admin-form">
              <div className="gd-admin-form-grid">
                <label>
                  <span>Name *</span>
                  <input
                    required
                    minLength={2}
                    maxLength={120}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </label>

                <label>
                  <span>Category *</span>
                  <input
                    required
                    minLength={2}
                    maxLength={40}
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value })
                    }
                  />
                </label>

                <label>
                  <span>Pack size *</span>
                  <input
                    required
                    minLength={1}
                    maxLength={30}
                    value={form.packSize}
                    onChange={(e) =>
                      setForm({ ...form, packSize: e.target.value })
                    }
                  />
                </label>

                <label>
                  <span>Price (₹) *</span>
                  <input
                    type="number"
                    required
                    min={0}
                    max={1000000}
                    value={form.price}
                    onChange={(e) =>
                      setForm({ ...form, price: e.target.value })
                    }
                  />
                </label>

                <label>
                  <span>Discount (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={90}
                    value={form.discountPercent}
                    onChange={(e) =>
                      setForm({ ...form, discountPercent: e.target.value })
                    }
                  />
                </label>

                <label>
                  <span>Stock *</span>
                  <input
                    type="number"
                    required
                    min={0}
                    max={1000000}
                    value={form.stock}
                    onChange={(e) =>
                      setForm({ ...form, stock: e.target.value })
                    }
                  />
                </label>
              </div>

              <label>
                <span>Description</span>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                />
              </label>

              <div className="gd-admin-photo-row">
                <div className="gd-admin-thumb gd-admin-thumb--lg">
                  {photoPreview ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={photoPreview} alt="Product preview" />
                  ) : (
                    <span>No photo</span>
                  )}
                </div>
                <label className="gd-secondary gd-admin-upload-btn">
                  <Upload aria-hidden="true" />
                  <span>
                    {uploadingPhoto ? "Uploading…" : "Choose Photo (JPG/PNG/WebP, ≤2MB)"}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    hidden
                    disabled={uploadingPhoto}
                    onChange={(e) => handlePhotoSelected(e.target.files?.[0])}
                  />
                </label>
              </div>

              <label className="gd-admin-checkbox">
                <input
                  type="checkbox"
                  checked={form.shown}
                  onChange={(e) => setForm({ ...form, shown: e.target.checked })}
                />
                <span>Show in shop</span>
              </label>

              <div className="gd-admin-modal-actions">
                <button
                  type="button"
                  className="gd-secondary"
                  onClick={() => setEditing(null)}
                  disabled={savingForm || uploadingPhoto}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="gd-primary"
                  disabled={savingForm || uploadingPhoto}
                >
                  {savingForm ? "Saving…" : "Save"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div
          className="gd-admin-modal-backdrop"
          onClick={() => !deleting && setConfirmDelete(null)}
        >
          <div
            className="gd-admin-modal gd-admin-modal--sm"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h2>Delete {confirmDelete.name}?</h2>
            <p className="gd-admin-modal-text">
              This will permanently remove the product and its photo from Cloudinary.
            </p>
            <div className="gd-admin-modal-actions">
              <button
                type="button"
                className="gd-secondary"
                onClick={() => setConfirmDelete(null)}
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="gd-primary gd-admin-btn-danger-fill"
                onClick={handleConfirmDelete}
                disabled={deleting}
              >
                {deleting ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================
   3. CUSTOMERS VIEW (Section 8.3)
   ============================================================ */

export function CustomersView() {
  const [customers, setCustomers] = useState<AdminCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState<AdminCustomer | null>(null);
  const [resetResult, setResetResult] = useState<AdminReset2faResult | null>(
    null
  );

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminCustomers();
      setCustomers(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load customers."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) =>
      `${c.name ?? ""} ${c.email ?? ""} ${c.mobile ?? ""} ${c.status}`
        .toLowerCase()
        .includes(q)
    );
  }, [customers, query]);

  async function handleToggleBlock(customer: AdminCustomer) {
    const nextStatus = customer.status === "blocked" ? "active" : "blocked";
    setBusyId(customer._id);
    setError(null);
    try {
      const updated = await updateAdminCustomerStatus(customer._id, nextStatus);
      setCustomers((prev) =>
        prev.map((c) => (c._id === customer._id ? updated : c))
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update customer status."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmReset2fa() {
    if (!confirmReset) return;
    setBusyId(confirmReset._id);
    setError(null);
    try {
      const result = await resetAdminCustomer2fa(confirmReset._id);
      setConfirmReset(null);
      setResetResult(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to reset customer authenticator."
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="gd-admin-stack">
      <div className="gd-card gd-admin-toolbar">
        <label className="gd-search gd-admin-search">
          <Search aria-hidden="true" />
          <input
            type="search"
            placeholder="Search customers by name, email, or mobile..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>

        <div className="gd-admin-toolbar-actions">
          <button
            type="button"
            className="gd-secondary gd-admin-btn"
            onClick={loadCustomers}
            disabled={loading}
          >
            <RefreshCw aria-hidden="true" />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            className="gd-primary gd-admin-btn"
            onClick={() =>
              exportCsv("nutrigram-customers.csv", [
                ["Name", "Email", "Mobile", "Status", "Orders", "Total Spent (INR)"],
                ...filtered.map((c) => [
                  c.name ?? "",
                  c.email ?? "",
                  c.mobile ?? "",
                  c.status,
                  c.orderCount,
                  c.totalSpent,
                ]),
              ])
            }
          >
            <Download aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="gd-admin-alert gd-admin-alert--error" role="alert">
          <AlertCircle aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="gd-card gd-admin-empty">Loading customers…</div>
      ) : filtered.length === 0 ? (
        <div className="gd-card gd-admin-empty">
          No verified customers found.
        </div>
      ) : (
        <div className="gd-card gd-admin-table-wrap">
          <table className="gd-table gd-admin-table">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Contact</th>
                <th>Orders</th>
                <th>Total Spent</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c._id}>
                  <td>
                    <div className="gd-admin-cust-name">
                      <strong>{c.name || "Customer"}</strong>
                      {c.status === "blocked" && (
                        <span className="gd-admin-status gd-admin-status--cancelled">
                          blocked
                        </span>
                      )}
                    </div>
                  </td>
                  <td>{c.email || c.mobile || "—"}</td>
                  <td>{c.orderCount}</td>
                  <td>
                    <strong>{formatInr(c.totalSpent)}</strong>
                  </td>
                  <td>
                    <div className="gd-admin-row-actions">
                      <button
                        type="button"
                        className="gd-secondary gd-admin-btn-sm"
                        disabled={busyId === c._id}
                        onClick={() => handleToggleBlock(c)}
                      >
                        {c.status === "blocked" ? (
                          <>
                            <ShieldCheck aria-hidden="true" />
                            <span>Unblock</span>
                          </>
                        ) : (
                          <>
                            <Ban aria-hidden="true" />
                            <span>Block</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        className="gd-secondary gd-admin-btn-sm"
                        disabled={busyId === c._id}
                        onClick={() => setConfirmReset(c)}
                      >
                        <KeyRound aria-hidden="true" />
                        <span>Reset authenticator</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {confirmReset && (
        <div
          className="gd-admin-modal-backdrop"
          onClick={() => !busyId && setConfirmReset(null)}
        >
          <div
            className="gd-admin-modal gd-admin-modal--sm"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h2>Reset authenticator for {confirmReset.name || "customer"}?</h2>
            <p className="gd-admin-modal-text">
              Their old Google Authenticator code will stop working immediately.
              A new QR code will be shown once on this screen.
            </p>
            <div className="gd-admin-modal-actions">
              <button
                type="button"
                className="gd-secondary"
                onClick={() => setConfirmReset(null)}
                disabled={Boolean(busyId)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="gd-primary"
                onClick={handleConfirmReset2fa}
                disabled={Boolean(busyId)}
              >
                {busyId ? "Resetting…" : "Reset authenticator"}
              </button>
            </div>
          </div>
        </div>
      )}

      {resetResult && (
        <div
          className="gd-admin-modal-backdrop"
          onClick={() => setResetResult(null)}
        >
          <div
            className="gd-admin-modal gd-admin-modal--sm"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h2>New Authenticator QR (Shown Once)</h2>
            <p className="gd-admin-modal-text">
              Send this QR code privately to{" "}
              <strong>{resetResult.customer.name || "the customer"}</strong>. It
              will not be shown again after closing.
            </p>
            <div className="gd-admin-qr-box">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={resetResult.qrCodeDataUrl}
                alt="New customer Google Authenticator QR code"
              />
              <code>{resetResult.manualKey}</code>
            </div>
            <div className="gd-admin-modal-actions">
              {resetResult.whatsappUrl && (
                <a
                  href={resetResult.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="gd-secondary gd-admin-btn"
                >
                  <MessageCircle aria-hidden="true" />
                  <span>Open WhatsApp</span>
                  <ExternalLink aria-hidden="true" />
                </a>
              )}
              <button
                type="button"
                className="gd-primary"
                onClick={() => setResetResult(null)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================
   4. STORE VIEW (Section 8.4)
   ============================================================ */

export function StoreView() {
  const [settings, setSettings] = useState<StoreSettingsData>({ logo: null });
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchStoreSettings();
      setSettings(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load store settings."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  async function handleLogoUpload(file: File | undefined) {
    if (!file) return;
    const validationErr = validateImageFile(file);
    if (validationErr) {
      setError(validationErr);
      return;
    }
    setError(null);
    setSuccess(null);
    setUploading(true);
    try {
      const updated = await uploadAdminStoreLogo(file);
      setSettings(updated);
      window.dispatchEvent(
        new CustomEvent("nutrigram:store-logo-updated", {
          detail: updated.logo?.url ?? null,
        })
      );
      setSuccess("Store logo updated everywhere.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to upload store logo."
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleRemoveLogo() {
    setError(null);
    setSuccess(null);
    setUploading(true);
    try {
      const updated = await deleteAdminStoreLogo();
      setSettings(updated);
      window.dispatchEvent(
        new CustomEvent("nutrigram:store-logo-updated", {
          detail: updated.logo?.url ?? null,
        })
      );
      setSuccess("Restored default Nutrigram logo.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to remove store logo."
      );
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="gd-admin-stack">
      {error && (
        <div className="gd-admin-alert gd-admin-alert--error" role="alert">
          <AlertCircle aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="gd-admin-alert gd-admin-alert--ok" role="status">
          <CheckCircle2 aria-hidden="true" />
          <span>{success}</span>
        </div>
      )}

      <div className="gd-card gd-admin-store-card">
        <div className="gd-admin-store-preview">
          {loading ? (
            <span>Loading logo…</span>
          ) : settings.logo?.url ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={settings.logo.url} alt="Current Nutrigram store logo" />
          ) : (
            <div className="gd-admin-default-logo">
              <StoreIcon aria-hidden="true" />
              <span>Default Nutrigram Logo</span>
            </div>
          )}
        </div>

        <div className="gd-admin-store-copy">
          <h3>Store Logo</h3>
          <p>
            Upload a custom store logo (JPG, PNG, or WebP, up to 2 MB). It
            replaces the default logo across the storefront and removes the old
            image from Cloudinary.
          </p>

          <div className="gd-admin-toolbar-actions">
            <label className="gd-primary gd-admin-btn">
              <Upload aria-hidden="true" />
              <span>{uploading ? "Uploading…" : "Upload new logo"}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                disabled={uploading}
                onChange={(e) => handleLogoUpload(e.target.files?.[0])}
              />
            </label>

            {settings.logo?.url && (
              <button
                type="button"
                className="gd-secondary gd-admin-btn"
                onClick={handleRemoveLogo}
                disabled={uploading}
              >
                <Trash2 aria-hidden="true" />
                <span>Restore default</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

