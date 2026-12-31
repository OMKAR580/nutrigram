import { isValidProductImageUrl, type Product } from "@/types/product";

export interface CategorySummary {
  key: string;
  label: string;
  imageUrl?: string;
}

export function extractUniqueCategories(
  products: Product[]
): CategorySummary[] {
  if (!Array.isArray(products)) {
    return [];
  }

  const byKey = new Map<string, CategorySummary>();

  for (const product of products) {
    if (!product || typeof product.category !== "string") {
      continue;
    }

    const label = product.category.trim();
    if (label.length === 0) {
      continue;
    }

    const key = label.toLowerCase();
    const validImage = isValidProductImageUrl(product.image?.url)
      ? product.image.url
      : undefined;

    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        key,
        label,
        imageUrl: validImage,
      });
    } else if (!existing.imageUrl && validImage) {
      existing.imageUrl = validImage;
    }
  }

  return Array.from(byKey.values());
}

export function filterProductsByCategory(
  products: Product[],
  categoryLabel: string
): Product[] {
  const target = categoryLabel.trim().toLowerCase();
  if (!target) {
    return [];
  }

  return products.filter(
    (product) =>
      typeof product.category === "string" &&
      product.category.trim().toLowerCase() === target
  );
}

export function reconcileSelectedCategory(
  selectedCategory: string | null,
  categories: CategorySummary[]
): string | null {
  if (!selectedCategory) {
    return null;
  }

  const target = selectedCategory.trim().toLowerCase();
  if (!target) {
    return null;
  }

  const match = categories.find((category) => category.key === target);
  return match ? match.label : null;
}

