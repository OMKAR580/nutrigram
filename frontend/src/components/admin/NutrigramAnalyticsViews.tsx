"use client";

import { useCallback, useEffect, useId, useMemo, useState, type CSSProperties } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Box,
  CircleDollarSign,
  Clock3,
  Download,
  RefreshCw,
  ShoppingBag,
  Users,
} from "lucide-react";
import {
  fetchAdminCustomers,
  fetchAdminOrders,
  fetchAdminProducts,
  type AdminCustomer,
  type AdminOrder,
} from "@/lib/api";
import type { Product } from "@/types/product";

export type AnalyticsPeriod = "7 days" | "30 days" | "90 days";

function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

function formatCompactInr(amount: number): string {
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(1)}L`;
  if (amount >= 1000) return `₹${(amount / 1000).toFixed(1)}k`;
  return `₹${Math.round(amount)}`;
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

function useAdminAnalyticsData() {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<AdminCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [o, p, c] = await Promise.all([
        fetchAdminOrders("all"),
        fetchAdminProducts(),
        fetchAdminCustomers(),
      ]);
      setOrders(o);
      setProducts(p);
      setCustomers(c);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load store analytics."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { orders, products, customers, loading, error, reload: load };
}

function filterOrdersByDays(orders: AdminOrder[], days: number): AdminOrder[] {
  const cutoff = Date.now() - days * 86400 * 1000;
  return orders.filter((o) => {
    const t = new Date(o.createdAt).getTime();
    return Number.isFinite(t) && t >= cutoff;
  });
}

function periodToDays(period: AnalyticsPeriod): number {
  if (period === "7 days") return 7;
  if (period === "90 days") return 90;
  return 30;
}

/* ============================================================
   1. MAIN BUSINESS DASHBOARD SECTION
   ============================================================ */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TIME_SLOTS = ["12 AM – 8 AM", "8 AM – 12 PM", "12 PM – 4 PM", "4 PM – 12 AM"];

export function BusinessDashboardView({
  onNavigate,
}: {
  onNavigate: (view: "orders" | "inventory" | "customers" | "trends" | "metrics") => void;
}) {
  const { orders, products, customers, loading, error, reload } =
    useAdminAnalyticsData();
  const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);
  const [hoveredCell, setHoveredCell] = useState<{ r: number; c: number } | null>(
    null
  );
  const [hoveredCat, setHoveredCat] = useState<number | null>(null);

  const summary = useMemo(() => {
    const activeOrders = orders.filter((o) => o.status !== "cancelled");
    const delivered = orders.filter((o) => o.status === "delivered");
    const revenue = activeOrders.reduce((s, o) => s + o.total, 0);
    const unitsSold = activeOrders.reduce(
      (s, o) => s + o.items.reduce((acc, i) => acc + i.quantity, 0),
      0
    );
    const avgOrder = activeOrders.length > 0 ? revenue / activeOrders.length : 0;
    const score =
      orders.length > 0
        ? Math.min(
            100,
            Math.max(
              20,
              Math.round(
                ((delivered.length + activeOrders.length * 0.5) /
                  Math.max(1, orders.length * 1.5)) *
                  100
              )
            )
          )
        : 86;

    const monthly = MONTHS.map((label, mIdx) => {
      const monthOrders = activeOrders.filter((o) => {
        const d = new Date(o.createdAt);
        return !Number.isNaN(d.getTime()) && d.getMonth() === mIdx;
      });
      return {
        label,
        revenue: monthOrders.reduce((s, o) => s + o.total, 0),
        count: monthOrders.length,
      };
    });

    const heatmap = TIME_SLOTS.map(() => WEEKDAYS.map(() => 0));
    for (const o of orders) {
      const d = new Date(o.createdAt);
      if (Number.isNaN(d.getTime())) continue;
      const dayIdx = (d.getDay() + 6) % 7; // Mon=0..Sun=6
      const hr = d.getHours();
      const slotIdx = hr < 8 ? 0 : hr < 12 ? 1 : hr < 16 ? 2 : 3;
      heatmap[slotIdx][dayIdx] += 1;
    }

    const catMap = new Map<string, number>();
    for (const p of products) {
      catMap.set(p.category, (catMap.get(p.category) ?? 0) + 1);
    }
    const totalProds = Math.max(1, products.length);
    const topCats = Array.from(catMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name, count]) => ({
        name,
        count,
        pct: Math.round((count / totalProds) * 100),
      }));

    return {
      revenue,
      activeOrderCount: activeOrders.length,
      unitsSold,
      avgOrder,
      customerCount: customers.length,
      score,
      monthly,
      heatmap,
      topCats,
      lowStockCount: products.filter((p) => p.stock <= 5).length,
    };
  }, [orders, products, customers]);

  const maxMonthlyRev = Math.max(1000, ...summary.monthly.map((m) => m.revenue));
  const avgMonthlyRev =
    summary.monthly.reduce((s, m) => s + m.revenue, 0) / 12;
  const maxHeat = Math.max(1, ...summary.heatmap.flat());

  return (
    <div className="gd-admin-stack">
      <div className="gd-card gd-admin-toolbar">
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span className="gd-admin-status gd-admin-status--delivered">
            Live Store Data
          </span>
          <small style={{ color: "var(--gd-muted)" }}>
            {summary.lowStockCount} low-stock items · {summary.customerCount} verified customers
          </small>
        </div>

        <div className="gd-admin-toolbar-actions">
          <button
            type="button"
            className="gd-secondary gd-admin-btn"
            onClick={() => onNavigate("trends")}
          >
            <span>View Trends</span>
            <ArrowUpRight aria-hidden="true" />
          </button>
          <button
            type="button"
            className="gd-secondary gd-admin-btn"
            onClick={() => onNavigate("metrics")}
          >
            <span>View Metrics</span>
            <ArrowRight aria-hidden="true" />
          </button>
          <button
            type="button"
            className="gd-secondary gd-admin-btn"
            onClick={reload}
            disabled={loading}
          >
            <RefreshCw aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            className="gd-primary gd-admin-btn"
            onClick={() =>
              exportCsv("nutrigram-dashboard-summary.csv", [
                ["Metric", "Value"],
                ["Active Revenue (INR)", summary.revenue],
                ["Active Orders", summary.activeOrderCount],
                ["Units Sold", summary.unitsSold],
                ["Verified Customers", summary.customerCount],
                ["Average Order Value (INR)", Math.round(summary.avgOrder)],
                ["Fulfillment Score", `${summary.score}/100`],
              ])
            }
          >
            <Download aria-hidden="true" />
            <span>Export</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="gd-admin-alert gd-admin-alert--error" role="alert">
          <span>{error}</span>
        </div>
      )}

      {/* Top 4 Growth KPI Cards */}
      <div className="gd-admin-kpis">
        <div className="gd-metric" data-tone="teal">
          <div className="gd-metric-head">
            <span>Active Sales</span>
            <span className="gd-metric-icon" aria-hidden="true">
              <CircleDollarSign />
            </span>
          </div>
          <strong className="gd-metric-value">{formatInr(summary.revenue)}</strong>
          <div className="gd-metric-caption">
            <span>{summary.activeOrderCount} active orders</span>
          </div>
        </div>

        <div className="gd-metric">
          <div className="gd-metric-head">
            <span>Avg Order Value</span>
            <span className="gd-metric-icon" aria-hidden="true">
              <ShoppingBag />
            </span>
          </div>
          <strong className="gd-metric-value">{formatInr(summary.avgOrder)}</strong>
          <div className="gd-metric-caption">
            <span>per customer checkout</span>
          </div>
        </div>

        <div className="gd-metric">
          <div className="gd-metric-head">
            <span>Units Sold</span>
            <span className="gd-metric-icon" aria-hidden="true">
              <Box />
            </span>
          </div>
          <strong className="gd-metric-value">{summary.unitsSold}</strong>
          <div className="gd-metric-caption">
            <span>across {products.length} products</span>
          </div>
        </div>

        <div className="gd-metric">
          <div className="gd-metric-head">
            <span>Verified Customers</span>
            <span className="gd-metric-icon" aria-hidden="true">
              <Users />
            </span>
          </div>
          <strong className="gd-metric-value">{summary.customerCount}</strong>
          <div className="gd-metric-caption">
            <span>TOTP-verified accounts</span>
          </div>
        </div>
      </div>

      {/* Sales Performance Gauge */}
      <section className="gd-panel gd-dash-gauge-card">
        <div className="gd-panel-head">
          <div>
            <h2>Sales performance</h2>
            <p>Fulfillment & active order health score</p>
          </div>
          <button
            type="button"
            className="gd-secondary gd-admin-btn-sm"
            onClick={() => onNavigate("orders")}
          >
            <span>Open orders</span>
            <ArrowRight aria-hidden="true" />
          </button>
        </div>

        <div className="gd-dash-gauge-row">
          <div className="gd-dash-gauge-svg-wrap">
            <svg viewBox="0 0 220 125" className="gd-dash-gauge-svg" aria-hidden="true">
              <path
                d="M 22 108 A 88 88 0 0 1 198 108"
                fill="none"
                stroke="var(--gd-track)"
                strokeWidth="14"
                strokeLinecap="round"
              />
              <path
                d="M 22 108 A 88 88 0 0 1 198 108"
                fill="none"
                stroke="var(--gd-teal)"
                strokeWidth="14"
                strokeLinecap="round"
                pathLength={100}
                strokeDasharray={`${summary.score} 100`}
              />
            </svg>
            <div className="gd-dash-gauge-score">
              <strong>{summary.score}</strong>
              <span>of 100 points</span>
            </div>
          </div>

          <div className="gd-dash-gauge-copy">
            <h3>
              {summary.score >= 75
                ? "Healthy fulfillment pace"
                : "Pending orders need review"}
            </h3>
            <p>
              {summary.activeOrderCount} active orders generating{" "}
              {formatInr(summary.revenue)}. Keep pending WhatsApp confirmations
              moving to raise your score.
            </p>
          </div>
        </div>
      </section>

      {/* Monthly Revenue Bar Chart */}
      <section className="gd-panel">
        <div className="gd-panel-head">
          <div>
            <h2>Revenue by month</h2>
            <p>
              {formatInr(summary.revenue)} total · avg {formatCompactInr(avgMonthlyRev)}/mo
            </p>
          </div>
          {hoveredMonth !== null && (
            <span className="gd-chart-readout">
              {summary.monthly[hoveredMonth].label}:{" "}
              {formatInr(summary.monthly[hoveredMonth].revenue)} (
              {summary.monthly[hoveredMonth].count} orders)
            </span>
          )}
        </div>

        <div
          className="gd-stack-plot"
          style={{ "--gd-series-count": 12 } as CSSProperties}
          onMouseLeave={() => setHoveredMonth(null)}
        >
          {summary.monthly.map((m, idx) => {
            const pct = Math.max(4, Math.round((m.revenue / maxMonthlyRev) * 100));
            return (
              <button
                type="button"
                key={m.label}
                className="gd-stack-column"
                aria-label={`${m.label}: ${formatInr(m.revenue)}, ${m.count} orders`}
                aria-pressed={hoveredMonth === idx}
                onMouseEnter={() => setHoveredMonth(idx)}
                onFocus={() => setHoveredMonth(idx)}
                onClick={() => setHoveredMonth(idx)}
              >
                <span className="gd-stack-track" aria-hidden="true">
                  <span className="gd-stack-bar" style={{ height: `${pct}%` }}>
                    <i data-tone={m.revenue > 0 ? "teal" : "ink"} style={{ flexGrow: 1 }} />
                  </span>
                </span>
                <span className="gd-stack-label" aria-hidden="true">
                  {m.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Orders by Time Heatmap + Interactive Catalogue Donut */}
      <div className="gd-analytics-grid">
        <section className="gd-panel">
          <div className="gd-panel-head">
            <div>
              <h2>Orders by time</h2>
              <p>Peak customer ordering windows across the week</p>
            </div>
            <div className="gd-dash-heat-legend" aria-hidden="true">
              <span>0</span>
              {[0.12, 0.32, 0.55, 0.78, 1].map((op, i) => (
                <i
                  key={i}
                  style={{
                    backgroundColor: `color-mix(in srgb, var(--gd-teal) ${Math.round(
                      op * 100
                    )}%, var(--gd-inner))`,
                  }}
                />
              ))}
              <span>{maxHeat}+</span>
            </div>
          </div>

          <div
            className="gd-dash-heatmap"
            onMouseLeave={() => setHoveredCell(null)}
          >
            <div className="gd-dash-heat-head">
              <span />
              {WEEKDAYS.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
            {TIME_SLOTS.map((slot, r) => (
              <div key={slot} className="gd-dash-heat-row">
                <span className="gd-dash-heat-label">{slot}</span>
                {WEEKDAYS.map((day, c) => {
                  const val = summary.heatmap[r][c];
                  const intensity = val === 0 ? 0.08 : 0.22 + (val / maxHeat) * 0.78;
                  const isActive =
                    hoveredCell?.r === r && hoveredCell?.c === c;
                  return (
                    <div key={`${slot}-${day}`} className="gd-dash-heat-cell-wrap">
                      {isActive && (
                        <div className="gd-dash-heat-tooltip" role="status">
                          <strong>{val} {val === 1 ? "order" : "orders"}</strong>
                          <span>
                            {day}, {slot}
                          </span>
                        </div>
                      )}
                      <button
                        type="button"
                        className={`gd-dash-heat-cell${isActive ? " is-active" : ""}`}
                        aria-label={`${day} ${slot}: ${val} orders`}
                        style={{
                          backgroundColor: `color-mix(in srgb, var(--gd-teal) ${Math.round(
                            intensity * 100
                          )}%, var(--gd-inner))`,
                        }}
                        onMouseEnter={() => setHoveredCell({ r, c })}
                        onFocus={() => setHoveredCell({ r, c })}
                      />
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </section>

        <section className="gd-panel">
          <div className="gd-panel-head">
            <div>
              <h2>Catalogue mix</h2>
              <p>{products.length} products across categories</p>
            </div>
          </div>

          {summary.topCats.length === 0 ? (
            <p className="gd-empty">Add products in Inventory to see category mix.</p>
          ) : (
            <div className="gd-dash-donut-wrap" onMouseLeave={() => setHoveredCat(null)}>
              <div className="gd-device-list" style={{ flex: "1 1 160px" }}>
                {summary.topCats.map((cat, idx) => {
                  const tones = ["teal", "coral", "ochre"] as const;
                  const tone = tones[idx % tones.length];
                  const muted = hoveredCat !== null && hoveredCat !== idx;
                  return (
                    <button
                      type="button"
                      key={cat.name}
                      aria-pressed={hoveredCat === idx}
                      style={{ opacity: muted ? 0.38 : 1, transition: "opacity 0.2s ease" }}
                      onMouseEnter={() => setHoveredCat(idx)}
                      onFocus={() => setHoveredCat(idx)}
                      onClick={() => onNavigate("inventory")}
                    >
                      <span>
                        <i data-tone={tone} aria-hidden="true" />
                        {cat.name}
                      </span>
                      <span className="gd-mix-track" aria-hidden="true">
                        <i
                          className="gd-fill"
                          data-tone={tone}
                          style={{ width: `${cat.pct}%` }}
                        />
                      </span>
                      <strong>{cat.count}</strong>
                    </button>
                  );
                })}
              </div>

              <div className="gd-device-ring" style={{ inlineSize: 138 }}>
                <svg viewBox="0 0 124 124" aria-hidden="true">
                  <circle cx="62" cy="62" r="47" fill="none" stroke="var(--gd-track)" strokeWidth="14" />
                  <g transform="rotate(-90 62 62)">
                    {summary.topCats.map((cat, idx) => {
                      const tones = ["teal", "coral", "ochre"] as const;
                      const offset = -summary.topCats
                        .slice(0, idx)
                        .reduce((sum, item) => sum + item.pct, 0);
                      return (
                        <circle
                          key={cat.name}
                          cx="62"
                          cy="62"
                          r="47"
                          pathLength={100}
                          fill="none"
                          strokeWidth="14"
                          data-tone={tones[idx % tones.length]}
                          className="gd-device-segment"
                          data-muted={hoveredCat !== null && hoveredCat !== idx}
                          strokeDasharray={`${Math.max(0, cat.pct - 1.5)} 100`}
                          strokeDashoffset={offset}
                          style={{ cursor: "pointer" }}
                          onMouseEnter={() => setHoveredCat(idx)}
                        />
                      );
                    })}
                  </g>
                </svg>
                <div className="gd-device-total">
                  <strong>
                    {hoveredCat !== null
                      ? `${summary.topCats[hoveredCat]?.pct ?? 0}%`
                      : `${summary.topCats[0]?.pct ?? 0}%`}
                  </strong>
                  <span>
                    {hoveredCat !== null
                      ? summary.topCats[hoveredCat]?.name
                      : summary.topCats[0]?.name}
                  </span>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/* ============================================================
   2. SEPARATE TRENDS SECTION (from GlassyDashboard prompt)
   ============================================================ */

export function TrendsView({ period }: { period: AnalyticsPeriod }) {
  const { orders, loading, error, reload } = useAdminAnalyticsData();
  const fillId = `ng-trend-fill-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [activeBucket, setActiveBucket] = useState<number | null>(null);

  const days = periodToDays(period);
  const scopedOrders = useMemo(() => filterOrdersByDays(orders, days), [orders, days]);

  const series = useMemo(() => {
    const bucketCount = 7;
    const now = Date.now();
    const spanMs = days * 86400 * 1000;
    const stepMs = spanMs / bucketCount;

    const buckets = Array.from({ length: bucketCount }, (_, idx) => {
      const end = new Date(now - (bucketCount - 1 - idx) * stepMs);
      const label = end.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
      });
      return { label, revenue: 0, cancelled: 0 };
    });

    for (const o of scopedOrders) {
      const t = new Date(o.createdAt).getTime();
      const idx = Math.min(
        bucketCount - 1,
        Math.max(0, Math.floor((t - (now - spanMs)) / stepMs))
      );
      if (o.status === "cancelled") {
        buckets[idx].cancelled += o.total;
      } else {
        buckets[idx].revenue += o.total;
      }
    }
    return buckets;
  }, [scopedOrders, days]);

  const revenueTotal = series.reduce((s, b) => s + b.revenue, 0);
  const cancelledTotal = series.reduce((s, b) => s + b.cancelled, 0);
  const deliveredTotal = scopedOrders
    .filter((o) => o.status === "delivered")
    .reduce((s, o) => s + o.total, 0);
  const netMargin =
    revenueTotal + cancelledTotal > 0
      ? (revenueTotal / (revenueTotal + cancelledTotal)) * 100
      : 100;

  const plotHeight = 204;
  const width = 600;
  const maxVal = Math.max(
    1000,
    ...series.map((b) => Math.max(b.revenue, b.cancelled))
  );
  const points = (vals: number[]) =>
    vals.map((v, i) => [
      (i * width) / Math.max(1, vals.length - 1),
      plotHeight - (v / maxVal) * plotHeight,
    ]);
  const revPts = points(series.map((b) => b.revenue));
  const canPts = points(series.map((b) => b.cancelled));
  const toPath = (pts: number[][]) =>
    pts.reduce((p, [x, y], i) => {
      if (i === 0) return `M ${x} ${y}`;
      const [px, py] = pts[i - 1];
      const mx = (x + px) / 2;
      return `${p} C ${mx} ${py}, ${mx} ${y}, ${x} ${y}`;
    }, "");

  const revPath = toPath(revPts);

  return (
    <div className="gd-analytics">
      {error && (
        <div className="gd-admin-alert gd-admin-alert--error" role="alert">
          <span>{error}</span>
        </div>
      )}

      <div className="gd-metric-grid">
        <article className="gd-metric" data-tone="teal">
          <div className="gd-metric-head">
            <span>Active Revenue</span>
            <span className="gd-metric-icon" aria-hidden="true">
              <CircleDollarSign />
            </span>
          </div>
          <strong className="gd-metric-value">{formatCompactInr(revenueTotal)}</strong>
          <div className="gd-metric-caption">
            <span>in last {period}</span>
          </div>
        </article>

        <article className="gd-metric">
          <div className="gd-metric-head">
            <span>Delivered Value</span>
            <span className="gd-metric-icon" aria-hidden="true">
              <Box />
            </span>
          </div>
          <strong className="gd-metric-value">{formatCompactInr(deliveredTotal)}</strong>
          <div className="gd-metric-caption">
            <span>completed orders</span>
          </div>
        </article>

        <article className="gd-metric">
          <div className="gd-metric-head">
            <span>Cancelled Value</span>
            <span className="gd-metric-icon" aria-hidden="true">
              <ArrowDownRight />
            </span>
          </div>
          <strong className="gd-metric-value">{formatCompactInr(cancelledTotal)}</strong>
          <div className="gd-metric-caption">
            <span>returned to stock</span>
          </div>
        </article>

        <article className="gd-metric">
          <div className="gd-metric-head">
            <span>Retention Rate</span>
            <span className="gd-metric-icon" aria-hidden="true">
              <CircleDollarSign />
            </span>
          </div>
          <strong className="gd-metric-value">{netMargin.toFixed(1)}%</strong>
          <div className="gd-metric-caption">
            <span>non-cancelled share</span>
          </div>
        </article>
      </div>

      <section className="gd-panel">
        <div className="gd-panel-head">
          <div>
            <h2>Revenue vs cancelled orders</h2>
            <p>Track revenue momentum across {period}</p>
          </div>
          <div className="gd-admin-toolbar-actions">
            <button
              type="button"
              className="gd-secondary gd-admin-btn-sm"
              onClick={reload}
              disabled={loading}
            >
              <RefreshCw aria-hidden="true" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              className="gd-primary gd-admin-btn-sm"
              onClick={() =>
                exportCsv(`nutrigram-trends-${period.replace(" ", "-")}.csv`, [
                  ["Period", "Active Revenue (INR)", "Cancelled Value (INR)"],
                  ...series.map((b) => [b.label, b.revenue, b.cancelled]),
                ])
              }
            >
              <Download aria-hidden="true" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        <figure className="gd-revenue-chart">
          <div className="gd-revenue-main">
            <div className="gd-chart-y" aria-hidden="true">
              <span>{formatCompactInr(maxVal)}</span>
              <span>{formatCompactInr(maxVal * 0.5)}</span>
              <span>0</span>
            </div>
            <div
              className="gd-line-plot"
              onMouseLeave={() => setActiveBucket(null)}
            >
              <svg viewBox={`0 0 ${width} ${plotHeight}`} preserveAspectRatio="none">
                <defs>
                  <linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0" stopColor="var(--gd-coral)" stopOpacity=".28" />
                    <stop offset="1" stopColor="var(--gd-coral)" stopOpacity=".02" />
                  </linearGradient>
                </defs>
                <line className="gd-grid-line" x1="0" x2={width} y1="0" y2="0" />
                <line className="gd-grid-line" x1="0" x2={width} y1={plotHeight / 2} y2={plotHeight / 2} />
                <line className="gd-grid-line" x1="0" x2={width} y1={plotHeight} y2={plotHeight} />
                <path d={`${revPath} L ${width} ${plotHeight} H 0 Z`} fill={`url(#${fillId})`} />
                <path className="gd-chart-path" data-tone="coral" d={revPath} />
                <path className="gd-chart-path" data-tone="ink" d={toPath(canPts)} />
              </svg>
              <div className="gd-chart-zones">
                {series.map((b, i) => (
                  <button
                    type="button"
                    key={b.label}
                    aria-label={`${b.label}: ${formatInr(b.revenue)}`}
                    onMouseEnter={() => setActiveBucket(i)}
                    onFocus={() => setActiveBucket(i)}
                  />
                ))}
              </div>
              {activeBucket !== null && (
                <div
                  className="gd-line-tooltip"
                  style={
                    {
                      "--gd-tooltip-x": `${(activeBucket / (series.length - 1)) * 100}%`,
                    } as CSSProperties
                  }
                >
                  <strong>{series[activeBucket].label}</strong>
                  <span>
                    Revenue <b>{formatInr(series[activeBucket].revenue)}</b>
                  </span>
                  <span>
                    Cancelled <b>{formatInr(series[activeBucket].cancelled)}</b>
                  </span>
                </div>
              )}
            </div>
          </div>
          <div className="gd-chart-axis" aria-hidden="true">
            {series.map((b) => (
              <span key={b.label}>{b.label}</span>
            ))}
          </div>
        </figure>
      </section>

      <section className="gd-panel gd-statement">
        <div className="gd-approval-content">
          <span className="gd-list-icon">
            <Clock3 aria-hidden="true" />
          </span>
          <div>
            <strong>Reporting snapshot</strong>
            <small>
              {period} · {series[0]?.label} to {series[series.length - 1]?.label}
            </small>
          </div>
        </div>
      </section>

      <SeasonalityRadarPanel orders={orders} />
    </div>
  );
}

function SeasonalityRadarPanel({ orders }: { orders: AdminOrder[] }) {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);

  const monthlyTotals = useMemo(() => {
    const totals = Array.from({ length: 12 }, () => 0);
    const counts = Array.from({ length: 12 }, () => 0);
    for (const o of orders) {
      if (o.status === "cancelled") continue;
      const d = new Date(o.createdAt);
      if (Number.isNaN(d.getTime()) || d.getFullYear() !== selectedYear) continue;
      totals[d.getMonth()] += o.total;
      counts[d.getMonth()] += 1;
    }
    return totals.map((rev, i) => ({
      month: MONTHS[i],
      revenue: rev,
      orders: counts[i],
    }));
  }, [orders, selectedYear]);

  const yearTotal = monthlyTotals.reduce((s, m) => s + m.revenue, 0);
  const yearOrders = monthlyTotals.reduce((s, m) => s + m.orders, 0);
  const monthlyAvg = yearTotal / 12;
  const maxMonthRev = Math.max(1000, ...monthlyTotals.map((m) => m.revenue));

  const cx = 150;
  const cy = 150;
  const maxR = 104;
  const minR = 26;

  const pts = monthlyTotals.map((m, i) => {
    const angle = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const ratio = m.revenue > 0 ? m.revenue / maxMonthRev : 0.12;
    const r = minR + ratio * (maxR - minR);
    return {
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
      lx: cx + Math.cos(angle) * (maxR + 22),
      ly: cy + Math.sin(angle) * (maxR + 22),
      ...m,
    };
  });

  const closedSpline = useMemo(() => {
    if (pts.length < 3) return "";
    const n = pts.length;
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < n; i += 1) {
      const p0 = pts[(i - 1 + n) % n];
      const p1 = pts[i];
      const p2 = pts[(i + 1) % n];
      const p3 = pts[(i + 2) % n];
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;
      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return `${d} Z`;
  }, [pts]);

  const activePt = hoveredMonth !== null ? pts[hoveredMonth] : null;

  return (
    <section className="gd-panel">
      <div className="gd-panel-head">
        <div>
          <h2>Seasonality</h2>
          <p>Monthly demand curve across the year</p>
        </div>
        <div className="gd-period" role="group" aria-label="Select year">
          {[currentYear, currentYear - 1].map((yr) => (
            <button
              key={yr}
              type="button"
              aria-pressed={selectedYear === yr}
              onClick={() => setSelectedYear(yr)}
            >
              {yr}
            </button>
          ))}
        </div>
      </div>

      <div className="gd-radar-wrap" onMouseLeave={() => setHoveredMonth(null)}>
        <svg viewBox="0 0 300 300" className="gd-radar-svg">
          {[0.25, 0.5, 0.75, 1].map((ring) => (
            <circle
              key={ring}
              cx={cx}
              cy={cy}
              r={minR + ring * (maxR - minR)}
              fill="none"
              stroke="var(--gd-line)"
            />
          ))}
          {pts.map((p, idx) => (
            <g key={p.month}>
              <line
                x1={cx}
                y1={cy}
                x2={cx + Math.cos((idx / 12) * Math.PI * 2 - Math.PI / 2) * maxR}
                y2={cy + Math.sin((idx / 12) * Math.PI * 2 - Math.PI / 2) * maxR}
                stroke="var(--gd-line)"
              />
              <text
                x={p.lx}
                y={p.ly}
                textAnchor="middle"
                dominantBaseline="central"
                className="gd-radar-label"
              >
                {p.month}
              </text>
            </g>
          ))}
          <path
            d={closedSpline}
            fill="color-mix(in srgb, var(--gd-teal) 10%, transparent)"
            stroke="var(--gd-teal)"
            strokeWidth="2.4"
          />
          {pts.map((p, idx) => (
            <circle
              key={`hit-${p.month}`}
              cx={p.x}
              cy={p.y}
              r={hoveredMonth === idx ? 5.5 : 10}
              fill={hoveredMonth === idx ? "var(--gd-teal)" : "transparent"}
              stroke={hoveredMonth === idx ? "#fff" : "none"}
              strokeWidth="2"
              style={{ cursor: "pointer" }}
              onMouseEnter={() => setHoveredMonth(idx)}
            />
          ))}
        </svg>

        {activePt && (
          <div
            className="gd-radar-tooltip"
            style={{
              left: `${(activePt.x / 300) * 100}%`,
              top: `${(activePt.y / 300) * 100}%`,
            }}
          >
            <strong>
              {activePt.month} {selectedYear}
            </strong>
            <span>
              <i aria-hidden="true" /> Sales {formatInr(activePt.revenue)} ({activePt.orders}{" "}
              orders)
            </span>
          </div>
        )}
      </div>

      <div className="gd-radar-footer">
        <div>
          <span>Monthly avg</span>
          <strong>{formatInr(monthlyAvg)}</strong>
        </div>
        <div>
          <span>Year total</span>
          <strong>
            {formatInr(yearTotal)} · {yearOrders} orders
          </strong>
        </div>
      </div>
    </section>
  );
}

/* ============================================================
   3. SEPARATE METRICS SECTION (from GlassyDashboard prompt)
   ============================================================ */

export function MetricsView({ period }: { period: AnalyticsPeriod }) {
  const { orders, products, loading, error, reload } = useAdminAnalyticsData();
  const [activeStatus, setActiveStatus] = useState<string | null>(null);

  const days = periodToDays(period);
  const scopedOrders = useMemo(() => filterOrdersByDays(orders, days), [orders, days]);

  const metrics = useMemo(() => {
    const counts = {
      pending: 0,
      confirmed: 0,
      delivered: 0,
      cancelled: 0,
    };
    let units = 0;
    let revenue = 0;

    for (const o of scopedOrders) {
      counts[o.status] += 1;
      if (o.status !== "cancelled") {
        revenue += o.total;
        units += o.items.reduce((s, i) => s + i.quantity, 0);
      }
    }

    const total = Math.max(1, scopedOrders.length);
    const statusMix = [
      { label: "Delivered", count: counts.delivered, pct: Math.round((counts.delivered / total) * 100), tone: "teal" as const },
      { label: "Confirmed", count: counts.confirmed, pct: Math.round((counts.confirmed / total) * 100), tone: "ink" as const },
      { label: "Pending", count: counts.pending, pct: Math.round((counts.pending / total) * 100), tone: "ochre" as const },
      { label: "Cancelled", count: counts.cancelled, pct: Math.round((counts.cancelled / total) * 100), tone: "coral" as const },
    ];

    const productSales = new Map<string, { name: string; qty: number; rev: number }>();
    for (const o of scopedOrders) {
      if (o.status === "cancelled") continue;
      for (const item of o.items) {
        const cur = productSales.get(item.name) ?? { name: item.name, qty: 0, rev: 0 };
        cur.qty += item.quantity;
        cur.rev += item.lineTotal;
        productSales.set(item.name, cur);
      }
    }
    const topProducts = Array.from(productSales.values())
      .sort((a, b) => b.rev - a.rev)
      .slice(0, 6);

    return {
      revenue,
      orderCount: scopedOrders.length,
      units,
      cancelled: counts.cancelled,
      statusMix,
      topProducts,
    };
  }, [scopedOrders]);

  return (
    <div className="gd-analytics">
      {error && (
        <div className="gd-admin-alert gd-admin-alert--error" role="alert">
          <span>{error}</span>
        </div>
      )}

      <div className="gd-metric-grid">
        <article className="gd-metric" data-tone="teal">
          <div className="gd-metric-head">
            <span>Revenue</span>
            <span className="gd-metric-icon" aria-hidden="true">
              <CircleDollarSign />
            </span>
          </div>
          <strong className="gd-metric-value">{formatCompactInr(metrics.revenue)}</strong>
          <div className="gd-metric-caption">
            <span>last {period}</span>
          </div>
        </article>

        <article className="gd-metric">
          <div className="gd-metric-head">
            <span>Orders</span>
            <span className="gd-metric-icon" aria-hidden="true">
              <ShoppingBag />
            </span>
          </div>
          <strong className="gd-metric-value">{metrics.orderCount}</strong>
          <div className="gd-metric-caption">
            <span>total placed</span>
          </div>
        </article>

        <article className="gd-metric">
          <div className="gd-metric-head">
            <span>Packs Sold</span>
            <span className="gd-metric-icon" aria-hidden="true">
              <Box />
            </span>
          </div>
          <strong className="gd-metric-value">{metrics.units}</strong>
          <div className="gd-metric-caption">
            <span>across {products.length} items</span>
          </div>
        </article>

        <article className="gd-metric">
          <div className="gd-metric-head">
            <span>Cancelled</span>
            <span className="gd-metric-icon" aria-hidden="true">
              <ArrowDownRight />
            </span>
          </div>
          <strong className="gd-metric-value">{metrics.cancelled}</strong>
          <div className="gd-metric-caption">
            <span>in {period}</span>
          </div>
        </article>
      </div>

      <div className="gd-analytics-grid">
        <section className="gd-panel">
          <div className="gd-panel-head">
            <div>
              <h2>Top selling products</h2>
              <p>Ranked by revenue in the last {period}</p>
            </div>
            <button
              type="button"
              className="gd-secondary gd-admin-btn-sm"
              onClick={reload}
              disabled={loading}
            >
              <RefreshCw aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>

          {metrics.topProducts.length === 0 ? (
            <p className="gd-empty">No product sales recorded in this period yet.</p>
          ) : (
            <div className="gd-table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Packs Sold</th>
                    <th>Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.topProducts.map((tp) => (
                    <tr key={tp.name}>
                      <td>{tp.name}</td>
                      <td>{tp.qty}</td>
                      <td>
                        <strong>{formatInr(tp.rev)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="gd-panel">
          <div className="gd-panel-head">
            <div>
              <h2>Orders by status</h2>
              <p>Distribution in {period}</p>
            </div>
          </div>

          <div className="gd-device-list" style={{ marginTop: 10 }}>
            {metrics.statusMix.map((st) => (
              <button
                type="button"
                key={st.label}
                aria-pressed={activeStatus === st.label}
                onClick={() =>
                  setActiveStatus((prev) => (prev === st.label ? null : st.label))
                }
              >
                <span>
                  <i data-tone={st.tone} aria-hidden="true" />
                  {st.label}
                </span>
                <span className="gd-mix-track" aria-hidden="true">
                  <i
                    className="gd-fill"
                    data-tone={st.tone}
                    style={{ width: `${st.pct}%` }}
                  />
                </span>
                <strong>{st.count}</strong>
              </button>
            ))}
          </div>
        </section>
      </div>

      <SalesByCategoryTreemap orders={orders} products={products} />
    </div>
  );
}

const TILE_COLORS = [
  { bg: "#1f6f5b", ink: "#ffffff" },
  { bg: "#26432f", ink: "#ffffff" },
  { bg: "#d99b38", ink: "#1c2a20" },
  { bg: "#a43c27", ink: "#ffffff" },
  { bg: "#4f7c5a", ink: "#ffffff" },
  { bg: "#5d5a52", ink: "#ffffff" },
];

function SalesByCategoryTreemap({
  orders,
  products,
}: {
  orders: AdminOrder[];
  products: Product[];
}) {
  const [hoveredTile, setHoveredTile] = useState<string | null>(null);

  const stats = useMemo(() => {
    const productCatMap = new Map<string, string>();
    for (const p of products) {
      productCatMap.set(p._id, p.category);
      productCatMap.set(p.name.toLowerCase(), p.category);
    }

    const now = Date.now();
    const weekAgo = now - 7 * 86400 * 1000;
    const monthAgo = now - 30 * 86400 * 1000;
    const yearAgo = now - 365 * 86400 * 1000;

    let weekly = 0;
    let monthly = 0;
    let yearly = 0;
    let totalUnits = 0;

    const catStats = new Map<string, { units: number; revenue: number }>();
    for (const p of products) {
      if (!catStats.has(p.category)) {
        catStats.set(p.category, { units: 0, revenue: 0 });
      }
    }

    for (const o of orders) {
      if (o.status === "cancelled") continue;
      const t = new Date(o.createdAt).getTime();
      if (t >= weekAgo) weekly += o.total;
      if (t >= monthAgo) monthly += o.total;
      if (t >= yearAgo) yearly += o.total;

      for (const item of o.items) {
        const cat =
          productCatMap.get(item.product) ??
          productCatMap.get(item.name.toLowerCase()) ??
          "General";
        const cur = catStats.get(cat) ?? { units: 0, revenue: 0 };
        cur.units += item.quantity;
        cur.revenue += item.lineTotal;
        catStats.set(cat, cur);
        totalUnits += item.quantity;
      }
    }

    const tiles = Array.from(catStats.entries())
      .map(([name, val]) => ({
        name,
        units: val.units,
        revenue: val.revenue,
        share:
          totalUnits > 0
            ? Number(((val.units / totalUnits) * 100).toFixed(1))
            : Math.round(100 / Math.max(1, catStats.size)),
      }))
      .sort((a, b) => b.units - a.units || b.revenue - a.revenue);

    return { weekly, monthly, yearly, tiles };
  }, [orders, products]);

  return (
    <section className="gd-panel">
      <div className="gd-panel-head">
        <div>
          <h2>Sales by category</h2>
          <p>Which product categories sell the most</p>
        </div>
      </div>

      <div className="gd-treemap-summary">
        <div>
          <span>Weekly</span>
          <strong>{formatInr(stats.weekly)}</strong>
        </div>
        <div>
          <span>Monthly</span>
          <strong>{formatInr(stats.monthly)}</strong>
        </div>
        <div>
          <span>Yearly</span>
          <strong>{formatInr(stats.yearly)}</strong>
        </div>
      </div>

      <div className="gd-treemap-grid" onMouseLeave={() => setHoveredTile(null)}>
        {stats.tiles.map((tile, idx) => {
          const palette = TILE_COLORS[idx % TILE_COLORS.length];
          const isHovered = hoveredTile === tile.name;
          return (
            <div
              key={tile.name}
              className="gd-treemap-tile"
              style={{
                backgroundColor: palette.bg,
                color: palette.ink,
              }}
              onMouseEnter={() => setHoveredTile(tile.name)}
            >
              {isHovered && (
                <div className="gd-treemap-tooltip">
                  <strong>{tile.name}</strong>
                  <span>
                    {tile.units} sold · {formatInr(tile.revenue)} ({tile.share}%)
                  </span>
                </div>
              )}
              <span className="gd-treemap-name">{tile.name}</span>
              <div className="gd-treemap-bottom">
                <strong>{tile.units}</strong>
                <span>{tile.share}%</span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
