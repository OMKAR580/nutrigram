export type StoryStageId = "origin" | "craft" | "freshness" | "kitchen";

export interface StoryStage {
  id: StoryStageId;
  step: string;
  eyebrow: string;
  title: string;
  summary: string;
  detail: string;
  image: string;
  imageAlt: string;
  highlights: readonly string[];
  standards: readonly string[];
  restRotate: number;
  activeRotate: number;
}

export const STORY_STAGES: readonly StoryStage[] = [
  {
    id: "origin",
    step: "01",
    eyebrow: "01 / PURE HARVEST",
    title: "Harvested from Trusted Farms",
    summary: "Sun-ripened whole grains and seeds selected at peak maturity for clean natural flavor.",
    detail:
      "Every Nutrigram staple begins with careful crop selection. We look for clean, mature whole grains and seeds before anything reaches our kitchen.",
    image: "/images/Gemini_Generated_Image (1).png",
    imageAlt: "Golden wheat stalks and plump whole wheat kernels arranged on a warm cream surface",
    highlights: ["Whole Grain Selection", "Peak Harvest Timing", "Natural Aroma"],
    standards: ["Zero artificial colors", "Careful lot screening", "Clean raw ingredients"],
    restRotate: 1.5,
    activeRotate: -2.2,
  },
  {
    id: "craft",
    step: "02",
    eyebrow: "02 / CAREFUL MILLING",
    title: "Crafted with Traditional Care",
    summary: "Thoughtful processing inspired by traditional milling preserves natural texture and warmth.",
    detail:
      "Rather than rushing ingredients through harsh bleaching or fillers, our approach honors traditional kitchen craft to keep everyday staples honest and wholesome.",
    image: "/images/Gemini_Generated_Image_1ef9f0162deb0f24.png",
    imageAlt: "Traditional stone grain mill grinding whole wheat kernels into fresh flour",
    highlights: ["Traditional Craft", "Honest Texture", "No Bleaches"],
    standards: ["Zero synthetic preservatives", "No unnecessary fillers", "Consistent texture"],
    restRotate: -1.5,
    activeRotate: 2.2,
  },
  {
    id: "freshness",
    step: "03",
    eyebrow: "03 / SEALED FRESH",
    title: "Small-Batch Packed for Freshness",
    summary: "Packed in resealable forest-green pouches to protect aroma and crisp pantry quality.",
    detail:
      "Once prepared, staples are packed in clean, resealable matte pouches designed to shield ingredients from moisture and keep your kitchen shelf fresh.",
    image: "/images/Gemini_Generated_Image (3).png",
    imageAlt: "Three ceramic bowls filled with finely milled, soft whole wheat flour",
    highlights: ["Resealable Pouch", "Small-Batch Packing", "Aroma Protection"],
    standards: ["Food-grade barrier pouch", "Batch-checked seals", "Clear pack weights"],
    restRotate: 1.5,
    activeRotate: -2.2,
  },
  {
    id: "kitchen",
    step: "04",
    eyebrow: "04 / TO YOUR KITCHEN",
    title: "From Nature Straight to Your Table",
    summary: "Simple, transparent ordering that brings everyday wholesome essentials to your home.",
    detail:
      "Browse transparent prices, order directly in minutes, and bring simple, everyday nourishment straight from our pantry collection to your home kitchen.",
    image: "/images/Gemini_Generated_Image.png",
    imageAlt: "Nutrigram Natural Pantry whole wheat flour pouch on a forest-green marble kitchen counter",
    highlights: ["Direct Ordering", "Transparent Pricing", "Everyday Kitchens"],
    standards: ["Verified customer accounts", "Live stock availability", "Direct order support"],
    restRotate: -1.5,
    activeRotate: 2.2,
  },
] as const;

export function getActiveStageIndexForProgress(progress: number): number {
  if (!Number.isFinite(progress) || progress <= 0.02) {
    return -1;
  }
  if (progress < 0.28) {
    return 0;
  }
  if (progress < 0.54) {
    return 1;
  }
  if (progress < 0.78) {
    return 2;
  }
  return 3;
}

