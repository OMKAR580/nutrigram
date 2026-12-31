"use client";

import { useId, useState, type CSSProperties, type ReactNode, useEffect, useRef, type MouseEvent } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Box, CircleDollarSign, Clock3, Download, Ellipsis, Eye, Filter, Home, ListChecks, LogOut, Search, ShieldCheck, ShoppingBag, Store, TriangleAlert, Users, Zap, ArrowDownToLine, BarChart3, Bell, BriefcaseBusiness, ChevronRight, Command, LayoutDashboard, Moon, Sun, TrendingUp, X } from "lucide-react";
import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import "@fontsource-variable/manrope";
import {
  OrdersView,
  InventoryView,
  CustomersView,
  StoreView,
} from "@/components/admin/NutrigramAdminTabs";
import {
  BusinessDashboardView,
  TrendsView,
  MetricsView,
} from "@/components/admin/NutrigramAnalyticsViews";
import {
  AdminProfileView,
  renderAdminAvatarVisual,
} from "@/components/admin/AdminProfileView";
import { fetchStoreSettings } from "@/lib/api";
import type { AuthUser } from "@/types/auth";

/** A spatial analytics workspace with four views, sample records, and local CSV export.
 * Pass a background image and credit to use your own scene. Use panelFrost (0-36px)
 * for the main glass and initialTheme for the initial palette. */

export interface GlassyDashboardProps {
  backgroundImage?: string;
  backgroundCredit?: { label: string; href: string };
  workspaceName?: string;
  panelFrost?: number;
  initialTheme?: "light" | "dark";
  adminName?: string | null;
  user?: AuthUser | null;
  onUpdateAvatar?: (avatarUrl: string | null) => Promise<void>;
  backHref?: string;
  onLogout?: () => void;
  loggingOut?: boolean;
}

const studioPhoto = "/images/hero.jpg";

const dashboardStyles = `
.gd-app {
  --gd-ink: #1c2a20;
  --gd-muted: #445549;
  --gd-line: rgb(38 67 47 / 14%);
  --gd-grid: rgb(38 67 47 / 18%);
  --gd-rim: rgb(255 253 248 / 65%);
  --gd-edge-light: rgb(255 254 250 / 88%);
  --gd-edge-shade: rgb(28 42 32 / 14%);
  --gd-gloss: rgb(255 253 246 / 52%);
  --gd-frame: rgb(242 244 236 / 42%);
  --gd-rail: rgb(242 244 236 / 68%);
  --gd-card: rgb(255 253 248 / 66%);
  --gd-card-light: rgb(255 255 255 / 48%);
  --gd-raised: rgb(255 253 248 / 88%);
  --gd-inner: rgb(242 244 236 / 54%);
  --gd-surface: #f2f4ec;
  --gd-track: rgb(38 67 47 / 14%);
  --gd-primary: #26432f;
  --gd-primary-ink: #f2f4ec;
  --gd-pick: #ffffff;
  --gd-pick-ink: #1c2a20;
  --gd-coral: #a8322d;
  --gd-teal: #26432f;
  --gd-ochre: #b88418;
  --gd-graph-ink: #2c4333;
  --gd-focus: #f2c14e;
  --gd-dark-shadow: 28 42 32;
  inline-size: 100%;
  min-inline-size: 0;
  flex: 1 1 100%;
  position: relative;
  isolation: isolate;
  min-block-size: 100svh;
  background: linear-gradient(145deg, #26432f 0%, #3d6348 48%, #5e7d5d 100%);
  color: var(--gd-ink);
  color-scheme: light;
  font-family: "Manrope Variable", Manrope, system-ui, sans-serif;
  font-size: 13px;
  font-weight: 550;
  font-variant-numeric: tabular-nums;
}
.gd-app[data-theme="dark"] {
  --gd-ink: #f2f4ec;
  --gd-muted: #c8d4ca;
  --gd-line: rgb(242 244 236 / 16%);
  --gd-grid: rgb(242 244 236 / 16%);
  --gd-rim: rgb(242 193 78 / 26%);
  --gd-edge-light: rgb(242 244 236 / 28%);
  --gd-edge-shade: rgb(10 18 13 / 40%);
  --gd-gloss: rgb(242 244 236 / 10%);
  --gd-frame: rgb(24 41 30 / 62%);
  --gd-rail: rgb(24 41 30 / 72%);
  --gd-card: rgb(32 54 39 / 64%);
  --gd-card-light: rgb(62 96 72 / 28%);
  --gd-raised: rgb(38 67 47 / 88%);
  --gd-inner: rgb(38 67 47 / 52%);
  --gd-surface: #1b2f21;
  --gd-track: rgb(242 244 236 / 16%);
  --gd-primary: #f2c14e;
  --gd-primary-ink: #1c2a20;
  --gd-pick: #f2f4ec;
  --gd-pick-ink: #1c2a20;
  --gd-coral: #ff9177;
  --gd-teal: #75dac0;
  --gd-ochre: #f2c14e;
  --gd-graph-ink: #d7e3d9;
  --gd-focus: #f2c14e;
  --gd-dark-shadow: 10 18 13;
  background: linear-gradient(145deg, #132218 0%, #1d3525 55%, #26432f 100%);
  color-scheme: dark;
}

.gd-app *, .gd-app *::before, .gd-app *::after { box-sizing: border-box; }
.gd-app :where(button, input, select) { color: inherit; font: inherit; }
.gd-app :where(button, a, input, select):focus-visible { outline: 2px solid var(--gd-focus); outline-offset: 3px; }
.gd-app a { color: inherit; text-decoration: none; }
.gd-app button { cursor: pointer; }
.gd-app :where(h1, h2, h3, p, figure) { margin: 0; }
.gd-app svg { flex: none; }
.gd-sr { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

.gd-background, .gd-app::before {
  position: fixed;
  z-index: -2;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  pointer-events: none;
}
.gd-background {
  object-fit: cover;
  object-position: center 45%;
  filter: saturate(.92) brightness(.88);
  opacity: 0.72;
}
.gd-app::before {
  content: "";
  z-index: -1;
  background:
    radial-gradient(circle at 14% 18%, rgb(38 67 47 / 42%), transparent 52%),
    radial-gradient(circle at 86% 80%, rgb(242 193 78 / 22%), transparent 55%),
    linear-gradient(135deg, rgb(38 67 47 / 36%), rgb(242 244 236 / 14%) 55%, rgb(38 67 47 / 32%));
}
.gd-app[data-theme="dark"] .gd-background { filter: saturate(.75) brightness(.42); opacity: 0.65; }
.gd-surround {
  inline-size: min(calc(100% - 100px), 1380px);
  margin-inline: auto;
  padding-block: 24px 8px;
}
.gd-top, .gd-dock {
  border: 1px solid var(--gd-rim);
  background: linear-gradient(165deg, var(--gd-gloss), transparent 32% 73%, var(--gd-gloss)), var(--gd-rail);
  box-shadow: inset 1px 1px 1px var(--gd-edge-light), inset -1px -1px 1px var(--gd-edge-shade),
    inset 0 -2px 5px var(--gd-gloss), 0 7px 20px rgb(var(--gd-dark-shadow) / 17%);
  backdrop-filter: blur(15px) saturate(1.35);
  -webkit-backdrop-filter: blur(15px) saturate(1.35);
}
.gd-top {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  min-block-size: 60px;
  border-radius: 999px;
  padding: 6px 9px 6px 13px;
}
.gd-brand { display: flex; align-items: center; gap: 10px; min-inline-size: 0; padding-inline-start: 3px; flex-shrink: 0; }
.gd-logo {
  inline-size: 36px; block-size: 36px; display: grid; place-items: center;
  border-radius: 50%; background: #26432F; color: #F2C14E;
  box-shadow: inset 0 0 0 1px rgb(242 193 78 / 28%), 0 2px 7px rgb(var(--gd-dark-shadow) / 16%);
  flex: none;
}
.gd-logo svg { width: 24px; height: 24px; }
.gd-brand strong { display: block; font-size: 12px; letter-spacing: .17em; line-height: 1.1; font-weight: 850; }
.gd-brand small { display: block; margin-block-start: 3px; font-size: 10px; color: var(--gd-muted); }
.gd-ask {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  min-block-size: 43px;
  min-inline-size: 0;
  inline-size: 100%;
  max-inline-size: 360px;
  justify-self: center;
  overflow: hidden;
  border: 1px solid var(--gd-line);
  border-radius: 999px;
  background: var(--gd-inner);
  box-shadow: inset 0 1px 0 var(--gd-gloss);
  padding: 4px 13px 4px 9px;
  text-align: start;
}
.gd-ask:hover, .gd-icon-button:hover { background: var(--gd-raised); }
.gd-orb {
  flex: none;
  inline-size: 25px;
  block-size: 25px;
  border-radius: 50%;
  background:
    radial-gradient(ellipse at 32% 24%, #faf7fe 5%, #72ecf1 25%, transparent 58%),
    radial-gradient(ellipse at 67% 54%, #e1b7f9, #815add 55%, #353467 79%);
  box-shadow: inset 0 0 0 .75px rgb(246 245 255 / 75%), inset 0 -2px 5px #604db4, 0 0 0 3px rgb(91 70 115 / 13%), 0 2px 8px rgb(71 46 113 / 35%);
}
.gd-prompt {
  overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
  font-size: 12px; font-weight: 750;
  animation: gd-prompt-in .74s steps(28, end) both;
}
@keyframes gd-prompt-in { from { clip-path: inset(0 100% 0 0); } }
.gd-ask-search { margin-inline-start: auto; width: 15px; height: 15px; color: var(--gd-muted); }
.gd-top-actions { display: flex; align-items: center; justify-content: flex-end; gap: 6px; }
.gd-icon-button {
  position: relative; min-inline-size: 44px; min-block-size: 44px; display: inline-grid; place-items: center;
  border-radius: 999px; border: 1px solid var(--gd-line); padding: 0; background: var(--gd-inner);
}
.gd-icon-button svg { width: 17px; height: 17px; stroke-width: 1.75; }
.gd-top-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-block-size: 40px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--gd-line);
  background: var(--gd-inner);
  font-size: 11px;
  font-weight: 760;
  white-space: nowrap;
}
.gd-top-pill:hover { background: var(--gd-raised); }
.gd-top-pill--logout {
  background: var(--gd-primary);
  color: var(--gd-primary-ink);
  border-color: transparent;
}
.gd-top-pill--logout:hover { filter: brightness(1.12); background: var(--gd-primary); }
.gd-top-pill svg { width: 14px; height: 14px; }
.gd-notices { background: var(--gd-raised); }
.gd-notices i {
  position: absolute; block-size: 6px; inline-size: 6px; inset: 9px 9px auto auto; border-radius: 50%;
  background: var(--gd-coral); box-shadow: 0 0 0 2px var(--gd-surface);
}

.gd-stage-wrap { position: relative; margin-block: 11px 0; }
.gd-stage {
  color: var(--gd-ink);
  border: 1px solid var(--gd-rim);
  border-radius: 34px;
  background:
    linear-gradient(148deg, var(--gd-gloss), transparent 19% 77%, color-mix(in srgb, var(--gd-gloss) 48%, transparent)),
    var(--gd-frame);
  box-shadow: inset 1px 1px 1px var(--gd-edge-light), inset -1px -1px 1px var(--gd-edge-shade),
    inset 0 0 7px var(--gd-gloss),
    0 1px 3px rgb(var(--gd-dark-shadow) / 17%), 0 22px 72px rgb(var(--gd-dark-shadow) / 22%);
  backdrop-filter: blur(var(--gd-panel-frost, 12px)) saturate(1.24);
  -webkit-backdrop-filter: blur(var(--gd-panel-frost, 12px)) saturate(1.24);
}
.gd-stage-scroll {
  block-size: max(605px, min(865px, calc(100svh - 165px)));
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--gd-line) transparent;
  border-radius: inherit;
  padding: clamp(19px, 2.15vw, 35px) clamp(25px, 3.2vw, 49px) 41px;
}
.gd-view-head {
  display: flex; align-items: flex-end; justify-content: space-between; gap: 12px 22px;
  margin-block-end: 19px;
}
.gd-view-head h1 {
  font-size: clamp(29px, 3.35vw, 49px);
  font-weight: 760;
  line-height: 1.03;
  letter-spacing: -.062em;
}
.gd-view-head p { color: var(--gd-muted); font-size: 13px; margin-block-start: 8px; }
.gd-view-actions { display: flex; align-items: center; flex-wrap: wrap; justify-content: flex-end; gap: 7px; }
.gd-period {
  display: inline-flex; align-items: center; padding: 3px; border-radius: 999px;
  border: 1px solid var(--gd-rim); background: var(--gd-inner);
  box-shadow: inset 0 1px 0 var(--gd-gloss);
}
.gd-period button {
  min-block-size: 35px; min-inline-size: 56px; border: 0; border-radius: 999px; background: transparent;
  padding: 0 11px; font-size: 11px; font-weight: 750; white-space: nowrap;
}
.gd-period button[aria-pressed="true"] { background: var(--gd-primary); color: var(--gd-primary-ink); }
.gd-period button[aria-pressed="false"]:hover { background: var(--gd-inner); }

.gd-primary, .gd-secondary {
  display: inline-flex; justify-content: center; align-items: center; gap: 7px;
  min-block-size: 40px; padding: 7px 12px;
  font-size: 11.5px; font-weight: 790; line-height: 1.2; border-radius: 999px;
  border: 1px solid transparent;
}
.gd-primary { background: var(--gd-primary); color: var(--gd-primary-ink); }
.gd-secondary { background: var(--gd-raised); border-color: var(--gd-rim); color: var(--gd-ink); }
.gd-primary:hover { filter: brightness(1.17); }
.gd-secondary:hover { background: var(--gd-surface); }
.gd-primary svg, .gd-secondary svg { width: 14px; height: 14px; }
.gd-export { white-space: nowrap; }
.gd-content { min-inline-size: 0; }
.gd-analytics, .gd-command-grid, .gd-command-side, .gd-summary, .gd-metric-grid, .gd-analytics-grid { display: grid; gap: 12px; }
.gd-command-grid { grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr) minmax(0, 1.05fr); align-items: stretch; }
.gd-command-side { grid-column: 1; align-content: start; }
.gd-command-grid > .gd-activity { grid-column: 2 / -1; }
.gd-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; padding: 6px; }
.gd-analytics-grid { grid-template-columns: minmax(0, 1.75fr) minmax(0, 1fr); }
.gd-metric-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }

.gd-panel, .gd-metric, .gd-summary {
  min-inline-size: 0;
  border: 1px solid var(--gd-rim);
  border-radius: 20px;
  background: linear-gradient(144deg, var(--gd-card-light), transparent 66%), var(--gd-card);
  box-shadow: inset 0 1px 1px var(--gd-edge-light), inset 0 -1px 1px var(--gd-edge-shade), 0 6px 18px rgb(var(--gd-dark-shadow) / 9%);
}
.gd-summary { border-radius: 20px; background: var(--gd-inner); }
.gd-summary .gd-metric { border-radius: 15px; }
.gd-panel { padding: 15px 16px; }
.gd-panel-head {
  display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start;
  gap: 7px 12px; margin-block-end: 12px;
}
.gd-panel-head h2 { font-size: 14px; font-weight: 810; letter-spacing: -.024em; }
.gd-panel-head p { font-size: 11px; color: var(--gd-muted); margin-block-start: 3px; }
.gd-metric { display: flex; flex-direction: column; justify-content: space-between; min-block-size: 112px; padding: 11px 12px; }
.gd-metric[data-tone="teal"] {
  --gd-coral: #ffc8b8;
  --gd-teal: #b8f1dd;
  --gd-muted: #e4f5ef;
  color: #fff;
  border-color: rgb(196 248 231 / 55%);
  background: radial-gradient(ellipse at 5% -20%, #3a9381, transparent 68%), linear-gradient(145deg, #1e7461, #08443a);
  box-shadow: inset 0 1px 2px rgb(214 252 240 / 45%), 0 6px 14px rgb(19 78 64 / 17%);
}
.gd-metric-head { display: flex; justify-content: space-between; align-items: center; gap: 4px; min-inline-size: 0; font-size: 11px; font-weight: 740; }
.gd-metric-icon, .gd-list-icon {
  display: grid; place-items: center; flex: none; color: inherit;
  inline-size: 28px; block-size: 28px; border-radius: 10px;
  background: var(--gd-inner); box-shadow: inset 0 1px 0 var(--gd-gloss);
}
.gd-metric-icon svg, .gd-list-icon svg { width: 14px; height: 14px; }
.gd-metric[data-tone="teal"] .gd-metric-icon { background: rgb(235 255 247 / 16%); }
.gd-metric-value { display: block; font-size: clamp(22px, 2.35vw, 35px); line-height: 1.05; margin-block: 3px 7px; letter-spacing: -.052em; font-weight: 815; }
.gd-summary .gd-metric-value { font-size: clamp(20px, 2vw, 31px); }
.gd-metric-caption, .gd-balance-change { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; color: var(--gd-muted); font-size: 10px; font-weight: 680; }
.gd-delta {
  display: inline-flex; align-items: center; gap: 2px; color: var(--gd-teal); font-weight: 850;
  border-radius: 6px; padding: 2px 4px;
  background: color-mix(in srgb, var(--gd-teal) 12%, transparent);
}
.gd-delta[data-attention="true"] { color: var(--gd-coral); background: color-mix(in srgb, var(--gd-coral) 11%, transparent); }
.gd-delta svg { width: 11px; height: 11px; stroke-width: 2.4; }

.gd-balance .gd-panel-head { align-items: center; margin-block-end: 9px; }
.gd-unit { border-radius: 6px; padding: 4px 6px; background: var(--gd-raised); font-size: 10px; font-weight: 810; }
.gd-balance-number { font-size: clamp(28px, 3.85vw, 57px); font-weight: 820; letter-spacing: -.077em; line-height: 1.02; }
.gd-balance-change { margin-block-start: 7px; }
.gd-balance-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-block: 13px 12px; }
.gd-streams { display: flex; border-radius: 12px; background: var(--gd-inner); padding: 8px 2px; }
.gd-streams div { flex: 1; min-inline-size: 0; padding: 0 7px; }
.gd-streams div + div { border-inline-start: 1px solid var(--gd-line); }
.gd-streams span, .gd-streams strong { display: block; }
.gd-streams span { font-size: 9px; color: var(--gd-muted); }
.gd-streams strong { font-size: 11px; font-weight: 810; margin-block-start: 4px; }
.gd-capacity .gd-panel-head, .gd-approvals .gd-panel-head { margin-block-end: 10px; }
.gd-capacity-track, .gd-mix-track { display: block; height: 7px; border-radius: 999px; overflow: hidden; background: var(--gd-track); }
.gd-capacity-track .gd-fill { display: block; block-size: 100%; border-radius: inherit; background: var(--gd-teal); transform-origin: left center; }
.gd-capacity-label { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 4px; color: var(--gd-muted); font-size: 10px; margin-top: 8px; }
.gd-capacity-label strong { color: var(--gd-ink); }
.gd-approval-content { display: flex; align-items: center; gap: 9px; min-inline-size: 0; }
.gd-approval-content .gd-list-icon { inline-size: 37px; block-size: 37px; color: var(--gd-teal); background: color-mix(in srgb, var(--gd-teal) 12%, var(--gd-inner)); }
.gd-approval-content div { flex: 1; min-inline-size: 0; }
.gd-approval-content strong, .gd-approval-content small { display: block; }
.gd-approval-content strong { font-size: 12px; font-weight: 810; }
.gd-approval-content small { margin-top: 4px; font-size: 10px; color: var(--gd-muted); }
.gd-statement .gd-panel-head { margin-block-end: 8px; }

.gd-table-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; max-inline-size: 100%; }
.gd-search, .gd-filter {
  display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--gd-line); border-radius: 10px;
  background: var(--gd-inner); min-block-size: 35px; padding: 0 8px;
}
.gd-search svg, .gd-filter svg { width: 13px; height: 13px; color: var(--gd-muted); }
.gd-search input { width: 105px; flex: 1; min-inline-size: 0; border: 0; background: transparent; min-block-size: 33px; }
.gd-search input::placeholder { color: var(--gd-muted); opacity: 1; }
.gd-search input, .gd-filter select { font-size: 11px; }
.gd-filter select { border: 0; background: transparent; padding: 5px 0; min-inline-size: 0; }
.gd-filter select option { color: var(--gd-ink); background: var(--gd-surface); }
.gd-search:focus-within, .gd-filter:focus-within { outline: 2px solid var(--gd-focus); }
.gd-app .gd-search input:focus-visible, .gd-app .gd-filter select:focus-visible { outline: none; }
.gd-table-scroll { max-inline-size: 100%; overflow: auto; scrollbar-width: thin; }
.gd-table-scroll table { inline-size: 100%; border-spacing: 0; text-align: start; }
.gd-table-scroll th, .gd-table-scroll td { padding: 9px 10px; text-align: start; }
.gd-table-scroll th { background: var(--gd-inner); font-size: 10px; color: var(--gd-muted); font-weight: 800; }
.gd-table-scroll th:first-child { border-radius: 8px 0 0 8px; }
.gd-table-scroll th:last-child { border-radius: 0 8px 8px 0; }
.gd-table-scroll td { white-space: nowrap; font-size: 11px; }
.gd-table-scroll td:first-child { font-weight: 750; }
.gd-table-scroll tr + tr td { border-top: 1px solid var(--gd-line); }
.gd-status {
  --gd-status-color: var(--gd-graph-ink);
  display: inline-flex; align-items: center; gap: 5px;
  padding: 4px 6px; border-radius: 999px; font-size: 10px; font-weight: 790;
  background: color-mix(in srgb, var(--gd-status-color) 11%, var(--gd-inner));
  color: var(--gd-status-color); white-space: nowrap;
}
.gd-status[data-state="teal"] { --gd-status-color: var(--gd-teal); }
.gd-status[data-state="coral"] { --gd-status-color: var(--gd-coral); }
.gd-status i { inline-size: 5px; block-size: 5px; border-radius: 50%; background: currentColor; }
.gd-empty { padding: 12px 3px; color: var(--gd-muted); font-size: 12px; }

.gd-app [data-tone="ink"] { --gd-series: var(--gd-graph-ink); }
.gd-app [data-tone="coral"] { --gd-series: var(--gd-coral); }
.gd-app [data-tone="teal"] { --gd-series: var(--gd-teal); }
.gd-app [data-tone="ochre"] { --gd-series: var(--gd-ochre); }
.gd-legend { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; color: var(--gd-muted); }
.gd-legend span, .gd-device-list button span:first-child { display: inline-flex; align-items: center; gap: 5px; font-size: 10px; font-weight: 740; }
.gd-legend i, .gd-device-list button span:first-child i { inline-size: 7px; block-size: 7px; border-radius: 50%; background: var(--gd-series); }
.gd-stack-meta { display: flex; justify-content: space-between; align-items: center; height: 20px; gap: 4px; }
.gd-chart-readout { font-size: 10px; font-weight: 830; white-space: nowrap; }
.gd-stack-plot { display: grid; grid-template-columns: repeat(var(--gd-series-count), minmax(0, 1fr)); gap: 4px; block-size: 194px; margin-top: 5px; }
.gd-command-chart .gd-stack-plot { block-size: 141px; }
.gd-stack-column { display: flex; flex-direction: column; align-items: center; min-inline-size: 0; border: 0; border-radius: 8px; background: transparent; padding: 3px 0 0; }
.gd-stack-column:is(:focus-visible, :hover, [aria-pressed="true"]) { background: var(--gd-inner); }
.gd-stack-track { display: flex; justify-content: center; align-items: end; flex: 1; inline-size: 100%; border-bottom: 1px solid var(--gd-line); }
.gd-stack-bar {
  display: flex; flex-direction: column; transform-origin: center bottom;
  inline-size: min(65%, 40px); min-inline-size: 6px; border-radius: 6px 6px 3px 3px; overflow: hidden;
}
.gd-stack-bar i { display: block; flex-basis: 0; background: var(--gd-series); min-block-size: 2px; }
.gd-stack-bar i:first-child { background: repeating-linear-gradient(138deg, var(--gd-series) 0 4px, color-mix(in srgb, var(--gd-series) 76%, white) 4px 6px); }
.gd-stack-label { font-size: 9px; color: var(--gd-muted); margin-top: 7px; white-space: nowrap; }
.gd-revenue-main { display: grid; grid-template-columns: 38px minmax(0, 1fr); }
.gd-chart-y { display: flex; flex-direction: column; justify-content: space-between; padding-block: 0; font-size: 10px; color: var(--gd-muted); }
.gd-line-plot { position: relative; min-inline-size: 0; block-size: 208px; }
.gd-line-plot svg { display: block; width: 100%; height: 100%; overflow: visible; }
.gd-grid-line { stroke: var(--gd-grid); stroke-dasharray: 3 4; vector-effect: non-scaling-stroke; }
.gd-chart-path { fill: none; stroke: var(--gd-series); stroke-width: 2.5; stroke-linecap: round; vector-effect: non-scaling-stroke; }
.gd-line-cursor { stroke: var(--gd-muted); stroke-dasharray: 2 4; vector-effect: non-scaling-stroke; }
.gd-chart-zones { position: absolute; inset: 0; display: flex; align-items: stretch; }
.gd-chart-zones button { flex: 1; min-inline-size: 0; border: 0; background: transparent; padding: 0; border-radius: 2px; }
.gd-line-tooltip {
  pointer-events: none; position: absolute; top: 6px; left: clamp(70px, var(--gd-tooltip-x), calc(100% - 70px)); translate: -50% 0;
  display: grid; gap: 2px; min-inline-size: 132px; padding: 7px 8px; background: var(--gd-surface);
  border: 1px solid var(--gd-line); border-radius: 9px; font-size: 10px; box-shadow: 0 4px 10px rgb(var(--gd-dark-shadow) / 15%);
}
.gd-line-tooltip span { display: flex; justify-content: space-between; gap: 10px; }
.gd-chart-axis { display: flex; justify-content: space-between; margin: 9px 0 0 38px; font-size: 9px; color: var(--gd-muted); }
.gd-device { display: grid; gap: 8px; justify-items: stretch; }
.gd-device-ring { position: relative; inline-size: min(100%, 150px); aspect-ratio: 1; justify-self: center; }
.gd-device-ring svg { display: block; inline-size: 100%; block-size: 100%; }
.gd-device-segment { stroke: var(--gd-series); transition: opacity .2s ease; }
.gd-device-segment[data-muted="true"] { opacity: .29; }
.gd-device-total { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: center; align-items: center; pointer-events: none; }
.gd-device-total strong { font-size: 23px; line-height: 1.05; letter-spacing: -.05em; font-weight: 850; }
.gd-device-total > span { font-size: 10px; margin-top: 5px; color: var(--gd-muted); }
.gd-device-list { display: grid; gap: 2px; }
.gd-device-list button {
  display: grid; grid-template-columns: 66px minmax(0, 1fr) 34px; gap: 7px; align-items: center;
  min-block-size: 32px; text-align: start; background: transparent; border: 0; border-radius: 8px; padding: 3px 6px;
}
.gd-device-list button:is(:hover, [aria-pressed="true"]) { background: var(--gd-inner); }
.gd-device-list button strong { text-align: end; font-weight: 850; font-size: 11px; }
.gd-mix-track { height: 4px; }
.gd-mix-track .gd-fill { display: block; block-size: 100%; border-radius: inherit; background: var(--gd-series); transform-origin: left center; }

.gd-lanes { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 9px; }
.gd-lanes[data-filtered="true"] { grid-template-columns: minmax(0, 1fr); }
.gd-lane { min-inline-size: 0; border: 1px solid var(--gd-line); background: var(--gd-inner); padding: 7px; border-radius: 14px; }
.gd-lane header { display: flex; align-items: center; gap: 5px; padding: 3px 4px 8px; }
.gd-lane header i { display: inline-grid; place-items: center; border-radius: 7px; width: 23px; height: 23px; color: var(--gd-series); background: color-mix(in srgb, var(--gd-series) 13%, transparent); }
.gd-lane header svg { width: 13px; height: 13px; }
.gd-lane header h3 { min-inline-size: 0; font-size: 11px; font-weight: 840; }
.gd-lane header span { margin-inline-start: auto; color: var(--gd-muted); font-size: 10px; }
.gd-work-item {
  display: grid; gap: 5px; width: 100%; text-align: start; border-radius: 11px; padding: 9px;
  border: 1px solid var(--gd-rim); background: var(--gd-card);
  box-shadow: inset 0 1px 0 var(--gd-gloss);
}
.gd-work-item + .gd-work-item { margin-top: 6px; }
.gd-work-item:hover { background: var(--gd-raised); }
.gd-work-titlerow, .gd-work-meta { display: flex; align-items: flex-start; justify-content: space-between; gap: 6px; }
.gd-work-titlerow strong { font-size: 11.5px; font-weight: 820; }
.gd-work-titlerow svg { width: 14px; height: 14px; }
.gd-work-detail { font-size: 10.5px; line-height: 1.42; color: var(--gd-muted); }
.gd-work-meta { font-size: 9.5px; font-weight: 750; margin-top: 2px; color: var(--gd-muted); }

.gd-dock {
  position: absolute; z-index: 3;
  display: flex; align-items: center; gap: 3px; padding: 4px; border-radius: 999px;
}
.gd-dock-side { flex-direction: column; left: -24px; top: clamp(66px, 16vh, 153px); }
.gd-dock-bottom { left: 50%; bottom: -24px; translate: -50% 0; }
.gd-dock a {
  z-index: 1; position: relative; display: flex; gap: 6px; justify-content: center; align-items: center;
  min-inline-size: 44px; min-block-size: 44px; padding: 0 13px; border-radius: 999px;
  font-size: 11px; font-weight: 800; white-space: nowrap;
}
.gd-dock-side a { padding: 0; }
.gd-dock a svg { width: 16px; height: 16px; stroke-width: 1.9; }
.gd-dock a[aria-current="page"] { color: var(--gd-pick-ink); }
.gd-dock a:not([aria-current="page"]):hover { background: var(--gd-inner); }
.gd-dock-indicator {
  position: absolute; inset: 0 auto auto 0; pointer-events: none; visibility: hidden;
  border-radius: 999px; background: var(--gd-pick); box-shadow: inset 0 1px 0 white, 0 2px 7px rgb(var(--gd-dark-shadow) / 16%);
}
.gd-dock-indicator[data-ready="true"] { visibility: visible; transition: transform .36s cubic-bezier(.24, .89, .26, 1), width .36s cubic-bezier(.24, .89, .26, 1), height .36s cubic-bezier(.24, .89, .26, 1); }
.gd-dock-side .gd-dock-text, .gd-dock-short { display: none; }
.gd-dock-tip {
  display: none; position: absolute; left: calc(100% + 7px); z-index: 1; pointer-events: none;
  color: var(--gd-ink); background: var(--gd-surface); padding: 6px 9px; border: 1px solid var(--gd-rim);
  border-radius: 7px; box-shadow: 0 3px 8px rgb(var(--gd-dark-shadow) / 17%);
}
.gd-dock-side a:is(:hover, :focus-visible) .gd-dock-tip { display: inline; }
.gd-footer { padding: 33px 3px 1px; display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.gd-footer > * {
  border-radius: 999px; padding: 5px 8px; color: var(--gd-ink); font-size: 10px; font-weight: 740;
  background: var(--gd-raised); min-block-size: 24px; display: flex; align-items: center; gap: 4px;
}
.gd-footer a:hover { text-decoration: underline; }
.gd-footer a svg { width: 10px; height: 10px; }

.gd-dialog {
  margin: auto;
  max-inline-size: min(calc(100% - 26px), 485px); inline-size: 100%;
  border-radius: 23px; border: 1px solid var(--gd-rim); color: var(--gd-ink); padding: 0;
  background: var(--gd-surface); box-shadow: 0 20px 80px rgb(var(--gd-dark-shadow) / 38%);
}
.gd-dialog::backdrop { background: rgb(30 21 17 / 43%); backdrop-filter: blur(5px); }
.gd-dialog-inner { padding: 18px; }
.gd-dialog-inner > header { display: flex; gap: 10px; align-items: center; justify-content: space-between; margin-bottom: 13px; }
.gd-dialog-inner h2 { font-size: 24px; font-weight: 830; letter-spacing: -.045em; }
.gd-command-input { inline-size: 100%; padding-inline: 10px; margin-bottom: 8px; min-block-size: 44px; }
.gd-command-input input { min-block-size: 42px; font-size: 14px; }
.gd-quick-list { display: grid; gap: 5px; }
.gd-quick-list button {
  display: flex; align-items: center; gap: 9px; width: 100%; padding: 9px;
  text-align: start; border: 1px solid var(--gd-line); border-radius: 10px; background: var(--gd-inner);
}
.gd-quick-list button:hover { background: var(--gd-raised); }
.gd-quick-list button svg { width: 16px; height: 16px; color: var(--gd-muted); }
.gd-quick-list button div { flex: 1; }
.gd-quick-list strong, .gd-quick-list small { display: block; }
.gd-quick-list small { color: var(--gd-muted); margin-top: 2px; font-size: 11px; }
.gd-work-dialog-description { margin: 12px 0; }
.gd-work-facts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.gd-work-facts div { border: 1px solid var(--gd-line); border-radius: 9px; padding: 8px; }
.gd-work-facts dt { font-size: 11px; color: var(--gd-muted); }
.gd-work-facts dd { margin: 4px 0 0; font-weight: 790; }

@media (max-width: 1060px) {
  .gd-surround { inline-size: calc(100% - 74px); }
  .gd-stage-scroll { padding-inline: 29px; }
  .gd-command-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .gd-command-grid > .gd-command-chart { grid-column: 1; }
  .gd-command-side { grid-column: 2; }
  .gd-command-grid > .gd-activity { grid-column: 1 / -1; }
}
@media (max-width: 760px) {
  .gd-surround { padding-top: 11px; padding-bottom: calc(73px + env(safe-area-inset-bottom)); inline-size: calc(100% - 24px); }
  .gd-top { grid-template-columns: minmax(0, 1fr) auto; padding: 7px 9px; gap: 6px 12px; border-radius: 21px; }
  .gd-brand { padding-inline-start: 3px; }
  .gd-ask { grid-area: 2 / 1 / 3 / -1; min-block-size: 41px; }
  .gd-top-actions { grid-area: 1 / 2; }
  .gd-top-actions .gd-icon-button { width: 41px; min-inline-size: 41px; min-block-size: 41px; }
  .gd-top-pill span { display: none; }
  .gd-stage { border-radius: 23px; }
  .gd-stage-scroll { block-size: auto; padding: 15px 13px 17px; overflow: visible; }
  .gd-view-head { align-items: flex-start; flex-direction: column; gap: 10px; margin-bottom: 14px; }
  .gd-view-head p { font-size: 12px; margin-top: 6px; }
  .gd-view-actions { justify-content: flex-start; }
  .gd-command-grid, .gd-analytics-grid { grid-template-columns: minmax(0, 1fr); }
  .gd-command-side, .gd-command-grid > .gd-activity { grid-column: 1; }
  .gd-metric-grid, .gd-lanes { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .gd-dock-side { display: none; }
  .gd-dock-bottom { position: fixed; inset: auto 11px calc(9px + env(safe-area-inset-bottom)); translate: none; justify-content: space-between; }
  .gd-dock-bottom a { flex: 1; flex-direction: column; gap: 2px; padding: 3px 5px; min-block-size: 47px; line-height: 1.2; font-size: 9.5px; }
  .gd-dock-bottom a svg { width: 15px; height: 15px; }
  .gd-dock-bottom .gd-dock-text { display: none; }
  .gd-dock-bottom .gd-dock-short { display: inline; }
  .gd-footer { padding-top: 9px; }
  .gd-period button { min-block-size: 41px; }
  .gd-primary, .gd-secondary { min-block-size: 44px; }
}
@media (max-width: 420px) {
  .gd-panel { padding: 12px; }
  .gd-metric { padding: 9px; }
  .gd-summary { gap: 5px; padding: 5px; }
  .gd-chart-axis span:nth-child(even) { visibility: hidden; }
  .gd-chart-y { font-size: 9px; }
  .gd-stack-label { font-size: 8px; }
  .gd-lanes { grid-template-columns: 1fr; }
  .gd-table-scroll table { min-inline-size: 278px; }
  .gd-table-scroll th, .gd-table-scroll td { padding-inline: 6px; }
  .gd-table-scroll td { font-size: 10px; }
}
@media (prefers-reduced-motion: reduce) {
  .gd-app *, .gd-app *::before, .gd-app *::after { animation-duration: .01ms !important; transition-duration: .01ms !important; }
}
@media (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active) {
  .gd-top, .gd-stage, .gd-dock, .gd-panel, .gd-metric, .gd-summary { background: var(--gd-surface); backdrop-filter: none; -webkit-backdrop-filter: none; }
  .gd-metric[data-tone="teal"] { background: var(--gd-surface); color: var(--gd-ink); --gd-muted: var(--gd-ink); --gd-teal: var(--gd-ink); }
}
@media (forced-colors: active) {
  .gd-app { --gd-ink: CanvasText; --gd-muted: CanvasText; --gd-focus: Highlight; --gd-coral: LinkText; --gd-teal: Highlight; --gd-graph-ink: CanvasText; --gd-surface: Canvas; }
  .gd-app :is(.gd-metric, .gd-panel, .gd-lane, .gd-dock, button, .gd-stage) { border: 1px solid CanvasText; }
  .gd-dock a[aria-current="page"] { border: 2px solid Highlight; }
}

/* Nutrigram Admin Portal Views inside GlassyDashboard */
.gd-admin-stack { display: flex; flex-direction: column; gap: 14px; }
.gd-admin-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.gd-admin-kpi { padding: 14px 16px; display: flex; flex-direction: column; gap: 4px; background: var(--gd-card); border: 1px solid var(--gd-rim); border-radius: 18px; }
.gd-admin-kpi span { font-size: 12px; color: var(--gd-muted); }
.gd-admin-kpi strong { font-size: 24px; font-weight: 800; letter-spacing: -0.02em; }
.gd-admin-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 14px; background: var(--gd-card); border: 1px solid var(--gd-rim); border-radius: 18px; }
.gd-admin-search { flex: 1 1 240px; display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-radius: 999px; background: var(--gd-raised); border: 1px solid var(--gd-line); }
.gd-admin-search input { border: 0; background: transparent; inline-size: 100%; outline: none; font-size: 13px; }
.gd-admin-toolbar-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.gd-admin-select { padding: 8px 12px; border-radius: 999px; border: 1px solid var(--gd-line); background: var(--gd-raised); font-size: 13px; font-weight: 600; cursor: pointer; }
.gd-admin-btn, .gd-admin-btn-sm { display: inline-flex; align-items: center; gap: 6px; border-radius: 999px; font-weight: 700; border: 1px solid var(--gd-line); cursor: pointer; }
.gd-admin-btn { padding: 8px 14px; font-size: 13px; }
.gd-admin-btn-sm { padding: 6px 11px; font-size: 12px; }
.gd-admin-btn svg, .gd-admin-btn-sm svg { width: 14px; height: 14px; }
.gd-admin-btn-danger { color: var(--gd-coral); }
.gd-admin-btn-danger-fill { background: var(--gd-coral) !important; color: #fff !important; border-color: transparent !important; }
.gd-admin-alert { display: flex; align-items: center; gap: 8px; padding: 11px 14px; border-radius: 14px; font-size: 13px; font-weight: 600; }
.gd-admin-alert svg { width: 16px; height: 16px; flex: none; }
.gd-admin-alert--error { background: rgb(164 60 39 / 14%); border: 1px solid rgb(164 60 39 / 32%); color: var(--gd-coral); }
.gd-admin-alert--ok { background: rgb(9 100 79 / 14%); border: 1px solid rgb(9 100 79 / 32%); color: var(--gd-teal); }
.gd-admin-empty { padding: 36px 20px; text-align: center; color: var(--gd-muted); background: var(--gd-card); border: 1px solid var(--gd-rim); border-radius: 18px; }
.gd-admin-order-list { display: flex; flex-direction: column; gap: 12px; }
.gd-admin-order-card { padding: 16px; background: var(--gd-card); border: 1px solid var(--gd-rim); border-radius: 18px; display: flex; flex-direction: column; gap: 12px; }
.gd-admin-order-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding-bottom: 10px; border-bottom: 1px solid var(--gd-line); }
.gd-admin-order-title { display: flex; align-items: center; gap: 8px; font-size: 15px; }
.gd-admin-order-head small { color: var(--gd-muted); font-size: 12px; }
.gd-admin-order-controls { display: flex; align-items: center; gap: 10px; }
.gd-admin-order-total { font-size: 16px; font-weight: 800; }
.gd-admin-status { display: inline-flex; align-items: center; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; text-transform: capitalize; }
.gd-admin-status--pending { background: rgb(153 99 0 / 16%); color: var(--gd-ochre); }
.gd-admin-status--confirmed { background: rgb(38 30 27 / 12%); color: var(--gd-ink); }
.gd-admin-status--delivered { background: rgb(9 100 79 / 16%); color: var(--gd-teal); }
.gd-admin-status--cancelled { background: rgb(164 60 39 / 16%); color: var(--gd-coral); }
.gd-admin-order-body { display: grid; grid-template-columns: 1.2fr 1fr; gap: 14px; }
.gd-admin-order-items { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.gd-admin-order-items li { display: flex; justify-content: space-between; gap: 10px; padding: 6px 10px; border-radius: 10px; background: var(--gd-inner); font-size: 13px; }
.gd-admin-order-customer { display: flex; flex-direction: column; gap: 4px; padding: 8px 12px; border-radius: 12px; background: var(--gd-inner); font-size: 13px; }
.gd-admin-order-customer > div { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.gd-admin-wa-link { display: inline-flex; align-items: center; gap: 4px; color: var(--gd-teal); font-weight: 700; }
.gd-admin-wa-link svg { width: 14px; height: 14px; }
.gd-admin-order-note { color: var(--gd-ochre); font-weight: 600; }
.gd-admin-table-wrap { padding: 8px 12px; background: var(--gd-card); border: 1px solid var(--gd-rim); border-radius: 18px; overflow-x: auto; }
.gd-admin-table { inline-size: 100%; border-collapse: collapse; }
.gd-admin-table th, .gd-admin-table td { padding: 11px 10px; text-align: left; border-bottom: 1px solid var(--gd-line); vertical-align: middle; }
.gd-admin-table th { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--gd-muted); }
.gd-admin-table tr:last-child td { border-bottom: 0; }
.gd-admin-prod-cell { display: flex; align-items: center; gap: 10px; }
.gd-admin-prod-cell div { display: flex; flex-direction: column; }
.gd-admin-prod-cell small { color: var(--gd-muted); font-size: 12px; }
.gd-admin-thumb { width: 42px; height: 42px; border-radius: 10px; background: var(--gd-inner); border: 1px solid var(--gd-line); display: grid; place-items: center; overflow: hidden; flex: none; font-weight: 800; }
.gd-admin-thumb--lg { width: 72px; height: 72px; font-size: 11px; color: var(--gd-muted); }
.gd-admin-thumb img { width: 100%; height: 100%; object-fit: cover; }
.gd-admin-discount-note { display: block; color: var(--gd-teal); font-size: 11px; }
.gd-admin-stock-input { width: 84px; padding: 6px 8px; border-radius: 10px; border: 1px solid var(--gd-line); background: var(--gd-raised); font-weight: 700; }
.gd-admin-row-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.gd-admin-cust-name { display: flex; align-items: center; gap: 8px; }
.gd-admin-modal-backdrop { position: fixed; inset: 0; z-index: 100; background: rgb(15 12 10 / 48%); backdrop-filter: blur(6px); display: grid; place-items: center; padding: 16px; }
.gd-admin-modal { inline-size: min(560px, 100%); max-block-size: 90svh; overflow-y: auto; background: var(--gd-surface); color: var(--gd-ink); border: 1px solid var(--gd-rim); border-radius: 22px; padding: 20px; display: flex; flex-direction: column; gap: 14px; box-shadow: 0 24px 64px rgb(0 0 0 / 28%); }
.gd-admin-modal--sm { inline-size: min(420px, 100%); }
.gd-admin-modal-head { display: flex; align-items: center; justify-content: space-between; }
.gd-admin-modal-head h2, .gd-admin-modal h2 { font-size: 18px; font-weight: 800; }
.gd-admin-modal-text { font-size: 13px; color: var(--gd-muted); line-height: 1.5; }
.gd-admin-form { display: flex; flex-direction: column; gap: 12px; }
.gd-admin-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.gd-admin-form label:not(.gd-admin-checkbox):not(.gd-admin-upload-btn) { display: flex; flex-direction: column; gap: 5px; font-size: 12px; font-weight: 700; color: var(--gd-muted); }
.gd-admin-form input:not([type="checkbox"]):not([type="file"]), .gd-admin-form textarea { padding: 9px 11px; border-radius: 12px; border: 1px solid var(--gd-line); background: var(--gd-raised); color: var(--gd-ink); font-weight: 600; }
.gd-admin-photo-row { display: flex; align-items: center; gap: 12px; }
.gd-admin-upload-btn { display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border-radius: 999px; border: 1px solid var(--gd-line); cursor: pointer; font-weight: 700; font-size: 12px; }
.gd-admin-upload-btn svg { width: 14px; height: 14px; }
.gd-admin-checkbox { display: inline-flex; align-items: center; gap: 8px; font-weight: 700; cursor: pointer; }
.gd-admin-modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
.gd-admin-modal-actions button, .gd-admin-modal-actions a { padding: 9px 16px; border-radius: 999px; font-weight: 700; font-size: 13px; border: 1px solid var(--gd-line); }
.gd-admin-qr-box { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 14px; border-radius: 16px; background: #fff; color: #111; }
.gd-admin-qr-box img { width: 180px; height: 180px; }
.gd-admin-qr-box code { font-size: 13px; font-weight: 700; letter-spacing: 0.08em; padding: 4px 10px; background: #f2f4ec; border-radius: 8px; }
.gd-admin-store-card { padding: 24px; background: var(--gd-card); border: 1px solid var(--gd-rim); border-radius: 20px; display: flex; flex-wrap: wrap; align-items: center; gap: 24px; }
.gd-admin-store-preview { width: 140px; height: 140px; border-radius: 20px; background: var(--gd-raised); border: 1px solid var(--gd-line); display: grid; place-items: center; overflow: hidden; padding: 12px; }
.gd-admin-store-preview img { max-width: 100%; max-height: 100%; object-fit: contain; }
.gd-admin-default-logo { display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; color: var(--gd-muted); font-size: 12px; }
.gd-admin-default-logo svg { width: 28px; height: 28px; }
.gd-admin-store-copy { flex: 1 1 260px; display: flex; flex-direction: column; gap: 10px; }
.gd-admin-store-copy h3 { font-size: 18px; font-weight: 800; }
.gd-admin-store-copy p { font-size: 13px; color: var(--gd-muted); line-height: 1.5; max-width: 48ch; }
@media (max-width: 760px) {
  .gd-admin-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .gd-admin-order-body, .gd-admin-form-grid { grid-template-columns: 1fr; }
}
.gd-dash-gauge-row { display: flex; flex-wrap: wrap; align-items: center; gap: 24px; }
.gd-dash-gauge-svg-wrap { position: relative; width: 210px; height: 120px; flex: none; }
.gd-dash-gauge-svg { width: 100%; height: 100%; display: block; }
.gd-dash-gauge-score { position: absolute; inset: auto 0 10px; display: flex; flex-direction: column; align-items: center; }
.gd-dash-gauge-score strong { font-size: 32px; font-weight: 850; line-height: 1; letter-spacing: -0.04em; }
.gd-dash-gauge-score span { font-size: 11px; color: var(--gd-muted); margin-top: 3px; }
.gd-dash-gauge-copy { flex: 1 1 240px; display: flex; flex-direction: column; gap: 6px; }
.gd-dash-gauge-copy h3 { font-size: 17px; font-weight: 800; }
.gd-dash-gauge-copy p { font-size: 13px; color: var(--gd-muted); line-height: 1.5; max-width: 48ch; }
.gd-dash-heatmap { display: flex; flex-direction: column; gap: 6px; overflow: visible; padding-top: 8px; }
.gd-dash-heat-legend { display: inline-flex; align-items: center; gap: 4px; font-size: 10px; font-weight: 700; color: var(--gd-muted); }
.gd-dash-heat-legend i { width: 10px; height: 10px; border-radius: 3px; border: 1px solid var(--gd-line); }
.gd-dash-heat-head, .gd-dash-heat-row { display: grid; grid-template-columns: 96px repeat(7, minmax(26px, 1fr)); gap: 6px; align-items: center; }
.gd-dash-heat-head span { text-align: center; font-size: 10px; font-weight: 700; color: var(--gd-muted); }
.gd-dash-heat-label { font-size: 10px; font-weight: 700; color: var(--gd-muted); white-space: nowrap; }
.gd-dash-heat-cell-wrap { position: relative; }
.gd-dash-heat-cell { width: 100%; height: 30px; border-radius: 8px; border: 1px solid var(--gd-line); cursor: pointer; transition: transform .15s ease, box-shadow .15s ease; }
.gd-dash-heat-cell:hover, .gd-dash-heat-cell.is-active { transform: scale(1.04); box-shadow: 0 0 0 2px var(--gd-pick), 0 4px 12px rgb(0 0 0 / 18%); z-index: 2; position: relative; }
.gd-dash-heat-tooltip { position: absolute; bottom: calc(100% + 8px); left: 50%; transform: translateX(-50%); background: #141b16; color: #fff; padding: 6px 10px; border-radius: 10px; white-space: nowrap; z-index: 15; pointer-events: none; box-shadow: 0 8px 20px rgb(0 0 0 / 28%); display: flex; flex-direction: column; gap: 1px; font-size: 11px; }
.gd-dash-heat-tooltip strong { font-weight: 800; }
.gd-dash-heat-tooltip span { font-size: 10px; opacity: 0.78; }
.gd-dash-donut-wrap { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; margin-top: 8px; }
.gd-ord-controls { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
.gd-ord-tabs { display: inline-flex; flex-wrap: wrap; gap: 4px; padding: 4px; border-radius: 999px; background: var(--gd-inner); border: 1px solid var(--gd-line); }
.gd-ord-tab { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; border: 0; background: transparent; font-size: 12px; font-weight: 700; color: var(--gd-muted); cursor: pointer; }
.gd-ord-tab.is-active { background: var(--gd-pick); color: var(--gd-pick-ink); box-shadow: 0 2px 6px rgb(var(--gd-dark-shadow) / 12%); }
.gd-ord-tab i { font-style: normal; font-size: 11px; padding: 1px 6px; border-radius: 999px; background: var(--gd-track); color: var(--gd-ink); }
.gd-ord-cust { display: flex; align-items: center; gap: 10px; }
.gd-ord-cust div { display: flex; flex-direction: column; max-width: 240px; }
.gd-ord-cust small { color: var(--gd-muted); font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gd-ord-avatar { width: 32px; height: 32px; border-radius: 999px; background: var(--gd-inner); border: 1px solid var(--gd-line); display: grid; place-items: center; font-size: 11px; font-weight: 800; flex: none; }
.gd-ord-detail-row td { background: var(--gd-inner); padding: 12px 14px; }
.gd-ord-detail-box { display: flex; flex-wrap: wrap; gap: 14px; align-items: flex-start; justify-content: space-between; }
.gd-ord-detail-meta { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--gd-muted); max-width: 340px; }
.gd-treemap-summary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-bottom: 14px; }
.gd-treemap-summary div { padding: 10px 12px; border-radius: 14px; background: var(--gd-inner); border: 1px solid var(--gd-line); display: flex; flex-direction: column; gap: 3px; }
.gd-treemap-summary span { font-size: 11px; color: var(--gd-muted); font-weight: 700; }
.gd-treemap-summary strong { font-size: 20px; font-weight: 850; letter-spacing: -0.02em; }
.gd-treemap-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
.gd-treemap-tile { position: relative; min-height: 112px; border-radius: 16px; padding: 14px; display: flex; flex-direction: column; justify-content: space-between; box-shadow: 0 8px 20px rgb(0 0 0 / 12%); transition: transform .18s ease; }
.gd-treemap-tile:hover { transform: translateY(-2px); }
.gd-treemap-name { font-size: 11px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.92; }
.gd-treemap-bottom { display: flex; align-items: flex-end; justify-content: space-between; gap: 8px; }
.gd-treemap-bottom strong { font-size: 28px; font-weight: 850; line-height: 1; }
.gd-treemap-bottom span { font-size: 11px; font-weight: 800; padding: 3px 8px; border-radius: 999px; background: rgb(0 0 0 / 28%); color: #fff; }
.gd-treemap-tooltip { position: absolute; top: 8px; right: 8px; background: #141b16; color: #fff; padding: 6px 10px; border-radius: 10px; font-size: 11px; z-index: 10; box-shadow: 0 8px 20px rgb(0 0 0 / 30%); display: flex; flex-direction: column; gap: 2px; pointer-events: none; }
.gd-radar-wrap { position: relative; max-width: 340px; margin: 8px auto; }
.gd-radar-svg { width: 100%; height: auto; display: block; overflow: visible; }
.gd-radar-label { font-size: 10px; font-weight: 700; fill: var(--gd-muted); }
.gd-radar-tooltip { position: absolute; transform: translate(-50%, -120%); background: #141b16; color: #fff; padding: 6px 10px; border-radius: 10px; font-size: 11px; white-space: nowrap; pointer-events: none; z-index: 10; box-shadow: 0 8px 20px rgb(0 0 0 / 28%); display: flex; flex-direction: column; gap: 2px; }
.gd-radar-tooltip span { display: inline-flex; align-items: center; gap: 5px; font-size: 10px; }
.gd-radar-tooltip i { width: 7px; height: 7px; border-radius: 50%; background: var(--gd-teal); }
.gd-radar-footer { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; padding-top: 12px; border-top: 1px solid var(--gd-line); }
.gd-radar-footer div { display: flex; flex-direction: column; gap: 2px; }
.gd-radar-footer span { font-size: 11px; color: var(--gd-muted); }
.gd-radar-footer strong { font-size: 18px; font-weight: 850; }
.gd-welcome-title { font-family: Georgia, "Times New Roman", serif; font-style: italic; font-size: clamp(26px, 3vw, 34px); font-weight: 600; letter-spacing: -0.02em; line-height: 1.15; }
.gd-top-avatar-pill { display: inline-flex; align-items: center; gap: 9px; padding: 3px 12px 3px 4px; border-radius: 999px; border: 1px solid var(--gd-line); background: var(--gd-raised); box-shadow: inset 0 1px 0 var(--gd-gloss); transition: transform .16s ease, border-color .16s ease; max-width: 210px; text-align: left; }
.gd-top-avatar-pill:hover { transform: translateY(-1px); border-color: var(--gd-teal); }
.gd-top-avatar-ring { width: 32px; height: 32px; border-radius: 999px; border: 2px solid #d97706; overflow: hidden; flex: none; display: grid; place-items: center; background: var(--gd-pick); }
.gd-top-avatar-text { display: flex; flex-direction: column; min-width: 0; line-height: 1.15; }
.gd-top-avatar-text strong { font-size: 11px; font-weight: 800; color: #d97706; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-transform: uppercase; letter-spacing: 0.02em; }
.gd-top-avatar-text small { font-size: 10px; color: var(--gd-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gd-profile-wrap { display: grid; gap: 16px; }
.gd-profile-tophead { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px; }
.gd-profile-eyebrow { display: block; font-size: 10px; font-weight: 850; letter-spacing: 0.14em; color: #d97706; margin-bottom: 4px; }
.gd-profile-title { font-size: 22px; font-weight: 850; letter-spacing: -0.02em; }
.gd-profile-sub { font-size: 13px; color: var(--gd-muted); margin-top: 4px; }
.gd-profile-signout { display: inline-flex; align-items: center; gap: 7px; padding: 8px 14px; border-radius: 12px; border: 1px solid rgb(180 50 40 / 35%); background: rgb(180 50 40 / 10%); color: var(--gd-coral); font-size: 12px; font-weight: 700; }
.gd-profile-signout:hover { background: rgb(180 50 40 / 18%); }
.gd-profile-card { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; padding: 18px 20px; }
.gd-profile-identity { display: flex; align-items: center; gap: 16px; min-width: 0; }
.gd-profile-avatar-box { position: relative; width: 76px; height: 76px; flex: none; }
.gd-profile-avatar-frame { width: 76px; height: 76px; border-radius: 18px; overflow: hidden; border: 2px solid var(--gd-line); background: var(--gd-inner); display: grid; place-items: center; }
.gd-profile-cam-btn { position: absolute; right: -6px; bottom: -6px; width: 28px; height: 28px; border-radius: 999px; border: 2px solid var(--gd-surface); background: #d97706; color: #fff; display: grid; place-items: center; box-shadow: 0 4px 10px rgb(0 0 0 / 25%); }
.gd-profile-cam-btn:hover { filter: brightness(1.1); }
.gd-profile-meta { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.gd-profile-name-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.gd-profile-name-row h3 { font-size: 18px; font-weight: 850; letter-spacing: -0.01em; }
.gd-profile-pill { font-size: 10px; font-weight: 850; letter-spacing: 0.06em; padding: 3px 9px; border-radius: 999px; }
.gd-profile-pill--active { background: rgb(9 100 79 / 16%); color: var(--gd-teal); border: 1px solid rgb(9 100 79 / 30%); }
.gd-profile-pill--role { background: rgb(217 119 6 / 16%); color: #b45309; border: 1px solid rgb(217 119 6 / 30%); }
.gd-app[data-theme="dark"] .gd-profile-pill--role { color: #fbbf24; }
.gd-profile-contact { font-size: 13px; color: var(--gd-muted); }
.gd-profile-note { font-size: 11px; color: var(--gd-muted); opacity: 0.85; }
.gd-profile-idbox { padding: 10px 14px; border-radius: 14px; border: 1px solid var(--gd-line); background: var(--gd-inner); display: flex; flex-direction: column; gap: 4px; }
.gd-profile-idlabel { font-size: 10px; font-weight: 800; letter-spacing: 0.1em; color: var(--gd-muted); }
.gd-profile-idrow { display: flex; align-items: center; gap: 10px; }
.gd-profile-idrow code { font-size: 13px; font-weight: 700; }
.gd-profile-details { padding: 18px 20px; }
.gd-profile-details-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-bottom: 12px; margin-bottom: 14px; border-bottom: 1px solid var(--gd-line); }
.gd-profile-details-title { display: flex; align-items: center; gap: 8px; }
.gd-profile-details-title h3 { font-size: 15px; font-weight: 800; }
.gd-profile-edit-btn { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 10px; border: 1px solid rgb(217 119 6 / 38%); background: rgb(217 119 6 / 12%); color: #b45309; font-size: 12px; font-weight: 700; }
.gd-app[data-theme="dark"] .gd-profile-edit-btn { color: #fbbf24; }
.gd-profile-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
@media (max-width: 720px) {
  .gd-profile-grid { grid-template-columns: 1fr; }
  .gd-top-avatar-text { display: none; }
  .gd-top-avatar-pill { padding: 3px; }
}
@media (max-width: 520px) {
  .gd-treemap-summary { grid-template-columns: 1fr; }
  .gd-top-actions { gap: 4px; }
  .gd-top-actions .gd-icon-button { width: 36px; min-inline-size: 36px; min-block-size: 36px; }
  .gd-top-pill { padding-inline: 9px; }
}
.gd-profile-field { display: flex; flex-direction: column; gap: 6px; }
.gd-profile-field label { font-size: 11px; font-weight: 750; color: var(--gd-muted); }
.gd-profile-field small { font-size: 11px; color: var(--gd-muted); opacity: 0.85; }
.gd-profile-field input { height: 40px; border-radius: 12px; border: 1px solid var(--gd-line); background: var(--gd-raised); padding: 0 12px; font-size: 13px; font-weight: 650; }
.gd-profile-readonly { min-height: 40px; border-radius: 12px; border: 1px solid var(--gd-line); background: var(--gd-inner); padding: 8px 12px; display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; font-weight: 700; }
.gd-profile-inline-edit { display: inline-flex; align-items: center; gap: 4px; border: none; background: transparent; color: var(--gd-muted); font-size: 11px; font-weight: 700; }
.gd-profile-verified { display: inline-flex; align-items: center; gap: 4px; color: var(--gd-teal); font-size: 11px; font-weight: 750; }
.gd-profile-role-note { display: inline-flex; align-items: center; gap: 5px; color: #b45309; font-size: 11px; font-weight: 750; }
.gd-app[data-theme="dark"] .gd-profile-role-note { color: #fbbf24; }
.gd-profile-form-actions { grid-column: 1 / -1; display: flex; align-items: center; gap: 10px; padding-top: 4px; }
.gd-avatar-modal { max-inline-size: min(calc(100% - 26px), 520px); }
.gd-avatar-modal-inner { display: grid; gap: 14px; }
.gd-avatar-modal-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.gd-avatar-modal-titlewrap { display: flex; align-items: center; gap: 10px; }
.gd-avatar-modal-titlewrap h2 { font-size: 19px; font-weight: 850; letter-spacing: -0.02em; }
.gd-avatar-modal-titlewrap p { font-size: 12px; color: var(--gd-muted); margin-top: 2px; }
.gd-avatar-modal-icon { width: 34px; height: 34px; border-radius: 10px; background: rgb(217 119 6 / 14%); color: #d97706; display: grid; place-items: center; flex: none; }
.gd-avatar-preview-card { display: flex; align-items: center; gap: 14px; padding: 12px; border-radius: 14px; border: 1px solid var(--gd-line); background: var(--gd-inner); }
.gd-avatar-preview-thumb { width: 54px; height: 54px; border-radius: 14px; overflow: hidden; border: 2px solid #d97706; flex: none; display: grid; place-items: center; }
.gd-avatar-preview-card p { font-size: 12px; color: var(--gd-muted); margin: 2px 0; }
.gd-avatar-verified-tag { font-size: 11px; font-weight: 700; color: var(--gd-teal); }
.gd-avatar-tabs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; padding: 4px; border-radius: 12px; background: var(--gd-inner); border: 1px solid var(--gd-line); }
.gd-avatar-tabs button { border: none; background: transparent; padding: 7px 10px; border-radius: 9px; font-size: 12px; font-weight: 700; color: var(--gd-muted); }
.gd-avatar-tabs button[aria-selected="true"] { background: var(--gd-pick); color: var(--gd-pick-ink); box-shadow: 0 2px 6px rgb(0 0 0 / 12%); }
.gd-avatar-preset-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
@media (max-width: 520px) { .gd-avatar-preset-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.gd-avatar-preset-btn { display: flex; flex-direction: column; align-items: center; gap: 7px; padding: 10px 6px; border-radius: 14px; border: 1px solid var(--gd-line); background: var(--gd-inner); font-size: 11px; font-weight: 700; transition: transform .15s ease, border-color .15s ease; }
.gd-avatar-preset-btn:hover { transform: translateY(-2px); border-color: #d97706; }
.gd-avatar-preset-btn.is-selected { border-color: var(--gd-teal); background: rgb(9 100 79 / 10%); }
.gd-avatar-preset-circle { width: 44px; height: 44px; border-radius: 999px; overflow: hidden; display: grid; place-items: center; }
.gd-avatar-upload-box { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 10px; padding: 22px 16px; border-radius: 14px; border: 1px dashed var(--gd-line); background: var(--gd-inner); }
.gd-avatar-upload-box p { font-size: 12px; color: var(--gd-muted); }
.gd-avatar-error { font-size: 12px; font-weight: 700; color: var(--gd-coral); padding: 8px 10px; border-radius: 10px; background: rgb(180 50 40 / 12%); }
.gd-ord-controls { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
.gd-ord-tabs { display: inline-flex; flex-wrap: wrap; gap: 4px; padding: 4px; border-radius: 999px; background: var(--gd-inner); border: 1px solid var(--gd-line); }
.gd-ord-tab { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; border: 0; background: transparent; font-size: 12px; font-weight: 700; color: var(--gd-muted); cursor: pointer; }
.gd-ord-tab.is-active { background: var(--gd-pick); color: var(--gd-pick-ink); box-shadow: 0 2px 6px rgb(var(--gd-dark-shadow) / 12%); }
.gd-ord-tab i { font-style: normal; font-size: 11px; padding: 1px 6px; border-radius: 999px; background: var(--gd-track); color: var(--gd-ink); }
.gd-ord-cust { display: flex; align-items: center; gap: 10px; }
.gd-ord-cust div { display: flex; flex-direction: column; max-width: 240px; }
.gd-ord-cust small { color: var(--gd-muted); font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gd-ord-avatar { width: 32px; height: 32px; border-radius: 999px; background: var(--gd-inner); border: 1px solid var(--gd-line); display: grid; place-items: center; font-size: 11px; font-weight: 800; flex: none; }
.gd-ord-detail-row td { background: var(--gd-inner); padding: 12px 14px; }
.gd-ord-detail-box { display: flex; flex-wrap: wrap; gap: 14px; align-items: flex-start; justify-content: space-between; }
.gd-ord-detail-meta { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--gd-muted); max-width: 340px; }
.gd-treemap-summary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-bottom: 14px; }
.gd-treemap-summary div { padding: 10px 12px; border-radius: 14px; background: var(--gd-inner); border: 1px solid var(--gd-line); display: flex; flex-direction: column; gap: 3px; }
.gd-treemap-summary span { font-size: 11px; color: var(--gd-muted); font-weight: 700; }
.gd-treemap-summary strong { font-size: 20px; font-weight: 850; letter-spacing: -0.02em; }
.gd-treemap-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
.gd-treemap-tile { position: relative; min-height: 112px; border-radius: 16px; padding: 14px; display: flex; flex-direction: column; justify-content: space-between; box-shadow: 0 8px 20px rgb(0 0 0 / 12%); transition: transform .18s ease; }
.gd-treemap-tile:hover { transform: translateY(-2px); }
.gd-treemap-name { font-size: 11px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.92; }
.gd-treemap-bottom { display: flex; align-items: flex-end; justify-content: space-between; gap: 8px; }
.gd-treemap-bottom strong { font-size: 28px; font-weight: 850; line-height: 1; }
.gd-treemap-bottom span { font-size: 11px; font-weight: 800; padding: 3px 8px; border-radius: 999px; background: rgb(0 0 0 / 28%); color: #fff; }
.gd-treemap-tooltip { position: absolute; top: 8px; right: 8px; background: #141b16; color: #fff; padding: 6px 10px; border-radius: 10px; font-size: 11px; z-index: 10; box-shadow: 0 8px 20px rgb(0 0 0 / 30%); display: flex; flex-direction: column; gap: 2px; pointer-events: none; }
.gd-radar-wrap { position: relative; max-width: 340px; margin: 8px auto; }
.gd-radar-svg { width: 100%; height: auto; display: block; overflow: visible; }
.gd-radar-label { font-size: 10px; font-weight: 700; fill: var(--gd-muted); }
.gd-radar-tooltip { position: absolute; transform: translate(-50%, -120%); background: #141b16; color: #fff; padding: 6px 10px; border-radius: 10px; font-size: 11px; white-space: nowrap; pointer-events: none; z-index: 10; box-shadow: 0 8px 20px rgb(0 0 0 / 28%); display: flex; flex-direction: column; gap: 2px; }
.gd-radar-tooltip span { display: inline-flex; align-items: center; gap: 5px; font-size: 10px; }
.gd-radar-tooltip i { width: 7px; height: 7px; border-radius: 50%; background: var(--gd-teal); }
.gd-radar-footer { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; padding-top: 12px; border-top: 1px solid var(--gd-line); }
.gd-radar-footer div { display: flex; flex-direction: column; gap: 2px; }
.gd-radar-footer span { font-size: 11px; color: var(--gd-muted); }
.gd-radar-footer strong { font-size: 18px; font-weight: 850; }
.gd-welcome-title { font-family: Georgia, "Times New Roman", serif; font-style: italic; font-size: clamp(26px, 3vw, 34px); font-weight: 600; letter-spacing: -0.02em; line-height: 1.15; }
.gd-top-avatar-pill { display: inline-flex; align-items: center; gap: 9px; padding: 3px 12px 3px 4px; border-radius: 999px; border: 1px solid var(--gd-line); background: var(--gd-raised); box-shadow: inset 0 1px 0 var(--gd-gloss); transition: transform .16s ease, border-color .16s ease; max-width: 210px; text-align: left; }
.gd-top-avatar-pill:hover { transform: translateY(-1px); border-color: var(--gd-teal); }
.gd-top-avatar-ring { width: 32px; height: 32px; border-radius: 999px; border: 2px solid #d97706; overflow: hidden; flex: none; display: grid; place-items: center; background: var(--gd-pick); }
.gd-top-avatar-text { display: flex; flex-direction: column; min-width: 0; line-height: 1.15; }
.gd-top-avatar-text strong { font-size: 11px; font-weight: 800; color: #d97706; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-transform: uppercase; letter-spacing: 0.02em; }
.gd-top-avatar-text small { font-size: 10px; color: var(--gd-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gd-profile-wrap { display: grid; gap: 16px; }
.gd-profile-tophead { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px; }
.gd-profile-eyebrow { display: block; font-size: 10px; font-weight: 850; letter-spacing: 0.14em; color: #d97706; margin-bottom: 4px; }
.gd-profile-title { font-size: 22px; font-weight: 850; letter-spacing: -0.02em; }
.gd-profile-sub { font-size: 13px; color: var(--gd-muted); margin-top: 4px; }
.gd-profile-signout { display: inline-flex; align-items: center; gap: 7px; padding: 8px 14px; border-radius: 12px; border: 1px solid rgb(180 50 40 / 35%); background: rgb(180 50 40 / 10%); color: var(--gd-coral); font-size: 12px; font-weight: 700; }
.gd-profile-signout:hover { background: rgb(180 50 40 / 18%); }
.gd-profile-card { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; padding: 18px 20px; }
.gd-profile-identity { display: flex; align-items: center; gap: 16px; min-width: 0; }
.gd-profile-avatar-box { position: relative; width: 76px; height: 76px; flex: none; }
.gd-profile-avatar-frame { width: 76px; height: 76px; border-radius: 18px; overflow: hidden; border: 2px solid var(--gd-line); background: var(--gd-inner); display: grid; place-items: center; }
.gd-profile-cam-btn { position: absolute; right: -6px; bottom: -6px; width: 28px; height: 28px; border-radius: 999px; border: 2px solid var(--gd-surface); background: #d97706; color: #fff; display: grid; place-items: center; box-shadow: 0 4px 10px rgb(0 0 0 / 25%); }
.gd-profile-cam-btn:hover { filter: brightness(1.1); }
.gd-profile-meta { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.gd-profile-name-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.gd-profile-name-row h3 { font-size: 18px; font-weight: 850; letter-spacing: -0.01em; }
.gd-profile-pill { font-size: 10px; font-weight: 850; letter-spacing: 0.06em; padding: 3px 9px; border-radius: 999px; }
.gd-profile-pill--active { background: rgb(9 100 79 / 16%); color: var(--gd-teal); border: 1px solid rgb(9 100 79 / 30%); }
.gd-profile-pill--role { background: rgb(217 119 6 / 16%); color: #b45309; border: 1px solid rgb(217 119 6 / 30%); }
.gd-app[data-theme="dark"] .gd-profile-pill--role { color: #fbbf24; }
.gd-profile-contact { font-size: 13px; color: var(--gd-muted); }
.gd-profile-note { font-size: 11px; color: var(--gd-muted); opacity: 0.85; }
.gd-profile-idbox { padding: 10px 14px; border-radius: 14px; border: 1px solid var(--gd-line); background: var(--gd-inner); display: flex; flex-direction: column; gap: 4px; }
.gd-profile-idlabel { font-size: 10px; font-weight: 800; letter-spacing: 0.1em; color: var(--gd-muted); }
.gd-profile-idrow { display: flex; align-items: center; gap: 10px; }
.gd-profile-idrow code { font-size: 13px; font-weight: 700; }
.gd-profile-details { padding: 18px 20px; }
.gd-profile-details-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-bottom: 12px; margin-bottom: 14px; border-bottom: 1px solid var(--gd-line); }
.gd-profile-details-title { display: flex; align-items: center; gap: 8px; }
.gd-profile-details-title h3 { font-size: 15px; font-weight: 800; }
.gd-profile-edit-btn { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 10px; border: 1px solid rgb(217 119 6 / 38%); background: rgb(217 119 6 / 12%); color: #b45309; font-size: 12px; font-weight: 700; }
.gd-app[data-theme="dark"] .gd-profile-edit-btn { color: #fbbf24; }
.gd-profile-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
@media (max-width: 720px) {
  .gd-profile-grid { grid-template-columns: 1fr; }
  .gd-top-avatar-text { display: none; }
  .gd-top-avatar-pill { padding: 3px; }
}
@media (max-width: 520px) {
  .gd-treemap-summary { grid-template-columns: 1fr; }
  .gd-top-actions { gap: 4px; }
  .gd-top-actions .gd-icon-button { width: 36px; min-inline-size: 36px; min-block-size: 36px; }
  .gd-top-pill { padding-inline: 9px; }
}
.gd-profile-field { display: flex; flex-direction: column; gap: 6px; }
.gd-profile-field label { font-size: 11px; font-weight: 750; color: var(--gd-muted); }
.gd-profile-field small { font-size: 11px; color: var(--gd-muted); opacity: 0.85; }
.gd-profile-field input { height: 40px; border-radius: 12px; border: 1px solid var(--gd-line); background: var(--gd-raised); padding: 0 12px; font-size: 13px; font-weight: 650; }
.gd-profile-readonly { min-height: 40px; border-radius: 12px; border: 1px solid var(--gd-line); background: var(--gd-inner); padding: 8px 12px; display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; font-weight: 700; }
.gd-profile-inline-edit { display: inline-flex; align-items: center; gap: 4px; border: none; background: transparent; color: var(--gd-muted); font-size: 11px; font-weight: 700; }
.gd-profile-verified { display: inline-flex; align-items: center; gap: 4px; color: var(--gd-teal); font-size: 11px; font-weight: 750; }
.gd-profile-role-note { display: inline-flex; align-items: center; gap: 5px; color: #b45309; font-size: 11px; font-weight: 750; }
.gd-app[data-theme="dark"] .gd-profile-role-note { color: #fbbf24; }
.gd-profile-form-actions { grid-column: 1 / -1; display: flex; align-items: center; gap: 10px; padding-top: 4px; }
.gd-avatar-modal { max-inline-size: min(calc(100% - 26px), 520px); }
.gd-avatar-modal-inner { display: grid; gap: 14px; }
.gd-avatar-modal-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.gd-avatar-modal-titlewrap { display: flex; align-items: center; gap: 10px; }
.gd-avatar-modal-titlewrap h2 { font-size: 19px; font-weight: 850; letter-spacing: -0.02em; }
.gd-avatar-modal-titlewrap p { font-size: 12px; color: var(--gd-muted); margin-top: 2px; }
.gd-avatar-modal-icon { width: 34px; height: 34px; border-radius: 10px; background: rgb(217 119 6 / 14%); color: #d97706; display: grid; place-items: center; flex: none; }
.gd-avatar-preview-card { display: flex; align-items: center; gap: 14px; padding: 12px; border-radius: 14px; border: 1px solid var(--gd-line); background: var(--gd-inner); }
.gd-avatar-preview-thumb { width: 54px; height: 54px; border-radius: 14px; overflow: hidden; border: 2px solid #d97706; flex: none; display: grid; place-items: center; }
.gd-avatar-preview-card p { font-size: 12px; color: var(--gd-muted); margin: 2px 0; }
.gd-avatar-verified-tag { font-size: 11px; font-weight: 700; color: var(--gd-teal); }
.gd-avatar-tabs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; padding: 4px; border-radius: 12px; background: var(--gd-inner); border: 1px solid var(--gd-line); }
.gd-avatar-tabs button { border: none; background: transparent; padding: 7px 10px; border-radius: 9px; font-size: 12px; font-weight: 700; color: var(--gd-muted); }
.gd-avatar-tabs button[aria-selected="true"] { background: var(--gd-pick); color: var(--gd-pick-ink); box-shadow: 0 2px 6px rgb(0 0 0 / 12%); }
.gd-avatar-preset-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
@media (max-width: 520px) { .gd-avatar-preset-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.gd-avatar-preset-btn { display: flex; flex-direction: column; align-items: center; gap: 7px; padding: 10px 6px; border-radius: 14px; border: 1px solid var(--gd-line); background: var(--gd-inner); font-size: 11px; font-weight: 700; transition: transform .15s ease, border-color .15s ease; }
.gd-avatar-preset-btn:hover { transform: translateY(-2px); border-color: #d97706; }
.gd-avatar-preset-btn.is-selected { border-color: var(--gd-teal); background: rgb(9 100 79 / 10%); }
.gd-avatar-preset-circle { width: 44px; height: 44px; border-radius: 999px; overflow: hidden; display: grid; place-items: center; }
.gd-avatar-upload-box { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 10px; padding: 22px 16px; border-radius: 14px; border: 1px dashed var(--gd-line); background: var(--gd-inner); }
.gd-avatar-upload-box p { font-size: 12px; color: var(--gd-muted); }
.gd-avatar-error { font-size: 12px; font-weight: 700; color: var(--gd-coral); padding: 8px 10px; border-radius: 10px; background: rgb(180 50 40 / 12%); }
`;

const periods = ["7 days", "30 days", "90 days"] as const;
type Period = typeof periods[number];

const analytics = {
  "7 days": {
    revenue: 11600, orders: 319, visitors: 2184, refunds: 14, automation: 304, subscribers: 1847,
    revenueChange: "+4.7%", orderChange: "+7.4%", visitorChange: "+5.2%", refundChange: "−8.0%",
    axis: ["Tue", "Wed", "Thu", "Fri", "Sat", "Sun", "Mon"],
    collected: [1.2, 1.5, 1.35, 1.9, 1.59, 1.72, 2.34],
    costs: [.8, .92, .72, .85, 1.04, 1.01, .84],
    desktop: [58, 63, 61, 57, 59, 64, 60],
    devices: [54, 38, 8],
  },
  "30 days": {
    revenue: 47200, orders: 1328, visitors: 8344, refunds: 56, automation: 1284, subscribers: 1847,
    revenueChange: "+8.3%", orderChange: "+12.2%", visitorChange: "+9.0%", refundChange: "−3.4%",
    axis: ["Oct 19", "Oct 24", "Oct 29", "Nov 3", "Nov 8", "Nov 13", "Nov 17"],
    collected: [5.5, 6.4, 5.2, 7.6, 6.8, 7.1, 8.6],
    costs: [4.3, 4.85, 4.52, 4.2, 5.85, 5.15, 5.5],
    desktop: [66, 57, 64, 58, 60, 55, 61],
    devices: [56, 36, 8],
  },
  "90 days": {
    revenue: 126100, orders: 3728, visitors: 24132, refunds: 162, automation: 3562, subscribers: 1847,
    revenueChange: "+13.4%", orderChange: "+17.5%", visitorChange: "+11.6%", refundChange: "−5.2%",
    axis: ["Aug 20", "Sep 4", "Sep 19", "Oct 4", "Oct 19", "Nov 3", "Nov 17"],
    collected: [13.7, 16.2, 15.4, 16.8, 18.6, 20.4, 25],
    costs: [10.2, 11.2, 12.1, 11.16, 13.4, 13.1, 14.9],
    desktop: [64, 62, 59, 53, 56, 63, 57],
    devices: [58, 33, 9],
  },
} satisfies Record<Period, {
  revenue: number; orders: number; visitors: number; refunds: number; automation: number; subscribers: number;
  revenueChange: string; orderChange: string; visitorChange: string; refundChange: string;
  axis: string[]; collected: number[]; costs: number[]; desktop: number[]; devices: number[];
}>;

const automationActivity = [
  { label: "Tue", complete: 108, review: 10 },
  { label: "Wed", complete: 176, review: 11 },
  { label: "Thu", complete: 138, review: 14 },
  { label: "Fri", complete: 213, review: 19 },
  { label: "Sat", complete: 155, review: 12 },
  { label: "Sun", complete: 161, review: 15 },
  { label: "Mon", complete: 238, review: 14 },
];

type WorkStatus = "Needs review" | "Scheduled" | "Running" | "Exceptions";
const workStatuses: WorkStatus[] = ["Needs review", "Scheduled", "Running", "Exceptions"];

type WorkItem = {
  id: string;
  name: string;
  description: string;
  tool: string;
  owner: string;
  status: WorkStatus;
  timestamp: string;
};

const initialWork: WorkItem[] = [
  { id: "OP-241", name: "Refund approval", description: "A refund exception is ready for the owner to review.", tool: "Stripe", owner: "Finance", status: "Needs review", timestamp: "10:42" },
  { id: "OP-238", name: "Send cap review", description: "Review the first batch size for the renewal campaign.", tool: "HubSpot", owner: "Marketing", status: "Needs review", timestamp: "10:16" },
  { id: "OP-235", name: "Inventory check", description: "Review 23 low-stock items for the next supplier order.", tool: "Shopify", owner: "Operations", status: "Scheduled", timestamp: "15:00" },
  { id: "OP-234", name: "Executive summary", description: "Compile revenue, customer support and campaign performance.", tool: "Reports", owner: "Analytics", status: "Scheduled", timestamp: "Fri 09:00" },
  { id: "OP-232", name: "Sync 142 orders", description: "Update CRM and fulfillment records with validated orders.", tool: "Shopify", owner: "Operations", status: "Running", timestamp: "09:52" },
  { id: "OP-229", name: "Lead enrichment", description: "Match recent support requests to the sales pipeline.", tool: "HubSpot", owner: "Sales", status: "Running", timestamp: "09:23" },
  { id: "OP-227", name: "Duplicate account", description: "Two CRM entries share a billing address. Updates are on hold.", tool: "Salesforce", owner: "Operations", status: "Exceptions", timestamp: "09:06" },
  { id: "OP-223", name: "Calendar access", description: "The scheduling connector needs an owner to restore write access.", tool: "Google", owner: "Marketing", status: "Exceptions", timestamp: "08:41" },
];

const recentActivity = [
  { id: "ACT-108", event: "Order records validated", source: "Shopify", status: "Complete", time: "10:38" },
  { id: "ACT-107", event: "Refund sent to review", source: "Stripe", status: "Needs review", time: "10:24" },
  { id: "ACT-106", event: "Renewal sequence scheduled", source: "HubSpot", status: "Scheduled", time: "10:07" },
  { id: "ACT-105", event: "Support digest delivered", source: "Reports", status: "Complete", time: "09:51" },
  { id: "ACT-104", event: "Account match paused", source: "Salesforce", status: "Exceptions", time: "09:06" },
] as const;

const number = new Intl.NumberFormat("en-US");
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format;
const usdCompact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format;

type ChartTone = "coral" | "ink" | "teal" | "ochre";
type CountFormat = "number" | "usd" | "compact" | "percent";

const formatCount: Record<CountFormat, (value: number) => string> = {
  number: value => number.format(Math.round(value)),
  usd,
  compact: usdCompact,
  percent: value => `${value.toFixed(1)}%`,
};

function Counter({ value, format = "number" }: { value: number; format?: CountFormat }) {
  const text = formatCount[format](value);
  return <>
    <span data-gd-count={value} data-format={format} aria-hidden="true">{text}</span>
    <span className="gd-sr">{text}</span>
  </>;
}

function Legend({ entries }: { entries: { label: string; tone: ChartTone }[] }) {
  return <div className="gd-legend">{entries.map(({ label, tone }) => (
    <span key={label}><i data-tone={tone} aria-hidden="true" />{label}</span>
  ))}</div>;
}

type Stack = { label: string; lower: number; upper: number };

function StackChart({ items, labels, tones, format, title }: {
  items: Stack[];
  labels: [string, string];
  tones: [ChartTone, ChartTone];
  format: (value: number) => string;
  title: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...items.map(item => item.lower + item.upper)) * 1.11;
  const selected = active === null ? undefined : items[active];

  return <figure className="gd-stack" aria-label={title}>
    <div className="gd-stack-meta">
      <Legend entries={labels.map((label, index) => ({ label, tone: tones[index] }))} />
      {selected && <span className="gd-chart-readout">{selected.label} · {format(selected.lower + selected.upper)}</span>}
    </div>
    <div className="gd-stack-plot" style={{ "--gd-series-count": items.length } as CSSProperties} onMouseLeave={() => setActive(null)}>
      {items.map((item, index) => (
        <button type="button" className="gd-stack-column" key={item.label}
          aria-label={`${item.label}: ${format(item.lower)} ${labels[0]}, ${format(item.upper)} ${labels[1]}`}
          aria-pressed={active === index}
          onFocus={() => setActive(index)} onBlur={() => setActive(null)}
          onMouseEnter={() => setActive(index)} onClick={() => setActive(index)}>
          <span className="gd-stack-track" aria-hidden="true">
            <span className="gd-stack-bar" style={{ height: `${(item.lower + item.upper) / max * 100}%` }}>
              <i data-tone={tones[1]} style={{ flexGrow: item.upper }} />
              <i data-tone={tones[0]} style={{ flexGrow: item.lower }} />
            </span>
          </span>
          <span className="gd-stack-label" aria-hidden="true">{item.label}</span>
        </button>
      ))}
    </div>
  </figure>;
}

type Point = [number, number];

function curve(points: Point[]) {
  return points.reduce((path, [x, y], index) => {
    if (index === 0) return `M ${x} ${y}`;
    const [previousX, previousY] = points[index - 1];
    const midpoint = (x + previousX) / 2;
    return `${path} C ${midpoint} ${previousY}, ${midpoint} ${y}, ${x} ${y}`;
  }, "");
}

function RevenueChart({ labels, revenue, costs }: { labels: string[]; revenue: number[]; costs: number[] }) {
  const fillId = `revenue-fill-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [active, setActive] = useState<number | null>(null);
  const plotHeight = 204;
  const width = 600;
  const max = Math.ceil(Math.max(...revenue, ...costs) * 1.14 / 2.5) * 2.5;
  const points = (values: number[]): Point[] => values.map((value, index) => [
    index * width / Math.max(1, values.length - 1),
    plotHeight - value / max * plotHeight,
  ]);
  const revenuePoints = points(revenue);
  const costPoints = points(costs);
  const revenueLine = curve(revenuePoints);
  const last = (revenuePoints.length - 1) * width / Math.max(1, revenuePoints.length - 1);
  const point = active === null ? undefined : revenuePoints[active];
  const costPoint = active === null ? undefined : costPoints[active];
  const ticks = [max, max * .75, max * .5, max * .25, 0];

  return <figure className="gd-revenue-chart" aria-label="Revenue and operating costs by date">
    <div className="gd-revenue-main">
      <div className="gd-chart-y" aria-hidden="true">{ticks.map(value => <span key={value}>{value === 0 ? "0" : `$${Number(value.toFixed(1))}k`}</span>)}</div>
      <div className="gd-line-plot" onMouseLeave={() => setActive(null)}>
        <svg viewBox={`0 0 ${width} ${plotHeight}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1" gradientUnits="objectBoundingBox">
              <stop offset="0" stopColor="var(--gd-coral)" stopOpacity=".30" />
              <stop offset="1" stopColor="var(--gd-coral)" stopOpacity=".025" />
            </linearGradient>
          </defs>
          {ticks.map((tick, index) => <line className="gd-grid-line" key={tick} x1="0" x2={width} y1={plotHeight * index / 4} y2={plotHeight * index / 4} />)}
          <g className="gd-line-reveal">
            <path d={`${revenueLine} L ${last} ${plotHeight} H 0 Z`} fill={`url(#${fillId})`} />
            <path className="gd-chart-path" data-tone="coral" d={revenueLine} />
            <path className="gd-chart-path" data-tone="ink" d={curve(costPoints)} />
          </g>
          {point && costPoint && <g>
            <line className="gd-line-cursor" x1={point[0]} x2={point[0]} y1="0" y2={plotHeight} />
            <circle cx={point[0]} cy={point[1]} r="4" fill="var(--gd-coral)" />
            <circle cx={costPoint[0]} cy={costPoint[1]} r="4" fill="var(--gd-graph-ink)" />
          </g>}
        </svg>
        <div className="gd-chart-zones">
          {labels.map((label, index) => <button type="button" key={label}
            aria-label={`${label}, revenue ${usd(revenue[index] * 1000)}, operating costs ${usd(costs[index] * 1000)}`}
            aria-pressed={active === index}
            onFocus={() => setActive(index)} onBlur={() => setActive(null)}
            onMouseEnter={() => setActive(index)} onClick={() => setActive(index)} />)}
        </div>
        {active !== null && <div className="gd-line-tooltip" style={{ "--gd-tooltip-x": `${active / (labels.length - 1) * 100}%` } as CSSProperties}>
          <strong>{labels[active]}</strong>
          <span>Revenue <b>{usd(revenue[active] * 1000)}</b></span>
          <span>Costs <b>{usd(costs[active] * 1000)}</b></span>
        </div>}
      </div>
    </div>
    <div className="gd-chart-axis" aria-hidden="true">{labels.map(label => <span key={label}>{label}</span>)}</div>
  </figure>;
}

const deviceLabels = ["Desktop", "Mobile", "Tablet"];
const deviceTones: ChartTone[] = ["coral", "ink", "teal"];

function DeviceChart({ mix, visitors }: { mix: number[]; visitors: number }) {
  const maskId = `gd-ring-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [active, setActive] = useState<number | null>(null);
  return <div className="gd-device" aria-label="Visitors by device">
    <div className="gd-device-ring">
      <svg viewBox="0 0 124 124" aria-hidden="true">
        <defs>
          <mask id={maskId}>
            <circle className="gd-donut-draw" cx="62" cy="62" r="47" fill="none" stroke="white" strokeWidth="15"
              pathLength="100" strokeDasharray="100 0" transform="rotate(-90 62 62)" />
          </mask>
        </defs>
        <circle cx="62" cy="62" r="47" fill="none" stroke="var(--gd-track)" strokeWidth="14" />
        <g mask={`url(#${maskId})`} transform="rotate(-90 62 62)">
          {mix.map((ratio, index) => <circle key={deviceLabels[index]} cx="62" cy="62" r="47" pathLength="100"
            fill="none" strokeWidth="14" data-tone={deviceTones[index]} className="gd-device-segment"
            data-muted={active !== null && index !== active}
            strokeDasharray={`${Math.max(0, ratio - 1.1)} 100`}
            strokeDashoffset={-mix.slice(0, index).reduce((sum, value) => sum + value, 0)} />)}
        </g>
      </svg>
      <div className="gd-device-total">
        <strong>{active === null ? <Counter value={visitors} /> : number.format(Math.round(visitors * mix[active] / 100))}</strong>
        <span>{active === null ? "Visitors" : deviceLabels[active]}</span>
      </div>
    </div>
    <div className="gd-device-list">
      {mix.map((ratio, index) => (
        <button type="button" key={deviceLabels[index]} aria-pressed={active === index}
          aria-label={`${deviceLabels[index]}, ${ratio}% of visitors`}
          onClick={() => setActive(active === index ? null : index)}>
          <span><i data-tone={deviceTones[index]} aria-hidden="true" />{deviceLabels[index]}</span>
          <span className="gd-mix-track" aria-hidden="true"><i className="gd-fill" data-tone={deviceTones[index]} style={{ width: `${ratio}%` }} /></span>
          <strong>{ratio}%</strong>
        </button>
      ))}
    </div>
  </div>;
}

function Panel({ title, subtitle, action, className = "", children }: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return <section className={`gd-panel ${className}`} data-gd-enter>
    <header className="gd-panel-head">
      <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
      {action}
    </header>
    {children}
  </section>;
}

type View = "dashboard" | "trends" | "metrics" | "orders" | "inventory" | "customers" | "store" | "profile";

type MetricProps = {
  title: string;
  icon: ReactNode;
  value: number;
  format?: CountFormat;
  change?: string;
  detail?: string;
  tone?: "teal" | "coral";
};

function Metric({ title, icon, value, format, change, detail, tone }: MetricProps) {
  return <article className="gd-metric" data-tone={tone} data-gd-enter>
    <div className="gd-metric-head"><span>{title}</span><span className="gd-metric-icon" aria-hidden="true">{icon}</span></div>
    <strong className="gd-metric-value"><Counter value={value} format={format} /></strong>
    <div className="gd-metric-caption">
      {change && <span className="gd-delta" data-attention={tone === "coral"}>
        {change.startsWith("−") ? <ArrowDownRight aria-hidden="true" /> : <ArrowUpRight aria-hidden="true" />}{change}
      </span>}
      <span>{detail ?? "vs prior period"}</span>
    </div>
  </article>;
}

function Badge({ status }: { status: string }) {
  const color = status === "Complete" || status === "Running" ? "teal"
    : status === "Needs review" || status === "Exceptions" ? "coral" : "ink";
  return <span className="gd-status" data-state={color}><i aria-hidden="true" />{status}</span>;
}

function Activity() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All statuses");
  const show = recentActivity.filter(item => [item.event, item.source, item.status].join(" ").toLowerCase().includes(query.trim().toLowerCase())
    && (status === "All statuses" || item.status === status));

  return <Panel title="Recent activity" className="gd-activity" action={
    <div className="gd-table-tools">
      <label className="gd-search"><Search aria-hidden="true" /><input type="search" placeholder="Search activity" aria-label="Search activity" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <label className="gd-filter"><Filter aria-hidden="true" /><select aria-label="Filter activity" value={status} onChange={event => setStatus(event.target.value)}>
        {["All statuses", "Complete", "Needs review", "Scheduled", "Exceptions"].map(item => <option key={item}>{item}</option>)}
      </select></label>
    </div>
  }>
    <div className="gd-table-scroll">
      <table><thead><tr><th scope="col">Activity</th><th scope="col">Source</th><th scope="col">Status</th><th scope="col">Time</th></tr></thead>
        <tbody>{show.map(item => <tr key={item.id}><td>{item.event}</td><td>{item.source}</td><td><Badge status={item.status} /></td><td>{item.time}</td></tr>)}</tbody>
      </table>
    </div>
    {show.length === 0 && <p className="gd-empty" role="status">No matching activity.</p>}
  </Panel>;
}

function CommandView({ period, open }: { period: Period; open: (view: View) => void }) {
  const stats = analytics[period];
  const streams = [{ label: "Subscriptions", ratio: .686 }, { label: "Services", ratio: .208 }, { label: "Add-ons", ratio: .106 }];
  const sources = streams.map(({ label, ratio }) => ({ label, value: Math.round(stats.revenue * ratio) }));
  return <div className="gd-command-grid">
    <Panel title="Total revenue" className="gd-balance" action={<span className="gd-unit">USD</span>}>
      <div className="gd-balance-number"><Counter value={stats.revenue} format="usd" /></div>
      <div className="gd-balance-change"><span className="gd-delta"><ArrowUpRight aria-hidden="true" />{stats.revenueChange}</span><span>vs prior period</span></div>
      <div className="gd-balance-actions">
        <button type="button" className="gd-primary" onClick={() => open("orders")}>View orders <ArrowUpRight aria-hidden="true" /></button>
        <button type="button" className="gd-secondary" onClick={() => open("inventory")}>View inventory <ArrowRight aria-hidden="true" /></button>
      </div>
      <div className="gd-streams" aria-label="Revenue sources">{sources.map(item => (
        <div key={item.label}><span>{item.label}</span><strong>{usd(item.value)}</strong></div>
      ))}</div>
    </Panel>
    <div className="gd-summary">
      <Metric title="Automations run" icon={<Zap />} value={stats.automation} change="+9.6%" tone="teal" />
      <Metric title="Subscribers" icon={<Users />} value={stats.subscribers} change="+124" detail="this month" />
      <Metric title="Churn rate" icon={<ArrowDownRight />} value={4.2} format="percent" change="+0.6%" tone="coral" />
      <Metric title="Open tickets" icon={<ListChecks />} value={12} detail="9 resolved today" />
    </div>
    <Panel title="Automation activity" subtitle="Completed and sent to review · last 7 days" className="gd-command-chart">
      <StackChart items={automationActivity.map(item => ({ label: item.label, lower: item.complete, upper: item.review }))}
        labels={["Complete", "Review"]} tones={["ink", "teal"]} format={number.format} title="Automation runs by day" />
    </Panel>
    <div className="gd-command-side">
      <Panel title="Automation capacity" className="gd-capacity">
        <div className="gd-capacity-track" role="meter" aria-label="Monthly automation capacity" aria-valuenow={1284} aria-valuemin={0} aria-valuemax={2200}>
          <span className="gd-fill" style={{ width: `${1284 / 2200 * 100}%` }} />
        </div>
        <div className="gd-capacity-label"><span><strong>1,284</strong> used</span><span>2,200 monthly runs</span></div>
      </Panel>
      <Panel title="Approvals" subtitle="Decisions that need an owner" className="gd-approvals">
        <div className="gd-approval-content"><span className="gd-list-icon"><ShieldCheck aria-hidden="true" /></span>
          <div><strong>Owner review</strong><small>Refunds and renewal campaigns</small></div>
          <button type="button" className="gd-icon-button" aria-label="Open Orders" onClick={() => open("orders")}><ArrowUpRight aria-hidden="true" /></button></div>
      </Panel>
    </div>
    <Activity />
  </div>;
}

function AnalyticsMetrics({ period, trend }: { period: Period; trend?: boolean }) {
  const stats = analytics[period];
  const costTotal = Math.round(stats.costs.reduce((total, cost) => total + cost, 0) * 1000);
  const margin = (stats.revenue - costTotal) / stats.revenue * 100;
  return <div className="gd-metric-grid">
    <Metric title="Revenue" icon={<CircleDollarSign />} value={stats.revenue} format="compact" change={stats.revenueChange} tone="teal" />
    {trend ? <>
      <Metric title="Operating costs" icon={<ArrowDownRight />} value={costTotal} format="compact" detail="in this period" />
      <Metric title="Net revenue" icon={<Box />} value={stats.revenue - costTotal} format="compact" detail="after operating costs" />
      <Metric title="Operating margin" icon={<CircleDollarSign />} value={margin} format="percent" detail="of revenue" />
    </> : <>
      <Metric title="Orders" icon={<ShoppingBag />} value={stats.orders} change={stats.orderChange} />
      <Metric title="Visitors" icon={<Eye />} value={stats.visitors} change={stats.visitorChange} />
      <Metric title="Refunds" icon={<ArrowDownRight />} value={stats.refunds} change={stats.refundChange} />
    </>}
  </div>;
}

function AnalyticsView({ period, type, download }: {
  period: Period;
  type: "trends" | "metrics";
  download: () => void;
}) {
  const stats = analytics[period];
  const trend = type === "trends";
  return <div className="gd-analytics">
    <AnalyticsMetrics period={period} trend={trend} />
    <div className="gd-analytics-grid">
      <Panel title={trend ? "Revenue vs operating costs" : "Revenue by device"}
        subtitle={trend ? "Compare revenue and costs across the selected period" : "Desktop and mobile revenue across the selected period"}
        action={trend && <Legend entries={[{ label: "Revenue", tone: "coral" }, { label: "Costs", tone: "ink" }]} />}>
        {trend ? <RevenueChart labels={stats.axis} revenue={stats.collected} costs={stats.costs} />
          : <StackChart title="Revenue by device and date" labels={["Desktop", "Mobile"]} tones={["ink", "coral"]} format={usd}
            items={stats.axis.map((label, index) => {
              const sum = stats.collected[index] * 1000;
              const lower = Math.round(sum * stats.desktop[index] / 100);
              return { label, lower, upper: sum - lower };
            })} />}
      </Panel>
      <Panel title="Traffic by device" className="gd-device-panel">
        <DeviceChart mix={stats.devices} visitors={stats.visitors} />
      </Panel>
    </div>
    {trend ? <Panel title="Reporting snapshot" className="gd-statement">
      <div className="gd-approval-content"><span className="gd-list-icon"><Clock3 aria-hidden="true" /></span>
        <div><strong>Revenue and operating costs</strong><small>{period} · {stats.axis[0]} to {stats.axis.at(-1)}</small></div>
        <button type="button" className="gd-icon-button" aria-label="Download revenue and expense CSV" onClick={download}><Download aria-hidden="true" /></button>
      </div>
    </Panel> : <Activity />}
  </div>;
}

const statusStyle: Record<WorkStatus, { icon: ReactNode; tone: "teal" | "coral" | "ochre" | "ink" }> = {
  "Needs review": { icon: <ListChecks />, tone: "coral" },
  "Scheduled": { icon: <Clock3 />, tone: "ochre" },
  "Running": { icon: <Zap />, tone: "teal" },
  "Exceptions": { icon: <TriangleAlert />, tone: "ink" },
};

function OperationsView({ work, inspect }: { work: WorkItem[]; inspect: (item: WorkItem) => void }) {
  const [filter, setFilter] = useState<WorkStatus | "All lanes">("All lanes");
  const review = work.filter(item => item.status === "Needs review").length;
  const tools = new Set(work.map(item => item.tool)).size;
  const lanes = filter === "All lanes" ? workStatuses : [filter];
  return <div className="gd-analytics">
    <div className="gd-metric-grid">
      <Metric title="Revenue at work" icon={<CircleDollarSign />} value={126100} format="compact" detail="last 90 days" tone="teal" />
      <Metric title="Active work items" icon={<Zap />} value={work.length} detail="in the operations queue" />
      <Metric title="Needs approval" icon={<ListChecks />} value={review} detail="waiting for an owner" />
      <Metric title="Connected systems" icon={<ShieldCheck />} value={tools} detail="represented in the queue" />
    </div>
    <Panel title="Active work board" subtitle="Track queued actions, approvals, and connector exceptions."
      className="gd-board" action={<label className="gd-filter"><Filter aria-hidden="true" />
        <select aria-label="Filter operations lanes" value={filter} onChange={event => setFilter(event.target.value as WorkStatus | "All lanes")}>
          {["All lanes", ...workStatuses].map(status => <option key={status}>{status}</option>)}
        </select></label>}>
      <div className="gd-lanes" data-filtered={filter !== "All lanes"}>
        {lanes.map(lane => {
          const items = work.filter(item => item.status === lane);
          return <section className="gd-lane" key={lane} aria-label={lane}>
            <header><i data-tone={statusStyle[lane].tone} aria-hidden="true">{statusStyle[lane].icon}</i><h3>{lane}</h3><span>{items.length}</span></header>
            {items.map(item => <button className="gd-work-item" type="button" onClick={() => inspect(item)} key={item.id}>
              <span className="gd-work-titlerow"><strong>{item.name}</strong><Ellipsis aria-hidden="true" /></span>
              <span className="gd-work-detail">{item.description}</span>
              <span className="gd-work-meta"><span>{item.tool}</span><span>{item.timestamp}</span></span>
            </button>)}
            {items.length === 0 && <p className="gd-empty">Queue clear.</p>}
          </section>;
        })}
      </div>
    </Panel>
  </div>;
}

function useNavigationReducedMotion(motion: boolean) {
  const [reduced, setReduced] = useState(() =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    media.addEventListener("change", update);
    update();
    return () => media.removeEventListener("change", update);
  }, []);
  return reduced || !motion;
}

gsap.registerPlugin(useGSAP);

const views = [
  { id: "dashboard", label: "Dashboard", short: "Home", icon: LayoutDashboard, description: "Business growth overview, sales performance, and ordering patterns.", prompt: "Show me store growth and performance." },
  { id: "trends", label: "Trends", short: "Trends", icon: TrendingUp, description: "Compare active revenue and cancelled orders over time.", prompt: "How is revenue trending?" },
  { id: "metrics", label: "Metrics", short: "Metrics", icon: BarChart3, description: "Track top selling products and order status distribution.", prompt: "Show me top selling products." },
  { id: "orders", label: "Orders", short: "Orders", icon: ShoppingBag, description: "Track the latest 200 orders, update statuses, and chat on WhatsApp.", prompt: "Show me recent customer orders." },
  { id: "inventory", label: "Inventory", short: "Inventory", icon: Box, description: "Manage products, discounts, quick stock edits, and Cloudinary photos.", prompt: "Manage products and stock levels." },
  { id: "customers", label: "Customers", short: "Customers", icon: Users, description: "View verified customers, order totals, block status, and 2FA resets.", prompt: "View verified Nutrigram customers." },
  { id: "store", label: "Store", short: "Store", icon: Store, description: "Upload or restore the Nutrigram storefront logo.", prompt: "Update the Nutrigram store logo." },
  { id: "profile", label: "Profile", short: "Profile", icon: ShieldCheck, description: "Manage your admin profile, avatar photo, and workspace preferences.", prompt: "Customize my admin profile and avatar." },
] as const;

const routeOrder: View[] = views.map(view => view.id);

function routeFromHash(): View {
  if (typeof location === "undefined") return "dashboard";
  const id = location.hash.slice(1);
  return routeOrder.find(view => view === id) ?? "dashboard";
}

function saveCsv(filename: string, rows: (string | number)[][]) {
  const csv = rows.map(row => row.map(cell => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function Dock({ active, side = false, select }: {
  active: View;
  side?: boolean;
  select: (view: View) => void;
}) {
  const nav = useRef<HTMLElement>(null);
  const marker = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const container = nav.current;
    const indicator = marker.current;
    if (!container || !indicator) return;
    const adjust = () => {
      const current = container.querySelector<HTMLElement>('[aria-current="page"]');
      if (!current) return;
      indicator.style.width = `${current.offsetWidth}px`;
      indicator.style.height = `${current.offsetHeight}px`;
      indicator.style.transform = `translate(${current.offsetLeft}px, ${current.offsetTop}px)`;
      indicator.dataset.ready = "true";
    };
    const observer = new ResizeObserver(adjust);
    observer.observe(container);
    container.querySelectorAll("a").forEach(link => observer.observe(link));
    adjust();
    return () => observer.disconnect();
  }, [active]);

  const onSelect = (event: MouseEvent<HTMLAnchorElement>, id: View) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    select(id);
  };

  return <nav ref={nav} className={side ? "gd-dock gd-dock-side" : "gd-dock gd-dock-bottom"}
    aria-label={side ? "Workspace shortcuts" : "Workspace views"}>
    <span ref={marker} className="gd-dock-indicator" aria-hidden="true" />
    {views.map(({ id, label, short, icon: Icon }) => (
      <a href={`#${id}`} key={id} aria-label={label} aria-current={active === id ? "page" : undefined} onClick={event => onSelect(event, id)}>
        <Icon aria-hidden="true" />
        <span className="gd-dock-text" aria-hidden="true">{label}</span>
        <span className="gd-dock-short" aria-hidden="true">{short}</span>
        {side && <span className="gd-dock-tip" aria-hidden="true">{label}</span>}
      </a>
    ))}
  </nav>;
}

function Dialog({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const label = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    dialog?.querySelector("input")?.focus();
  }, []);
  return <dialog className="gd-dialog" ref={ref} aria-labelledby={label} onClose={close}
    onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
    <section className="gd-dialog-inner">
      <header><h2 id={label}>{title}</h2><button type="button" className="gd-icon-button" aria-label="Close dialog" onClick={() => ref.current?.close()}><X aria-hidden="true" /></button></header>
      {children}
    </section>
  </dialog>;
}

function QuickActions({ workspaceName, select, close }: { workspaceName: string; select: (view: View) => void; close: () => void }) {
  const [query, setQuery] = useState("");
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const results = views.filter(view => terms.every(term =>
    `${view.label} ${view.description} ${view.prompt}`.toLowerCase().includes(term)));
  return <Dialog title={"Search " + workspaceName} close={close}>
    <label className="gd-search gd-command-input"><Search aria-hidden="true" />
      <input type="search" aria-label="Find a dashboard view" placeholder="Find a view or report" value={query} onChange={event => setQuery(event.target.value)} />
    </label>
    <div className="gd-quick-list">
      {results.map(({ label, id, description, icon: Icon }) => <button key={id} type="button" onClick={() => { close(); select(id); }}>
        <Icon aria-hidden="true" /><div><strong>{label}</strong><small>{description}</small></div><ChevronRight aria-hidden="true" />
      </button>)}
      {results.length === 0 && <p className="gd-empty" role="status">No matching views.</p>}
    </div>
  </Dialog>;
}

type Modal = "search" | "notifications" | { itemId: string } | null;

function GlassyDashboard({
  backgroundImage = studioPhoto,
  backgroundCredit,
  workspaceName = "NUTRIGRAM",
  panelFrost = 12,
  initialTheme = "light",
  adminName,
  user,
  onUpdateAvatar,
  backHref = "/",
  onLogout,
  loggingOut = false,
}: GlassyDashboardProps = {}) {
  const [view, setView] = useState<View>(routeFromHash);
  const [active, setActive] = useState(view);
  const [period, setPeriod] = useState<Period>("30 days");
  const [theme, setTheme] = useState(initialTheme);
  useEffect(() => setTheme(initialTheme), [initialTheme]);
  const [modal, setModal] = useState<Modal>(null);
  const [work, setWork] = useState(initialWork);
  const [readNotices, setReadNotices] = useState(false);
  const [storeLogoUrl, setStoreLogoUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchStoreSettings()
      .then((data) => {
        if (active) setStoreLogoUrl(data.logo?.url ?? null);
      })
      .catch(() => {});
    const onLogoUpdate = (event: Event) => {
      const detail = (event as CustomEvent<string | null>).detail;
      setStoreLogoUrl(detail ?? null);
    };
    window.addEventListener("nutrigram:store-logo-updated", onLogoUpdate);
    return () => {
      active = false;
      window.removeEventListener("nutrigram:store-logo-updated", onLogoUpdate);
    };
  }, []);

  const fallbackAdminName = (adminName || user?.name || "Nutrigram Admin").trim();
  const profileStorageKey = `nutrigram_admin_profile_${user?.phone || user?.email || "default"}`;
  const [customProfile, setCustomProfile] = useState<{ displayName: string; handle: string } | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(profileStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { displayName?: string; handle?: string };
        if (parsed.displayName && parsed.handle) {
          setCustomProfile({ displayName: parsed.displayName, handle: parsed.handle });
          return;
        }
      }
    } catch {
      // ignore storage errors
    }
    setCustomProfile(null);
  }, [profileStorageKey]);

  const effectiveDisplayName = customProfile?.displayName || fallbackAdminName;
  const effectiveHandle =
    customProfile?.handle ||
    `@${fallbackAdminName.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 16) || "admin"}`;

  function handleSaveAdminProfile(next: { displayName: string; handle: string }) {
    setCustomProfile(next);
    try {
      localStorage.setItem(profileStorageKey, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }
  const root = useRef<HTMLDivElement>(null);
  const scrollArea = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const pending = useRef<View>(view);
  const exit = useRef<gsap.core.Tween | null>(null);
  const reduced = useNavigationReducedMotion(true);
  const { contextSafe } = useGSAP({ scope: root });

  const changeView = contextSafe((next: View) => {
    if (pending.current === next) return;
    pending.current = next;
    setActive(next);
    exit.current?.kill();
    if (reduced || !content.current) {
      setView(next);
      return;
    }
    if (next === view) {
      exit.current = gsap.to(content.current, { opacity: 1, filter: "blur(0px)", duration: .18, clearProps: "opacity,filter" });
      return;
    }
    exit.current = gsap.to(content.current, { opacity: 0, filter: "blur(8px)", duration: .14, ease: "power1.in", onComplete: () => setView(next) });
  });

  function selectView(next: View) {
    if (location.hash !== `#${next}`) history.pushState(null, "", `#${next}`);
    changeView(next);
  }

  useEffect(() => {
    const restore = () => changeView(routeFromHash());
    addEventListener("popstate", restore);
    addEventListener("hashchange", restore);
    return () => {
      removeEventListener("popstate", restore);
      removeEventListener("hashchange", restore);
    };
  }, [changeView]);

  useEffect(() => {
    scrollArea.current?.scrollTo({ top: 0 });
    if (root.current && root.current.getBoundingClientRect().top < -20) root.current.scrollIntoView({ block: "start" });
  }, [view]);

  useGSAP(() => {
    const layer = content.current;
    if (!layer) return;
    const counts = layer.querySelectorAll<HTMLElement>("[data-gd-count]");
    gsap.set(layer, { clearProps: "opacity,filter" });
    if (reduced) {
      counts.forEach(el => { el.textContent = formatCount[el.dataset.format as CountFormat](Number(el.dataset.gdCount)); });
      return;
    }
    const animate = gsap.timeline({ defaults: { ease: "power3.out" } });
    animate.fromTo(layer, { opacity: .55, filter: "blur(5px)" }, { opacity: 1, filter: "blur(0px)", clearProps: "opacity,filter", duration: .32 }, 0);
    animate.from("[data-gd-enter]", { y: 18, opacity: 0, stagger: .045, duration: .50, clearProps: "transform,opacity" }, .035);
    const bars = layer.querySelectorAll(".gd-stack-bar");
    const line = layer.querySelector(".gd-line-reveal");
    const ring = layer.querySelector(".gd-donut-draw");
    const meters = layer.querySelectorAll(".gd-fill");
    if (bars.length) animate.from(bars, { scaleY: 0, stagger: .034, duration: .46, clearProps: "transform" }, .17);
    if (line) animate.fromTo(line, { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: .74, clearProps: "clipPath" }, .14);
    if (ring) animate.fromTo(ring, { attr: { "stroke-dasharray": "0 100" } },
      { attr: { "stroke-dasharray": "100 0" }, duration: .76 }, .16);
    if (meters.length) animate.from(meters, { scaleX: 0, duration: .58, stagger: .045, clearProps: "transform" }, .18);
    counts.forEach((el, index) => {
      const value = Number(el.dataset.gdCount);
      const format = formatCount[el.dataset.format as CountFormat];
      const counter = { value: 0 };
      animate.to(counter, { value, duration: .75, onUpdate: () => { el.textContent = format(counter.value); } }, .09 + index * .02);
    });
  }, { scope: content, dependencies: [view, period, reduced], revertOnUpdate: true });

  const current = views.find(item => item.id === view)!;
  const workItem = typeof modal === "object" && modal ? work.find(item => item.id === modal.itemId) : undefined;
  const reviewCount = work.filter(item => item.status === "Needs review").length;
  const close = () => setModal(null);
  const inspect = (item: WorkItem) => setModal({ itemId: item.id });
  const downloadReport = () => {
    const stats = analytics[period];
    saveCsv(`nutrigram-trends-${period.replace(" ", "-")}.csv`, [
      ["Period ending", "Revenue (USD)", "Operating costs (USD)"],
      ...stats.axis.map((label, index) => [label, Math.round(stats.collected[index] * 1000), Math.round(stats.costs[index] * 1000)]),
    ]);
  };
  const downloadWork = () => saveCsv("nutrigram-operations.csv", [
    ["ID", "Workflow", "System", "Owner", "Status", "Time"],
    ...work.map(item => [item.id, item.name, item.tool, item.owner, item.status, item.timestamp]),
  ]);

  return <div className="gd-app" data-theme={theme} ref={root} style={{ "--gd-panel-frost": Math.max(0, Math.min(36, panelFrost)) + "px" } as CSSProperties}>
    <style>{dashboardStyles}</style>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img className="gd-background" src={backgroundImage} alt="" aria-hidden="true" fetchPriority="high" />
    <div className="gd-surround">
      <header className="gd-top">
        <Link href={backHref} className="gd-brand" aria-label="Back to Nutrigram Home">
          <span className="gd-logo" aria-hidden="true" style={storeLogoUrl ? { overflow: "hidden", padding: 0 } : undefined}>
            {storeLogoUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={storeLogoUrl}
                alt="Nutrigram"
                style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%", display: "block" }}
              />
            ) : (
              <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
                <circle cx="16" cy="16" r="14" stroke="#F2C14E" strokeOpacity="0.4" strokeWidth="1.2" strokeDasharray="2 2" />
                <path d="M16 25.5V7.5" stroke="#F2C14E" strokeWidth="1.75" strokeLinecap="round" />
                <path d="M16 9.5C14.6 8.1 14.6 6.2 16 4.8C17.4 6.2 17.4 8.1 16 9.5Z" fill="#F2C14E" />
                <path d="M15.4 13.8C12.5 13.4 10.4 11.4 10.2 8.7C13.1 9.1 15.2 11.1 15.4 13.8Z" fill="#F2C14E" />
                <path d="M16.6 13.8C19.5 13.4 21.6 11.4 21.8 8.7C18.9 9.1 16.8 11.1 16.6 13.8Z" fill="#F2F4EC" />
                <path d="M15.4 18.8C12.3 18.4 10 16.3 9.8 13.5C12.9 13.9 15.2 16 15.4 18.8Z" fill="#F2F4EC" />
                <path d="M16.6 18.8C19.7 18.4 22 16.3 22.2 13.5C19.1 13.9 16.8 16 16.6 18.8Z" fill="#F2C14E" />
                <path d="M15.4 23.2C12.9 22.9 11.1 21.2 10.9 18.9C13.4 19.2 15.2 20.9 15.4 23.2Z" fill="#F2C14E" />
                <path d="M16.6 23.2C19.1 22.9 20.9 21.2 21.1 18.9C18.6 19.2 16.8 20.9 16.6 23.2Z" fill="#F2F4EC" />
              </svg>
            )}
          </span>
          <div><strong>{workspaceName}</strong></div>
        </Link>
        <button type="button" className="gd-ask" aria-label={"Search " + workspaceName + " views"} onClick={() => setModal("search")}>
          <span className="gd-orb" aria-hidden="true" /><span className="gd-prompt" key={view}>{current.prompt}</span><Search aria-hidden="true" className="gd-ask-search" />
        </button>
        <div className="gd-top-actions">
          <Link href={backHref} className="gd-top-pill" aria-label="Back to Website Home">
            <Home aria-hidden="true" /><span>Home</span>
          </Link>
          <Link href="/store" className="gd-top-pill" aria-label="Go to Store">
            <Store aria-hidden="true" /><span>Store</span>
          </Link>
          <button title={theme === "light" ? "Switch to dark theme" : "Switch to light theme"} type="button" className="gd-icon-button"
            aria-label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"} onClick={() => setTheme(theme === "light" ? "dark" : "light")}>
            {theme === "light" ? <Moon aria-hidden="true" /> : <Sun aria-hidden="true" />}
          </button>
          <button type="button" className="gd-icon-button gd-notices" aria-label="Notifications" onClick={() => { setReadNotices(true); setModal("notifications"); }}>
            <Bell aria-hidden="true" />{!readNotices && reviewCount > 0 && <i aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="gd-top-avatar-pill"
            title="View profile settings"
            aria-label="View profile settings"
            onClick={() => selectView("profile")}
          >
            <span className="gd-top-avatar-ring">
              {renderAdminAvatarVisual(user?.avatarUrl, effectiveDisplayName, 32)}
            </span>
            <span className="gd-top-avatar-text">
              <strong>{effectiveDisplayName}</strong>
              <small>{user?.phone || user?.email || "Admin Settings"}</small>
            </span>
          </button>
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              disabled={loggingOut}
              className="gd-top-pill gd-top-pill--logout"
              aria-label="Log out"
            >
              <LogOut aria-hidden="true" />
              <span>{loggingOut ? "Logging out..." : "Log out"}</span>
            </button>
          )}
        </div>
      </header>

      <div className="gd-stage-wrap">
        <Dock active={active} side select={selectView} />
        <main className="gd-stage">
          <div className="gd-stage-scroll" ref={scrollArea}>
            <header className="gd-view-head">
              <div>
                {view === "dashboard" ? (
                  <>
                    <h1 className="gd-welcome-title">
                      Welcome, {effectiveDisplayName} <span aria-hidden="true">👋</span>
                    </h1>
                    <p>
                      Your Nutrigram workspace at a glance. Real-time store analytics, orders &amp; inventory.
                    </p>
                  </>
                ) : (
                  <>
                    <h1>{current.label}</h1>
                    <p>{current.description}</p>
                  </>
                )}
              </div>
              {(view === "trends" || view === "metrics") && (
                <div className="gd-view-actions">
                  <div className="gd-period" role="group" aria-label="Reporting period">
                    {periods.map(item => (
                      <button type="button" key={item} aria-pressed={item === period} onClick={() => setPeriod(item)}>
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </header>
            <div className="gd-content" ref={content} key={view} data-view={view}>
              {view === "dashboard" && <BusinessDashboardView onNavigate={selectView} />}
              {view === "trends" && <TrendsView period={period} />}
              {view === "metrics" && <MetricsView period={period} />}
              {view === "orders" && <OrdersView />}
              {view === "inventory" && <InventoryView />}
              {view === "customers" && <CustomersView />}
              {view === "store" && <StoreView />}
              {view === "profile" && user && (
                <AdminProfileView
                  user={user}
                  displayName={effectiveDisplayName}
                  handle={effectiveHandle}
                  onSaveProfile={handleSaveAdminProfile}
                  onUpdateAvatar={async (nextAvatar) => {
                    if (onUpdateAvatar) {
                      await onUpdateAvatar(nextAvatar);
                    }
                  }}
                />
              )}
            </div>
          </div>
        </main>
        <Dock active={active} select={selectView} />
      </div>
      <footer className="gd-footer"><span>Nutrigram Admin Portal</span>{backgroundCredit &&
        <a href={backgroundCredit.href} target="_blank" rel="noreferrer">{backgroundCredit.label}<ArrowUpRight aria-hidden="true" /></a>}
      </footer>
    </div>

    {modal === "search" && <QuickActions workspaceName={workspaceName} select={selectView} close={close} />}
    {modal === "notifications" && <Dialog title="Notifications" close={close}>
      <div className="gd-quick-list">
        {work.filter(item => item.status === "Needs review").map(item => <button type="button" key={item.id}
          onClick={() => { selectView("orders"); inspect(item); }}>
          <Bell aria-hidden="true" /><div><strong>{item.name}</strong><small>{item.description}</small></div><ArrowRight aria-hidden="true" />
        </button>)}
        {reviewCount === 0 && <p className="gd-empty">You’re all caught up.</p>}
      </div>
    </Dialog>}
    {workItem && <Dialog key={workItem.id} title={workItem.name} close={close}>
      <Badge status={workItem.status} />
      <p className="gd-work-dialog-description">{workItem.description}</p>
      <dl className="gd-work-facts">
        <div><dt>System</dt><dd>{workItem.tool}</dd></div>
        <div><dt>Owner</dt><dd>{workItem.owner}</dd></div>
        <div><dt>Reference</dt><dd>{workItem.id}</dd></div>
      </dl>
      {workItem.status === "Needs review" && <button type="button" className="gd-primary" onClick={() => {
        setWork(items => items.map(item => item.id === workItem.id ? { ...item, status: "Scheduled" } : item));
        close();
      }}>Mark reviewed <Command aria-hidden="true" /></button>}
    </Dialog>}
  </div>;
}

export { GlassyDashboard };

export default GlassyDashboard;

