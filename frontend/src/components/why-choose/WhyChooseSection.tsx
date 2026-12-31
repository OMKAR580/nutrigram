"use client";

import React from "react";
import { Compass, FileText, Layers, ShoppingBag, Sparkles } from "lucide-react";
import { CardDeal, type DealCard } from "@/components/ui/card-deal";
import { ServiceCard } from "@/components/ui/service-card";

export interface WhyChooseItem {
  id: string;
  number: string;
  tag: string;
  title: string;
  description: string;
  href: string;
  ctaLabel: string;
}

export const WHY_CHOOSE_ITEMS: readonly WhyChooseItem[] = [
  {
    id: "selection",
    number: "01",
    tag: "CURATED RANGE",
    title: "Thoughtful Selection",
    description:
      "A focused collection of everyday pantry staples, selected so each item has a clear place in your kitchen.",
    href: "#collection-preview",
    ctaLabel: "VIEW COLLECTION",
  },
  {
    id: "details",
    number: "02",
    tag: "TRANSPARENT INFO",
    title: "Clear Product Details",
    description:
      "View pack sizes, pricing, discounts, and straightforward descriptions upfront before adding anything to your cart.",
    href: "/store",
    ctaLabel: "SEE PRODUCTS",
  },
  {
    id: "discovery",
    number: "03",
    tag: "BROWSE EASILY",
    title: "Easy Product Discovery",
    description:
      "Explore featured essentials or filter products by category to find what fits your daily cooking routine.",
    href: "#shop-by-category",
    ctaLabel: "BROWSE CATEGORIES",
  },
  {
    id: "ordering",
    number: "04",
    tag: "SMOOTH CHECKOUT",
    title: "Simple Ordering",
    description:
      "Add items to your cart, adjust quantities within live stock availability, and manage your order in a few steps.",
    href: "/store",
    ctaLabel: "START ORDERING",
  },
] as const;

const ITEM_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  selection: Layers,
  details: FileText,
  discovery: Compass,
  ordering: ShoppingBag,
};

function ColorfulDecor({ id }: { id: string }) {
  switch (id) {
    case "selection":
      return (
        <svg viewBox="0 0 120 120" className="ng-service-card-decor-svg" fill="none">
          <defs>
            <linearGradient id="ng-dec-jar" x1="22" y1="26" x2="96" y2="108" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F2C14E" />
              <stop offset="55%" stopColor="#E09F3E" />
              <stop offset="100%" stopColor="#C87D28" />
            </linearGradient>
            <linearGradient id="ng-dec-leaf" x1="65" y1="14" x2="105" y2="68" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#52B788" />
              <stop offset="100%" stopColor="#26432F" />
            </linearGradient>
          </defs>
          <circle cx="62" cy="64" r="44" fill="#F2C14E" fillOpacity="0.18" />
          <rect x="28" y="34" width="56" height="64" rx="16" fill="url(#ng-dec-jar)" />
          <rect x="34" y="22" width="44" height="14" rx="6" fill="#26432F" />
          <rect x="36" y="52" width="40" height="26" rx="8" fill="#FFFDF7" />
          <path d="M56 58 C60 63, 60 69, 56 73 C52 69, 52 63, 56 58 Z" fill="#2D6A4F" />
          <path d="M74 22 C94 18, 106 34, 96 54 C84 52, 74 38, 74 22 Z" fill="url(#ng-dec-leaf)" />
          <circle cx="92" cy="78" r="8" fill="#E76F51" />
        </svg>
      );
    case "details":
      return (
        <svg viewBox="0 0 120 120" className="ng-service-card-decor-svg" fill="none">
          <defs>
            <linearGradient id="ng-dec-card" x1="20" y1="18" x2="96" y2="104" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#40916C" />
              <stop offset="100%" stopColor="#1B4332" />
            </linearGradient>
          </defs>
          <circle cx="64" cy="62" r="44" fill="#40916C" fillOpacity="0.16" />
          <rect x="24" y="22" width="66" height="78" rx="14" fill="url(#ng-dec-card)" />
          <rect x="36" y="38" width="42" height="8" rx="4" fill="#F2C14E" />
          <rect x="36" y="54" width="32" height="7" rx="3.5" fill="#D8F3DC" />
          <rect x="36" y="68" width="38" height="7" rx="3.5" fill="#D8F3DC" fillOpacity="0.8" />
          <circle cx="88" cy="84" r="18" fill="#F2C14E" />
          <path d="M80 84 L86 90 L97 78" stroke="#182C1F" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "discovery":
      return (
        <svg viewBox="0 0 120 120" className="ng-service-card-decor-svg" fill="none">
          <defs>
            <linearGradient id="ng-dec-comp" x1="18" y1="18" x2="98" y2="98" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#2A9D8F" />
              <stop offset="100%" stopColor="#1D5C55" />
            </linearGradient>
          </defs>
          <circle cx="60" cy="60" r="44" fill="#2A9D8F" fillOpacity="0.16" />
          <circle cx="56" cy="56" r="34" fill="url(#ng-dec-comp)" />
          <circle cx="56" cy="56" r="24" fill="#FFFDF7" />
          <polygon points="56,36 63,56 56,52 49,56" fill="#E76F51" />
          <polygon points="56,76 63,56 56,60 49,56" fill="#26432F" />
          <circle cx="56" cy="56" r="4.5" fill="#F2C14E" />
          <rect x="80" y="76" width="22" height="10" rx="5" transform="rotate(42 80 76)" fill="#F2C14E" />
        </svg>
      );
    case "ordering":
    default:
      return (
        <svg viewBox="0 0 120 120" className="ng-service-card-decor-svg" fill="none">
          <defs>
            <linearGradient id="ng-dec-bag" x1="26" y1="34" x2="92" y2="104" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#E76F51" />
              <stop offset="55%" stopColor="#E9964A" />
              <stop offset="100%" stopColor="#F2C14E" />
            </linearGradient>
          </defs>
          <circle cx="62" cy="62" r="44" fill="#E76F51" fillOpacity="0.15" />
          <path d="M42 40 C42 26, 76 26, 76 40" stroke="#26432F" strokeWidth="6" strokeLinecap="round" />
          <rect x="28" y="38" width="62" height="62" rx="15" fill="url(#ng-dec-bag)" />
          <circle cx="59" cy="68" r="14" fill="#FFFDF7" />
          <path d="M53 68 L57.5 72.5 L66 63.5" stroke="#26432F" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
}

export function WhyChooseSection() {
  const cards: DealCard[] = WHY_CHOOSE_ITEMS.map((item) => {
    const Icon = ITEM_ICONS[item.id] ?? Layers;
    const decor = <ColorfulDecor id={item.id} />;
    return {
      label: `${item.number} ${item.title}: ${item.description}`,
      staticContent: (
        <ServiceCard
          eyebrow={`${item.number} · ${item.tag}`}
          title={item.title}
          description={item.description}
          href={item.href}
          ctaLabel={item.ctaLabel}
          icon={Icon}
          decor={decor}
          interactive={false}
          className="ng-why-card-face"
        />
      ),
      content: (
        <ServiceCard
          eyebrow={`${item.number} · ${item.tag}`}
          title={item.title}
          description={item.description}
          href={item.href}
          ctaLabel={item.ctaLabel}
          icon={Icon}
          decor={decor}
          className="ng-why-card-face"
        />
      ),
    };
  });

  return (
    <CardDeal
      id="why-choose-nutrigram"
      ariaLabel="Why Choose Nutrigram"
      cards={cards}
      columns={2}
      aspect={0.62}
      radius={24}
      length={3.2}
      tint="#26432F"
      tintInk="#FFFFFF"
      shade="#182c1f"
      curl={95}
      headroom={0.3}
      footroom={0.07}
      className="ng-why-section"
    >
      <div className="ng-why-backdrop" aria-hidden="true" />
      <div className="ng-why-header-glow" aria-hidden="true" />

      <header className="ng-why-header">
        <span className="ng-why-eyebrow">
          <Sparkles className="ng-why-eyebrow-icon" aria-hidden="true" />
          <span>WHY CHOOSE NUTRIGRAM</span>
        </span>
        <h2 className="ng-why-heading">
          <span className="ng-why-heading-gradient">Goodness in</span>{" "}
          <span className="ng-why-heading-accent">Every Choice.</span>
        </h2>
        <p className="ng-why-sub">
          Discover a simpler way to explore everyday pantry essentials.
        </p>
      </header>
    </CardDeal>
  );
}
