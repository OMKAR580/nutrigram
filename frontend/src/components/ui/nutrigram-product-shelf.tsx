"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AnimatePresence,
  LayoutGroup,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type MotionValue,
} from "framer-motion";
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  MessageCircle,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
} from "lucide-react";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { useCart } from "@/context/CartContext";
import { fetchPublicProducts } from "@/lib/api";
import type { Product as ApiProduct } from "@/types/product";

type Kind = "jar" | "tube" | "pump" | "dropper" | "perfume" | "mist" | "bottle" | "stick" | "lip";

export type ShelfProduct = {
  id: string;
  kind: Kind;
  name: string;
  short: string;
  sub?: string;
  category: string;
  color: string;
  cap: string;
  label: string;
  ink: string;
  glass?: boolean;
  liquid?: string;
  price: number;
  compareAt?: number;
  sizes: string[];
  rating: number;
  reviews: number;
  tagline: string;
  description: string;
  benefits: string[];
  ingredients: string;
  howTo: string;
  imageUrl?: string | null;
  stock?: number;
};

export const DEFAULT_NUTRIGRAM_PRODUCTS: ShelfProduct[] = [
  {
    id: "multigrain-atta",
    kind: "bottle",
    name: "Multigrain Atta",
    short: "Multigrain Atta",
    sub: "Seven-grain blend",
    category: "Flours",
    color: "#26432f",
    cap: "#182b1e",
    label: "#f6f2ea",
    ink: "#1c2a20",
    price: 185,
    compareAt: 210,
    sizes: ["1 kg", "2 kg"],
    rating: 4.9,
    reviews: 428,
    tagline: "Wholesome daily rotis with balanced multigrain nutrition.",
    description:
      "Finely milled everyday multigrain flour crafted for soft, flavorful rotis and parathas in your home kitchen.",
    benefits: ["1 kg everyday kitchen pack", "Balanced 7-grain blend", "Ideal for soft rotis"],
    ingredients: "Whole Wheat, Jowar, Bajra, Oats, Chana Dal, Ragi, Maize.",
    howTo: "Knead with lukewarm water, rest for 15 minutes, and cook on a hot tawa.",
    imageUrl: "/images/products/multigrain-atta.jpg",
  },
  {
    id: "whole-wheat-atta",
    kind: "bottle",
    name: "Whole Wheat Flour",
    short: "Whole Wheat",
    sub: "Everyday Atta",
    category: "Flours",
    color: "#33543d",
    cap: "#1c2a20",
    label: "#f7f4ec",
    ink: "#1c2a20",
    price: 145,
    sizes: ["1 kg", "5 kg"],
    rating: 4.8,
    reviews: 612,
    tagline: "Golden wheat flour for soft, everyday home rotis.",
    description:
      "Clean, consistent whole wheat flour selected for daily Indian cooking, parathas, and phulkas.",
    benefits: ["100% whole wheat grain", "Soft dough hydration", "Everyday staple pack"],
    ingredients: "Whole Wheat Grain (100%).",
    howTo: "Mix with water to form a smooth dough, rest briefly, and roll evenly.",
    imageUrl: "/images/products/whole-wheat-atta.jpg",
  },
  {
    id: "besan-flour",
    kind: "jar",
    name: "Chana Besan",
    short: "Chana Besan",
    sub: "Fine gram flour",
    category: "Flours",
    color: "#f2e4c2",
    cap: "#26432f",
    label: "#f8f4e8",
    ink: "#1c2a20",
    price: 120,
    compareAt: 140,
    sizes: ["500 g", "1 kg"],
    rating: 4.8,
    reviews: 310,
    tagline: "Aromatic, silky gram flour for snacks and curries.",
    description:
      "Smooth chana dal flour suited for crispy pakoras, kadhi, chillas, and traditional sweets.",
    benefits: ["Smooth lump-free texture", "Rich natural aroma", "Versatile pantry essential"],
    ingredients: "Split Bengal Gram (Chana Dal).",
    howTo: "Whisk with water and spices for batters, or roast lightly on low heat for sweets.",
    imageUrl: "/images/products/besan-flour.jpg",
  },
  {
    id: "ragi-flour",
    kind: "jar",
    name: "Finger Millet Ragi Flour",
    short: "Ragi Flour",
    sub: "Finger millet",
    category: "Millets",
    color: "#7a4d3b",
    cap: "#26432f",
    label: "#f6f2ea",
    ink: "#1c2a20",
    price: 135,
    sizes: ["500 g", "1 kg"],
    rating: 4.7,
    reviews: 198,
    tagline: "Earthy finger millet flour for dosa, porridge, and rotis.",
    description:
      "Wholesome ragi flour milled from clean finger millet grains for traditional breakfasts and flatbreads.",
    benefits: ["Traditional millet staple", "Smooth texture", "Easy to blend with wheat"],
    ingredients: "Finger Millet (Ragi) 100%.",
    howTo: "Prepare ragi malt porridge, crispy dosas, or blend into roti dough.",
    imageUrl: "/images/products/ragi-flour.jpg",
  },
  {
    id: "chia-seeds",
    kind: "dropper",
    name: "Black Chia Seeds",
    short: "Chia Seeds",
    sub: "Raw pantry seeds",
    category: "Seeds",
    color: "#e9eef0",
    cap: "#26432f",
    label: "#ffffff",
    ink: "#1c2a20",
    glass: true,
    liquid: "#3b3e3b",
    price: 195,
    compareAt: 225,
    sizes: ["250 g", "500 g"],
    rating: 4.9,
    reviews: 540,
    tagline: "Tiny nutrient-dense seeds for smoothies and bowls.",
    description:
      "Clean, sorted black chia seeds ready to soak in water, milk, smoothies, or overnight oats.",
    benefits: ["Sorted clean seeds", "Quick hydration gel", "Resealable storage"],
    ingredients: "Raw Black Chia Seeds (Salvia hispanica).",
    howTo: "Soak 1 tablespoon in water or milk for 15 minutes before adding to bowls or drinks.",
    imageUrl: "/images/products/chia-seeds.jpg",
  },
  {
    id: "flax-seeds",
    kind: "dropper",
    name: "Golden & Brown Flax Seeds",
    short: "Flax Seeds",
    sub: "Alsi pantry pack",
    category: "Seeds",
    color: "#e9eef0",
    cap: "#26432f",
    label: "#ffffff",
    ink: "#1c2a20",
    glass: true,
    liquid: "#8d5b34",
    price: 140,
    sizes: ["250 g", "500 g"],
    rating: 4.7,
    reviews: 274,
    tagline: "Nutty roasted-ready flax seeds for everyday meals.",
    description:
      "Crisp, clean flax seeds (alsi) ideal for dry roasting, chutney powders, or sprinkling over salads.",
    benefits: ["Clean whole seeds", "Great for chutneys & rotis", "Everyday 250 g pack"],
    ingredients: "Whole Flax Seeds (100%).",
    howTo: "Dry roast lightly for 2 minutes or grind fresh into smoothies and atta.",
    imageUrl: "/images/products/flax-seeds.jpg",
  },
  {
    id: "pumpkin-seeds",
    kind: "jar",
    name: "Green Pumpkin Seeds",
    short: "Pumpkin Seeds",
    sub: "Hulled pepitas",
    category: "Seeds",
    color: "#4a6b4e",
    cap: "#1c2a20",
    label: "#f6f2ea",
    ink: "#1c2a20",
    price: 240,
    compareAt: 270,
    sizes: ["250 g", "500 g"],
    rating: 4.9,
    reviews: 392,
    tagline: "Crunchy hulled green pepitas for snacking and topping.",
    description:
      "Selected hulled green pumpkin seeds with a mild, nutty crunch for trail mixes, granola, and salads.",
    benefits: ["Shell-free green pepitas", "Crunchy raw texture", "Ready to eat or roast"],
    ingredients: "Hulled Pumpkin Seeds (100%).",
    howTo: "Enjoy raw as a snack, lightly toast with rock salt, or sprinkle over breakfast bowls.",
    imageUrl: "/images/products/pumpkin-seeds.jpg",
  },
  {
    id: "sunflower-seeds",
    kind: "jar",
    name: "Sunflower Seeds",
    short: "Sunflower",
    sub: "Hulled kernels",
    category: "Seeds",
    color: "#e6d8b5",
    cap: "#26432f",
    label: "#f8f4e8",
    ink: "#1c2a20",
    price: 165,
    sizes: ["250 g", "500 g"],
    rating: 4.7,
    reviews: 215,
    tagline: "Mild, nutty sunflower kernels for daily snacking.",
    description:
      "Sorted, shell-free sunflower kernels suited for baking, salads, and healthy evening snacks.",
    benefits: ["Hulled whole kernels", "Mild nutty flavor", "Versatile kitchen topping"],
    ingredients: "Hulled Sunflower Seed Kernels.",
    howTo: "Toast lightly in a dry pan or mix directly into breads, salads, and trail mixes.",
    imageUrl: "/images/products/sunflower-seeds.jpg",
  },
  {
    id: "mustard-oil",
    kind: "pump",
    name: "Kachi Ghani Mustard Oil",
    short: "Mustard Oil",
    sub: "Traditional pantry oil",
    category: "Oils",
    color: "#d49a2a",
    cap: "#1c2a20",
    label: "#f7f3e8",
    ink: "#1c2a20",
    glass: true,
    liquid: "#d9a02b",
    price: 260,
    compareAt: 295,
    sizes: ["500 ml", "1 L"],
    rating: 4.8,
    reviews: 345,
    tagline: "Pungent, golden mustard oil for authentic Indian tadka.",
    description:
      "Rich golden mustard oil with natural pungency ideal for pickles, curries, and everyday tempering.",
    benefits: ["Rich golden colour", "Classic Indian kitchen aroma", "Clean kitchen bottle"],
    ingredients: "Mustard Seed Oil (100%).",
    howTo: "Heat until a light wisp of smoke appears, cool slightly, and use for tadka or frying.",
    imageUrl: "/images/products/mustard-oil.jpg",
  },
  {
    id: "rolled-oats",
    kind: "jar",
    name: "Whole Rolled Oats",
    short: "Rolled Oats",
    sub: "Breakfast staple",
    category: "Grains",
    color: "#efe8d8",
    cap: "#26432f",
    label: "#faf7ef",
    ink: "#1c2a20",
    price: 155,
    sizes: ["500 g", "1 kg"],
    rating: 4.8,
    reviews: 289,
    tagline: "Hearty rolled oats for warm porridge and overnight jars.",
    description:
      "Thick-cut whole grain oats that cook into creamy porridge or hold their bite in overnight oats.",
    benefits: ["Whole grain oats", "Creamy yet hearty bite", "5-minute breakfast"],
    ingredients: "Whole Grain Rolled Oats (100%).",
    howTo: "Simmer 1 part oats with 2 parts milk or water for 5 minutes, or soak overnight.",
    imageUrl: "/images/products/rolled-oats.jpg",
  },
  {
    id: "foxtail-millet",
    kind: "bottle",
    name: "Foxtail Millet",
    short: "Foxtail Millet",
    sub: "Unpolished grain",
    category: "Millets",
    color: "#c8a96a",
    cap: "#26432f",
    label: "#f6f2ea",
    ink: "#1c2a20",
    price: 150,
    sizes: ["500 g", "1 kg"],
    rating: 4.7,
    reviews: 164,
    tagline: "Light, fluffy millet grains as a wholesome rice swap.",
    description:
      "Clean foxtail millet (kangni) that cooks up light and fluffy for khichdi, pulao, and upma.",
    benefits: ["Fluffy grain texture", "Quick cooking after soak", "Everyday rice alternative"],
    ingredients: "Foxtail Millet (100%).",
    howTo: "Rinse well, soak for 20 minutes, and cook with 2.5 parts water until tender.",
    imageUrl: "/images/products/foxtail-millet.jpg",
  },
  {
    id: "jaggery-powder",
    kind: "jar",
    name: "Natural Jaggery Powder",
    short: "Jaggery Powder",
    sub: "Unrefined sweetener",
    category: "Pantry",
    color: "#8f5932",
    cap: "#26432f",
    label: "#f6f2ea",
    ink: "#1c2a20",
    price: 110,
    sizes: ["500 g", "1 kg"],
    rating: 4.9,
    reviews: 412,
    tagline: "Warm caramel-toned jaggery powder for tea and sweets.",
    description:
      "Free-flowing cane jaggery powder that dissolves effortlessly in chai, kheer, and baking.",
    benefits: ["Easy-scoop powder", "Rich caramel notes", "Everyday sugar swap"],
    ingredients: "Sugarcane Jaggery Powder (100%).",
    howTo: "Use 1:1 in place of refined sugar in warm beverages, desserts, and chutneys.",
    imageUrl: "/images/products/jaggery-powder.jpg",
  },
];

function mapApiProductToShelf(p: ApiProduct, idx: number): ShelfProduct {
  const palette = [
    { color: "#26432f", cap: "#182b1e", kind: "bottle" as Kind },
    { color: "#f2e4c2", cap: "#26432f", kind: "jar" as Kind },
    { color: "#4a6b4e", cap: "#1c2a20", kind: "jar" as Kind },
    { color: "#d49a2a", cap: "#1c2a20", kind: "pump" as Kind },
  ][idx % 4];

  return {
    id: p._id,
    kind: palette.kind,
    name: p.name,
    short: p.name.length > 18 ? p.name.slice(0, 17) + "…" : p.name,
    sub: p.packSize,
    category: p.category,
    color: palette.color,
    cap: palette.cap,
    label: "#f7f4ec",
    ink: "#1c2a20",
    price: p.finalPrice,
    compareAt: p.discountPercent > 0 ? p.price : undefined,
    sizes: [p.packSize],
    rating: 4.8,
    reviews: 120,
    tagline: `${p.category} · ${p.packSize}`,
    description:
      p.description?.trim() ||
      `${p.name} (${p.packSize}) — thoughtfully selected everyday pantry essential from Nutrigram.`,
    benefits: [
      `Pack size: ${p.packSize}`,
      `Category: ${p.category}`,
      p.stock > 0 ? `In stock (${p.stock} available)` : "Currently out of stock",
    ],
    ingredients: `${p.name} (${p.packSize})`,
    howTo: "Store in a cool, dry place in an airtight container after opening.",
    imageUrl: p.image?.url ?? null,
    stock: p.stock,
  };
}

// ---------- colour ----------
type RGB = [number, number, number];
const hexRgb = (h: string): RGB => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];
const mixRgb = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const css = (c: RGB, k = 1, a = 1) =>
  `rgba(${[0, 1, 2]
    .map((i) => Math.round(Math.min(255, Math.max(0, c[i] * k))))
    .join(",")},${a})`;
const WHITE: RGB = [255, 255, 255];
const lum = (c: RGB) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;

type Box = { x: number; y: number; w: number; h: number };
type Shape = {
  body: string;
  box: Box;
  print: Box & { paper?: boolean };
  fill?: number;
  tube?: boolean;
  cap: (id: string) => ReactNode;
};

const rr = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y} H${x + w - r} Q${x + w} ${y} ${x + w} ${y + r} V${y + h - r} Q${x + w} ${y + h} ${x + w - r} ${y + h} H${x + r} Q${x} ${y + h} ${x} ${y + h - r} V${y + r} Q${x} ${y} ${x + r} ${y} Z`;

const ridges = (x: number, y: number, w: number, h: number, step = 2.6) =>
  Array.from({ length: Math.floor(w / step) }, (_, i) => (
    <line
      key={i}
      x1={x + 1 + i * step}
      y1={y + 1.5}
      x2={x + 1 + i * step}
      y2={y + h - 1.5}
      stroke="#000"
      strokeOpacity={i % 2 ? 0.14 : 0.06}
      strokeWidth="1"
    />
  ));

const SHAPES: Record<Kind, Shape> = {
  jar: {
    body: "M42 208 H158 Q162 208 162 214 V276 Q162 286 150 286 H50 Q38 286 38 276 V214 Q38 208 42 208 Z",
    box: { x: 38, y: 208, w: 124, h: 78 },
    print: { x: 38, y: 226, w: 124, h: 46, paper: true },
    cap: (id) => (
      <>
        <path d={rr(36, 172, 128, 38, 6)} fill={`url(#${id}-cap)`} />
        <g>{ridges(36, 178, 128, 30, 2.2)}</g>
        <path d={rr(36, 172, 128, 38, 6)} fill={`url(#${id}-capv)`} />
        <path d="M42 173.2 H158" stroke="#fff" strokeOpacity="0.7" strokeWidth="1.2" />
        <rect x="38" y="208" width="124" height="3" fill="#000" opacity="0.22" />
      </>
    ),
  },
  tube: {
    body: "M80 250 L67 74 Q66 60 74 58 L126 58 Q134 60 133 74 L120 250 Z",
    box: { x: 66, y: 58, w: 68, h: 192 },
    print: { x: 66, y: 104, w: 68, h: 110, paper: true },
    cap: (id) => (
      <>
        <path d="M62 40 H138 V58 H62 Z" fill={`url(#${id}-body)`} />
        <path d={rr(73, 248, 54, 38, 7)} fill={`url(#${id}-cap)`} />
        <g>{ridges(73, 256, 54, 28, 2.4)}</g>
        <path d={rr(73, 248, 54, 38, 7)} fill={`url(#${id}-capv)`} />
      </>
    ),
  },
  pump: {
    body: "M58 136 Q58 110 84 108 L116 108 Q142 110 142 136 L142 272 Q142 286 128 286 L72 286 Q58 286 58 272 Z",
    box: { x: 58, y: 108, w: 84, h: 178 },
    print: { x: 58, y: 160, w: 84, h: 90, paper: true },
    tube: true,
    fill: 132,
    cap: (id) => (
      <>
        <rect x="95.5" y="60" width="9" height="32" fill={`url(#${id}-cap)`} />
        <path d="M82 50 H126 Q132 50 132 55 V64 H78 V55 Q78 50 82 50 Z" fill={`url(#${id}-cap)`} />
        <path d={rr(80, 88, 40, 22, 3)} fill={`url(#${id}-cap)`} />
        <g>{ridges(80, 88, 40, 22, 2.2)}</g>
        <path d={rr(80, 88, 40, 22, 3)} fill={`url(#${id}-capv)`} />
      </>
    ),
  },
  dropper: {
    body: "M64 170 Q64 152 86 150 L86 140 L114 140 L114 150 Q136 152 136 170 L136 272 Q136 286 122 286 L78 286 Q64 286 64 272 Z",
    box: { x: 64, y: 140, w: 72, h: 146 },
    print: { x: 64, y: 192, w: 72, h: 70, paper: true },
    fill: 168,
    cap: (id) => (
      <>
        <path d="M86 118 V86 Q86 62 100 62 Q114 62 114 86 V118 Z" fill={`url(#${id}-bulb)`} />
        <path d={rr(80, 114, 40, 28, 3)} fill={`url(#${id}-cap)`} />
        <g>{ridges(80, 114, 40, 28, 2)}</g>
        <path d={rr(80, 114, 40, 28, 3)} fill={`url(#${id}-capv)`} />
      </>
    ),
  },
  perfume: {
    body: "M58 166 H142 Q154 166 156 178 L158 270 Q158 286 142 286 H58 Q42 286 42 270 L44 178 Q46 166 58 166 Z",
    box: { x: 42, y: 166, w: 116, h: 120 },
    print: { x: 66, y: 204, w: 68, h: 44, paper: true },
    fill: 178,
    cap: (id) => (
      <>
        <rect x="88" y="150" width="24" height="18" fill={`url(#${id}-cap)`} />
        <path d={rr(70, 96, 60, 56, 4)} fill={`url(#${id}-cap)`} />
      </>
    ),
  },
  mist: {
    body: "M62 154 Q62 130 86 128 L114 128 Q138 130 138 154 L138 272 Q138 286 124 286 L76 286 Q62 286 62 272 Z",
    box: { x: 62, y: 128, w: 76, h: 158 },
    print: { x: 62, y: 178, w: 76, h: 78, paper: true },
    tube: true,
    fill: 168,
    cap: (id) => (
      <>
        <path d={rr(82, 110, 36, 22, 3)} fill={`url(#${id}-cap)`} />
        <path d={rr(86, 82, 28, 30, 6)} fill={`url(#${id}-cap)`} />
      </>
    ),
  },
  bottle: {
    body: "M62 114 Q62 86 86 82 L114 82 Q138 86 138 114 L141 268 Q141 286 122 286 L78 286 Q59 286 59 268 Z",
    box: { x: 59, y: 82, w: 82, h: 204 },
    print: { x: 59, y: 140, w: 82, h: 100, paper: true },
    fill: 110,
    cap: (id) => (
      <>
        <path d={rr(78, 50, 44, 34, 6)} fill={`url(#${id}-cap)`} />
        <path d={rr(78, 50, 44, 34, 6)} fill={`url(#${id}-capv)`} />
        <path d="M80 63 H120" stroke="#000" strokeOpacity="0.45" />
        <path d="M80 51.5 H120" stroke="#fff" strokeOpacity="0.4" />
      </>
    ),
  },
  lip: {
    body: "M89 250 L85 152 Q85 144 91 143 L109 143 Q115 144 115 152 L111 250 Z",
    box: { x: 85, y: 143, w: 30, h: 107 },
    print: { x: 85, y: 166, w: 30, h: 60, paper: true },
    cap: (id) => (
      <>
        <path d="M83 128 H117 V143 H83 Z" fill={`url(#${id}-body)`} />
        <path d={rr(86, 248, 28, 38, 5)} fill={`url(#${id}-cap)`} />
      </>
    ),
  },
  stick: {
    body: rr(81, 224, 38, 62, 4),
    box: { x: 81, y: 224, w: 38, h: 62 },
    print: { x: 81, y: 236, w: 38, h: 38, paper: true },
    cap: (id) => (
      <>
        <path d={rr(81, 168, 38, 58, 5)} fill={`url(#${id}-cap)`} />
        <rect x="81" y="222" width="38" height="2.5" fill="#000" opacity="0.3" />
      </>
    ),
  },
};

const EXTENT: Record<Kind, { top: number; w: number }> = {
  jar: { top: 172, w: 128 },
  tube: { top: 37, w: 76 },
  pump: { top: 50, w: 101 },
  dropper: { top: 60, w: 72 },
  perfume: { top: 96, w: 116 },
  mist: { top: 80, w: 76 },
  bottle: { top: 48, w: 84 },
  stick: { top: 166, w: 38 },
  lip: { top: 128, w: 34 },
};
const pageZoom = (k: Kind) => Math.min(2.0, 250 / (290 - EXTENT[k].top), 185 / EXTENT[k].w);

function ProductArt({
  p,
  spin,
  className,
}: {
  p: ShelfProduct;
  spin?: MotionValue<number>;
  className?: string;
}) {
  const id = "ps" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const s = SHAPES[p.kind];
  const c = hexRgb(p.color);
  const k = hexRgb(p.cap);
  const lab = hexRgb(p.label);
  const a = p.glass ? (lum(c) > 200 ? 0.28 : 0.8) : 1;
  const liq = hexRgb(p.liquid ?? p.color);
  const { print: P, box: B } = s;
  const period = P.w * 2.6;
  const fallback = useMotionValue(0);
  const x = useTransform(spin ?? fallback, (v) => -((((v * period) % period) + period) % period));
  const nameSize = Math.min(10, P.w * 0.12, (P.w * 1.1) / p.short.length);
  const subSize = Math.min(6.8, P.w * 0.08, (P.w * 1.2) / (p.sub ?? "").length);

  if (p.imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={p.imageUrl}
        alt={p.name}
        className={className}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
          filter: "drop-shadow(0 12px 18px rgba(28,42,32,0.18))",
        }}
      />
    );
  }

  const printArt = (dx: number) => (
    <g transform={`translate(${dx} 0)`}>
      {P.paper && <rect x={P.x} y={P.y} width={P.w} height={P.h} fill={css(lab)} />}
      <text
        x={P.x + P.w / 2}
        y={P.y + P.h * 0.22}
        fill={p.ink}
        fontSize={Math.min(6.2, P.w * 0.072)}
        fontWeight="700"
        letterSpacing={Math.min(1.4, P.w * 0.02)}
        textAnchor="middle"
      >
        NUTRIGRAM
      </text>
      <text
        x={P.x + P.w / 2}
        y={P.y + P.h * 0.48}
        fill={p.ink}
        fontSize={nameSize}
        fontWeight="600"
        letterSpacing="-0.15"
        textAnchor="middle"
      >
        {p.short}
      </text>
      {p.sub && (
        <text
          x={P.x + P.w / 2}
          y={P.y + P.h * 0.65}
          fill={p.ink}
          fontSize={subSize}
          opacity="0.8"
          textAnchor="middle"
        >
          {p.sub}
        </text>
      )}
      <text
        x={P.x + P.w / 2}
        y={P.y + P.h * 0.87}
        fill={p.ink}
        opacity="0.6"
        fontSize={Math.min(5.8, P.w * 0.07)}
        textAnchor="middle"
      >
        {p.sizes[0]}
      </text>
    </g>
  );

  return (
    <svg viewBox="0 0 200 300" className={className} aria-hidden="true" overflow="visible">
      <defs>
        <linearGradient id={`${id}-body`} x1="0" x2="1">
          <stop offset="0" stopColor={css(c, 0.42, a)} />
          <stop offset="0.1" stopColor={css(c, 0.92, a)} />
          <stop offset="0.18" stopColor={css(mixRgb(c, WHITE, 0.16), 1, a)} />
          <stop offset="0.5" stopColor={css(c, 0.95, a)} />
          <stop offset="0.85" stopColor={css(c, 0.68, a)} />
          <stop offset="1" stopColor={css(c, 0.5, a)} />
        </linearGradient>
        <linearGradient id={`${id}-cap`} x1="0" x2="1">
          <stop offset="0" stopColor={css(k, 0.45)} />
          <stop offset="0.22" stopColor={css(mixRgb(k, WHITE, 0.55))} />
          <stop offset="0.55" stopColor={css(k, 0.9)} />
          <stop offset="1" stopColor={css(k, 0.45)} />
        </linearGradient>
        <linearGradient id={`${id}-capv`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.3" />
          <stop offset="1" stopColor="#000" stopOpacity="0.16" />
        </linearGradient>
        <linearGradient id={`${id}-shade`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.14" />
          <stop offset="0.85" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.2" />
        </linearGradient>
        <linearGradient id={`${id}-wrap`} x1="0" x2="1">
          <stop offset="0" stopColor={css(c, 0.42)} stopOpacity="1" />
          <stop offset="0.15" stopColor={css(c, 0.42)} stopOpacity="0" />
          <stop offset="0.85" stopColor={css(c, 0.42)} stopOpacity="0" />
          <stop offset="1" stopColor={css(c, 0.42)} stopOpacity="1" />
        </linearGradient>
        <linearGradient id={`${id}-liquid`} x1="0" x2="1">
          <stop offset="0" stopColor={css(liq, 0.72)} />
          <stop offset="0.4" stopColor={css(liq, 1)} />
          <stop offset="1" stopColor={css(liq, 0.7)} />
        </linearGradient>
        <clipPath id={`${id}-clip`}>
          <path d={s.body} />
        </clipPath>
        <radialGradient id={`${id}-bulb`} cx="0.35" cy="0.25" r="0.9">
          <stop offset="0" stopColor={css(mixRgb(k, WHITE, 0.4))} />
          <stop offset="1" stopColor={css(k, 0.55)} />
        </radialGradient>
        <radialGradient id={`${id}-floor`}>
          <stop offset="0" stopColor="#000" stopOpacity="0.28" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
      </defs>

      <ellipse cx="100" cy="287" rx={B.w * 0.7} ry="6" fill={`url(#${id}-floor)`} />
      <ellipse cx="100" cy="286.3" rx={B.w * 0.47} ry="1.4" fill="#000" opacity="0.35" />

      <path d={s.body} fill={`url(#${id}-body)`} />
      <g clipPath={`url(#${id}-clip)`}>
        {p.glass && s.fill !== undefined && (
          <>
            <rect
              x={B.x + 3}
              y={s.fill}
              width={B.w - 6}
              height={286 - s.fill - 9}
              fill={`url(#${id}-liquid)`}
              opacity="0.82"
            />
            <rect x={B.x} y="274" width={B.w} height="12" fill={css(c, 0.5, 0.55)} />
          </>
        )}
        <motion.g style={{ x }}>
          {printArt(0)}
          {printArt(period)}
        </motion.g>
        <rect x={B.x} y={P.y - 2} width={B.w} height={P.h + 4} fill={`url(#${id}-wrap)`} opacity="0.5" />
        <rect x={B.x} y={B.y} width={B.w} height={B.h} fill={`url(#${id}-shade)`} />
      </g>
      <path d={s.body} fill="none" stroke={css(c, 0.45, 0.45)} strokeWidth="0.7" />
      {s.cap(id)}
    </svg>
  );
}

const SPRING = { type: "spring" as const, bounce: 0, duration: 0.55 };

export function NutrigramProductShelf() {
  const { totalItems, addItem } = useCart();
  const [products, setProducts] = useState<ShelfProduct[]>(DEFAULT_NUTRIGRAM_PRODUCTS);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [openId, setOpenId] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const bagRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const productParam = params.get("product");
    if (productParam && products.some((p) => p.id === productParam)) {
      setOpenId(productParam);
    }
    const categoryParam = params.get("category");
    if (categoryParam) {
      const matched = products.find(
        (p) => p.category.toLowerCase() === categoryParam.toLowerCase()
      );
      if (matched) {
        setSelectedCategory(matched.category);
      }
    }
  }, [products]);

  useEffect(() => {
    const controller = new AbortController();
    fetchPublicProducts(controller.signal)
      .then((apiItems) => {
        if (!controller.signal.aborted && apiItems.length > 0) {
          setProducts(apiItems.map(mapApiProductToShelf));
        }
      })
      .catch(() => {
        // Keep curated Nutrigram defaults if backend has no products yet
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!openId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openId]);

  const categories = useMemo(
    () => ["All", ...Array.from(new Set(products.map((p) => p.category)))],
    [products]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchCat = selectedCategory === "All" || p.category === selectedCategory;
      const matchQuery = !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
      return matchCat && matchQuery;
    });
  }, [products, search, selectedCategory]);

  const rows = useMemo(() => {
    const chunked: ShelfProduct[][] = [];
    for (let i = 0; i < filtered.length; i += 4) {
      chunked.push(filtered.slice(i, i + 4));
    }
    return chunked;
  }, [filtered]);

  const open = products.find((p) => p.id === openId) ?? null;

  const handleAddToCart = (p: ShelfProduct, size: string, qty: number, unitPrice: number) => {
    const cartProduct: ApiProduct = {
      _id: p.id,
      name: p.name,
      category: p.category,
      packSize: size,
      price: p.compareAt ?? unitPrice,
      finalPrice: unitPrice,
      discountPercent: 0,
      stock: p.stock ?? 50,
      shown: true,
      image: p.imageUrl ? { url: p.imageUrl, publicId: p.id } : undefined,
    };
    for (let i = 0; i < qty; i += 1) {
      addItem(cartProduct);
    }
    bagRef.current?.animate(
      [{ transform: "scale(1)" }, { transform: "scale(1.16)" }, { transform: "scale(1)" }],
      { duration: 300, easing: "ease-out" }
    );
  };

  return (
    <div className="ng-shelf-root">
      <div className="ng-journey-dots-bg" aria-hidden="true" />
      <div className="ng-journey-header-glow" aria-hidden="true" />
      <header className="ng-shelf-topbar">
        <Link href="/" className="ng-shelf-back-home">
          <ArrowLeft size={16} aria-hidden="true" />
          <span>NUTRIGRAM</span>
        </Link>

        <button
          ref={bagRef}
          type="button"
          onClick={() => setCartOpen(true)}
          className="ng-shelf-bag-btn"
          aria-label={`Bag, ${totalItems} ${totalItems === 1 ? "item" : "items"}`}
        >
          <ShoppingBag size={19} strokeWidth={1.7} aria-hidden="true" />
          {totalItems > 0 && <span className="ng-shelf-bag-count">{totalItems}</span>}
        </button>
      </header>

      <LayoutGroup>
        <main className="ng-shelf-main" style={{ position: "relative", zIndex: 1 }}>
          <header className="ng-journey-header" style={{ marginBottom: "2.25rem" }}>
            <div className="ng-journey-badge">
              <Sparkles className="ng-journey-badge-icon" aria-hidden="true" />
              <span>NUTRIGRAM STORE</span>
            </div>
            <h1 className="ng-journey-heading">
              Nutrigram{" "}
              <span className="ng-journey-heading-gradient">Pantry</span>{" "}
              <span className="ng-journey-heading-accent">Shelf</span>
            </h1>
            <p className="ng-journey-sub">
              Tap any jar, pouch, or bottle to inspect details, add to cart, or order directly on WhatsApp.
            </p>
          </header>

          <div className="ng-shelf-controls">
            <label className="ng-shelf-search">
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search flours, seeds, millets..."
                aria-label="Search products"
              />
            </label>

            <div className="ng-shelf-cats" role="tablist" aria-label="Product categories">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={selectedCategory === cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`ng-shelf-cat-pill ${
                    selectedCategory === cat ? "ng-shelf-cat-pill--active" : ""
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {rows.length === 0 ? (
            <p className="ng-shelf-empty">No products match. Try another search or category.</p>
          ) : (
            rows.map((row, r) => (
              <section key={r} className="ng-shelf-row-section">
                <div className="ng-shelf-grid">
                  {row.map((p) => (
                    <div key={p.id} className="ng-shelf-slot">
                      {openId === p.id ? (
                        <div className="ng-shelf-placeholder" />
                      ) : (
                        <motion.button
                          layoutId={`product-${p.id}`}
                          type="button"
                          onClick={() => setOpenId(p.id)}
                          aria-label={`${p.name}, ₹${p.price}`}
                          transition={SPRING}
                          className="ng-shelf-item-btn"
                        >
                          <ProductArt p={p} className="ng-shelf-art" />
                        </motion.button>
                      )}
                    </div>
                  ))}
                </div>

                <div aria-hidden="true" className="ng-shelf-ledge">
                  <div className="ng-shelf-ledge-top" />
                  <div className="ng-shelf-ledge-front" />
                  <div className="ng-shelf-ledge-shadow" />
                </div>

                <div className="ng-shelf-labels">
                  {row.map((p) => (
                    <div key={p.id} className="ng-shelf-label-cell">
                      <div className="ng-shelf-item-name">{p.short}</div>
                      <div className="ng-shelf-item-price">₹{p.price}</div>
                    </div>
                  ))}
                </div>
              </section>
            ))
          )}
        </main>

        <AnimatePresence>
          {open && (
            <ProductDetailOverlay
              key={open.id}
              p={open}
              onClose={() => setOpenId(null)}
              onAdd={handleAddToCart}
              totalItems={totalItems}
              onOpenCart={() => setCartOpen(true)}
            />
          )}
        </AnimatePresence>
      </LayoutGroup>
      <CartDrawer open={cartOpen} onClose={() => setCartOpen(false)} />
    </div>
  );
}

function ProductDetailOverlay({
  p,
  onClose,
  onAdd,
  totalItems,
  onOpenCart,
}: {
  p: ShelfProduct;
  onClose: () => void;
  onAdd: (p: ShelfProduct, size: string, qty: number, unitPrice: number) => void;
  totalItems: number;
  onOpenCart: () => void;
}) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const spin = useMotionValue(0);
  const [size, setSize] = useState(p.sizes[0]);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const [section, setSection] = useState<string | null>("Details");
  const [showcaseMode, setShowcaseMode] = useState<"overview" | "specs">("overview");
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const detailBagRef = useRef<HTMLButtonElement | null>(null);
  const drag = useRef<{ x: number; v: number; samples: { x: number; t: number }[] } | null>(null);
  const [flying, setFlying] = useState<{
    key: number;
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    imageUrl: string;
  } | null>(null);

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
    if (reduce) return;
    const c = animate(spin, 1, { duration: 1.1, ease: [0.25, 0.1, 0.25, 1], delay: 0.1 });
    return () => c.stop();
  }, [spin, reduce]);

  const sizeMultiplier = p.sizes.indexOf(size) > 0 ? 1.8 : 1;
  const price = Math.round(p.price * sizeMultiplier);
  const total = price * qty;

  const finishAdd = () => {
    onAdd(p, size, qty, price);
    setAdded(true);
    setTimeout(() => setAdded(false), 1800);
    detailBagRef.current?.animate(
      [{ transform: "scale(1)" }, { transform: "scale(1.22)" }, { transform: "scale(1)" }],
      { duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
    );
  };

  const handleAdd = () => {
    if (
      !reduce &&
      p.imageUrl &&
      stageRef.current &&
      detailBagRef.current &&
      !flying
    ) {
      const fromRect = stageRef.current.getBoundingClientRect();
      const toRect = detailBagRef.current.getBoundingClientRect();
      setFlying({
        key: Date.now(),
        fromX: fromRect.left + fromRect.width / 2 - 52,
        fromY: fromRect.top + fromRect.height / 2 - 52,
        toX: toRect.left + toRect.width / 2 - 52,
        toY: toRect.top + toRect.height / 2 - 52,
        imageUrl: p.imageUrl,
      });
      return;
    }
    finishAdd();
  };

  const handleBuyNowCheckout = () => {
    onAdd(p, size, qty, price);
    onClose();
    router.push("/checkout");
  };

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    spin.stop();
    drag.current = { x: e.clientX, v: spin.get(), samples: [{ x: e.clientX, t: e.timeStamp }] };
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    spin.set(d.v - (e.clientX - d.x) / 380);
    d.samples.push({ x: e.clientX, t: e.timeStamp });
    if (d.samples.length > 5) d.samples.shift();
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const first = d.samples[0];
    const last = d.samples[d.samples.length - 1];
    const vx = last.t > first.t ? ((last.x - first.x) / (last.t - first.t)) * 1000 : 0;
    const velocity = -vx / 380;
    const projected = spin.get() + ((velocity / 1000) * 0.998) / (1 - 0.998);
    animate(spin, Math.round(projected), { type: "spring", bounce: 0, duration: 0.9, velocity });
  };

  const sections: [string, ReactNode][] = [
    [
      "Details",
      <ul key="d" className="ng-shelf-bullets">
        {p.benefits.map((b) => (
          <li key={b}>{b}</li>
        ))}
      </ul>,
    ],
    ["Ingredients", <p key="i">{p.ingredients}</p>],
    ["How to use", <p key="h">{p.howTo}</p>],
  ];

  return (
    <motion.div role="dialog" aria-modal="true" aria-label={p.name} className="ng-shelf-modal-wrap">
      <motion.div
        className={`ng-shelf-modal-bg${showcaseMode === "specs" ? " ng-shelf-modal-bg--specs" : ""}`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.32 }}
      />
      <div className={`ng-shelf-modal-grid${showcaseMode === "specs" ? " ng-shelf-modal-grid--flipped" : ""}`}>
        <div className="ng-shelf-modal-left">
          <div className={`ng-shelf-spatial-stage${showcaseMode === "specs" ? " is-specs" : ""}`}>
            <motion.div
              ref={stageRef}
              layoutId={`product-${p.id}`}
              transition={SPRING}
              className="ng-shelf-drag-stage"
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
            >
              <motion.div
                key={`${p.id}-${showcaseMode}`}
                className="ng-shelf-zoom-box"
                initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.92, filter: "blur(10px)" }}
                animate={{
                  opacity: 1,
                  scale: p.imageUrl ? 1.15 : pageZoom(p.kind),
                  filter: "blur(0px)",
                }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
              >
                <ProductArt p={p} spin={spin} className="ng-shelf-art" />
              </motion.div>
            </motion.div>
          </div>
          <div aria-hidden="true" className="ng-shelf-pedestal" />
          <div className="ng-shelf-stage-status">
            <span className="ng-shelf-status-pill">
              <i aria-hidden="true" />
              {p.stock === 0 ? "OUT OF STOCK" : "IN STOCK · FRESH BATCH"}
            </span>
            <p className="ng-shelf-drag-hint">Drag to turn</p>
          </div>
        </div>

        <motion.div
          key={`detail-${p.id}-${showcaseMode}`}
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 14, filter: "blur(8px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
          className="ng-shelf-modal-right"
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "1rem",
            }}
          >
            <button ref={closeRef} type="button" onClick={onClose} className="ng-shelf-back-btn">
              <ChevronLeft size={16} strokeWidth={2.2} aria-hidden="true" />
              <span>Shelf</span>
            </button>

            <button
              ref={detailBagRef}
              type="button"
              onClick={onOpenCart}
              className="ng-shelf-bag-btn"
              aria-label={`Bag, ${totalItems} ${totalItems === 1 ? "item" : "items"}`}
            >
              <ShoppingBag size={19} strokeWidth={1.7} aria-hidden="true" />
              {totalItems > 0 && <span className="ng-shelf-bag-count">{totalItems}</span>}
            </button>
          </div>

          <div className="ng-shelf-detail-cat">{p.category}</div>
          <h2 className="ng-shelf-detail-title">{p.name}</h2>
          <p className="ng-shelf-detail-tagline">{p.tagline}</p>

          <div className="ng-shelf-rating">
            <span className="ng-shelf-stars" aria-label={`Rated ${p.rating} out of 5`}>
              {[0, 1, 2, 3, 4].map((i) => (
                <Star
                  key={i}
                  size={14}
                  fill={i < Math.round(p.rating) ? "#26432f" : "transparent"}
                  strokeWidth={1.5}
                />
              ))}
            </span>
            <span>
              {p.rating.toFixed(1)} · {p.reviews.toLocaleString()} ratings
            </span>
          </div>

          <div className="ng-shelf-price-row">
            <span className="ng-shelf-price-now">₹{price}</span>
            {p.compareAt && (
              <span className="ng-shelf-price-old">
                ₹{Math.round(p.compareAt * sizeMultiplier)}
              </span>
            )}
          </div>

          <p className="ng-shelf-detail-desc">{p.description}</p>

          <fieldset className="ng-shelf-size-group">
            <legend>Pack Size</legend>
            <div className="ng-shelf-size-grid">
              {p.sizes.map((sz, i) => {
                const on = size === sz;
                return (
                  <label
                    key={sz}
                    className={`ng-shelf-size-opt ${on ? "ng-shelf-size-opt--active" : ""}`}
                  >
                    <input
                      type="radio"
                      name="size"
                      value={sz}
                      checked={on}
                      onChange={() => setSize(sz)}
                      className="ng-sr-only"
                    />
                    <span>{sz}</span>
                    <span>₹{Math.round(p.price * (i > 0 ? 1.8 : 1))}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="ng-shelf-cta-row">
            <div className="ng-shelf-qty">
              <button
                type="button"
                aria-label="Decrease quantity"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                disabled={qty === 1}
              >
                <Minus size={15} />
              </button>
              <span aria-live="polite">{qty}</span>
              <button
                type="button"
                aria-label="Increase quantity"
                onClick={() => setQty((q) => Math.min(10, q + 1))}
              >
                <Plus size={15} />
              </button>
            </div>

            <button type="button" onClick={handleAdd} className="ng-shelf-add-btn">
              <ShoppingBag size={16} aria-hidden="true" />
              <span>{added ? "Added to Cart" : "Add to Cart"}</span>
            </button>

            <button
              type="button"
              onClick={handleBuyNowCheckout}
              className="ng-shelf-wa-btn"
            >
              <MessageCircle size={16} aria-hidden="true" />
              <span>Buy Now · ₹{total}</span>
            </button>
          </div>

          {showcaseMode === "specs" && (
            <div className="ng-shelf-purity-card">
              <div className="ng-shelf-purity-row">
                <div className="ng-shelf-purity-head">
                  <span>Natural Purity</span>
                  <strong>100%</strong>
                </div>
                <div className="ng-shelf-purity-track">
                  <motion.div
                    className="ng-shelf-purity-fill"
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                  />
                </div>
              </div>
              <div className="ng-shelf-purity-row">
                <div className="ng-shelf-purity-head">
                  <span>Freshness &amp; Quality</span>
                  <strong>98%</strong>
                </div>
                <div className="ng-shelf-purity-track">
                  <motion.div
                    className="ng-shelf-purity-fill ng-shelf-purity-fill--gold"
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 0.98 }}
                    transition={{ duration: 0.72, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
                  />
                </div>
              </div>
            </div>
          )}

          <div className="ng-shelf-accordions">
            {sections.map(([title, body]) => {
              const isOpen = section === title;
              return (
                <div key={title} className="ng-shelf-acc-item">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setSection(isOpen ? null : title)}
                    className="ng-shelf-acc-btn"
                  >
                    <span>{title}</span>
                    <ChevronDown
                      size={16}
                      className={isOpen ? "ng-shelf-chevron-open" : ""}
                    />
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={SPRING}
                        className="ng-shelf-acc-body"
                      >
                        <div>{body}</div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </motion.div>
      </div>

      <div className="ng-shelf-mode-dock" role="tablist" aria-label="Product showcase view">
        <button
          type="button"
          role="tab"
          aria-selected={showcaseMode === "overview"}
          className={`ng-shelf-mode-btn${showcaseMode === "overview" ? " is-active" : ""}`}
          onClick={() => setShowcaseMode("overview")}
        >
          {showcaseMode === "overview" && (
            <motion.span layoutId="shelf-mode-pill" className="ng-shelf-mode-pill" transition={SPRING} />
          )}
          <span>Overview</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={showcaseMode === "specs"}
          className={`ng-shelf-mode-btn${showcaseMode === "specs" ? " is-active" : ""}`}
          onClick={() => setShowcaseMode("specs")}
        >
          {showcaseMode === "specs" && (
            <motion.span layoutId="shelf-mode-pill" className="ng-shelf-mode-pill" transition={SPRING} />
          )}
          <span>Purity &amp; Specs</span>
        </button>
      </div>
      {flying && (
        <motion.img
          key={flying.key}
          src={flying.imageUrl}
          alt=""
          aria-hidden="true"
          initial={{
            x: flying.fromX,
            y: flying.fromY,
            scale: 1,
            opacity: 1,
            rotate: 0,
          }}
          animate={{
            x: [flying.fromX, (flying.fromX + flying.toX) / 2, flying.toX],
            y: [
              flying.fromY,
              Math.min(flying.fromY, flying.toY) - 90,
              flying.toY,
            ],
            scale: [1, 0.72, 0.2],
            opacity: [1, 1, 0.2],
            rotate: [0, -8, 10],
          }}
          transition={{ duration: 0.58, ease: [0.22, 1, 0.36, 1] }}
          onAnimationComplete={() => {
            setFlying(null);
            finishAdd();
          }}
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            width: 104,
            height: 104,
            objectFit: "contain",
            borderRadius: 14,
            pointerEvents: "none",
            zIndex: 140,
            filter: "drop-shadow(0 14px 24px rgba(28, 42, 32, 0.22))",
          }}
        />
      )}
    </motion.div>
  );
}
