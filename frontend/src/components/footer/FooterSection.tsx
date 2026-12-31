"use client";

import React from "react";
import BeamWordmarkFooter, {
  type FooterColumn,
  type FooterCredit,
  type FooterSocial,
} from "@/components/ui/beam-wordmark-footer";

const NUTRIGRAM_SOCIALS: FooterSocial[] = [
  { label: "Instagram", href: "#", icon: "instagram" },
  { label: "YouTube", href: "#", icon: "youtube" },
  { label: "X", href: "#", icon: "x" },
  { label: "LinkedIn", href: "#", icon: "linkedin" },
];

const NUTRIGRAM_COLUMNS: FooterColumn[] = [
  {
    title: "Explore",
    links: [
      { label: "Home", href: "#top" },
      { label: "Our Collection", href: "#collection-preview" },
      { label: "Shop by Category", href: "#shop-by-category" },
      { label: "Our Story", href: "#our-story" },
    ],
  },
  {
    title: "Nutrigram",
    links: [
      { label: "Why Choose Us", href: "#why-choose-nutrigram" },
      { label: "Bring Goodness Home", href: "#final-cta" },
      { label: "Pantry Essentials", href: "#collection-preview" },
    ],
  },
];

const NUTRIGRAM_CREDITS: FooterCredit[] = [
  {
    lead: "Nutrigram · Orders are confirmed on ",
    label: "WhatsApp",
    tail: "",
  },
  {
    lead: "Browse ",
    label: "Our Collection",
    href: "#collection-preview",
  },
];

export function FooterSection() {
  return (
    <BeamWordmarkFooter
      id="footer"
      brand="Nutrigram"
      wordmark="NUTRIGRAM"
      company="Nutrigram Natural Pantry"
      socials={NUTRIGRAM_SOCIALS}
      columns={NUTRIGRAM_COLUMNS}
      credits={NUTRIGRAM_CREDITS}
      background="#0d1b12"
      ink="#f2f4ec"
      muted="#a3b5a8"
      accent="#d9ae59"
      wordTop="#2e563b"
      wordFoot="#09130c"
      fontSans="var(--font-heading), var(--font-body), sans-serif"
      wordWeight={700}
      cut={0.12}
    />
  );
}

