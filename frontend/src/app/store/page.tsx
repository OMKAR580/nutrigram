import type { Metadata } from "next";
import { NutrigramProductShelf } from "@/components/ui/nutrigram-product-shelf";

export const metadata: Metadata = {
  title: "Store | Nutrigram – Natural Pantry",
  description:
    "Explore Nutrigram flours, seeds, millets, and everyday pantry essentials.",
};

export default function StorePage() {
  return <NutrigramProductShelf />;
}

