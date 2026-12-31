"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { isValidProductImageUrl, type Product } from "@/types/product";

export const CART_STORAGE_KEY = "nutrigram_cart_v1";
export const MAX_CART_QUANTITY_PER_ITEM = 50;

export interface CartLine {
  productId: string;
  name: string;
  packSize: string;
  price: number;
  imageUrl?: string;
  quantity: number;
  stockSeen: number;
}

interface CartContextValue {
  items: CartLine[];
  totalItems: number;
  getItemQuantity: (productId: string) => number;
  addItem: (product: Product) => boolean;
  updateQuantity: (productId: string, quantity: number) => void;
  removeItem: (productId: string) => void;
  clearCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function getMaxAllowedQuantity(stock: number): number {
  if (!Number.isInteger(stock) || stock <= 0) {
    return 0;
  }
  return Math.min(stock, MAX_CART_QUANTITY_PER_ITEM);
}

export function sanitizeStoredCart(raw: unknown): CartLine[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const valid: CartLine[] = [];
  const seenIds = new Set<string>();

  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Partial<CartLine>;

    if (
      typeof item.productId !== "string" ||
      item.productId.trim().length === 0 ||
      seenIds.has(item.productId) ||
      typeof item.name !== "string" ||
      item.name.trim().length === 0 ||
      typeof item.packSize !== "string" ||
      item.packSize.trim().length === 0 ||
      typeof item.price !== "number" ||
      !Number.isFinite(item.price) ||
      item.price < 0 ||
      typeof item.stockSeen !== "number" ||
      !Number.isInteger(item.stockSeen) ||
      item.stockSeen <= 0 ||
      typeof item.quantity !== "number" ||
      !Number.isInteger(item.quantity) ||
      item.quantity <= 0
    ) {
      continue;
    }

    const maxQty = getMaxAllowedQuantity(item.stockSeen);
    if (maxQty <= 0) continue;

    seenIds.add(item.productId);
    valid.push({
      productId: item.productId,
      name: item.name,
      packSize: item.packSize,
      price: item.price,
      imageUrl: isValidProductImageUrl(item.imageUrl)
        ? item.imageUrl
        : undefined,
      quantity: Math.min(item.quantity, maxQty),
      stockSeen: item.stockSeen,
    });
  }

  return valid;
}

export function addProductToCartLines(
  lines: CartLine[],
  product: Product
): { nextLines: CartLine[]; added: boolean } {
  const maxAllowed = getMaxAllowedQuantity(product.stock);
  if (maxAllowed <= 0) {
    return { nextLines: lines, added: false };
  }

  const existingIdx = lines.findIndex((line) => line.productId === product._id);

  if (existingIdx === -1) {
    const newLine: CartLine = {
      productId: product._id,
      name: product.name,
      packSize: product.packSize || "1 kg",
      price: product.finalPrice,
      imageUrl: isValidProductImageUrl(product.image?.url)
        ? product.image.url
        : undefined,
      quantity: 1,
      stockSeen: product.stock,
    };
    return { nextLines: [...lines, newLine], added: true };
  }

  const existing = lines[existingIdx];
  if (existing.quantity >= maxAllowed) {
    return { nextLines: lines, added: false };
  }

  const updated = [...lines];
  updated[existingIdx] = {
    ...existing,
    name: product.name,
    packSize: product.packSize || existing.packSize,
    price: product.finalPrice,
    imageUrl: isValidProductImageUrl(product.image?.url)
      ? product.image.url
      : undefined,
    stockSeen: product.stock,
    quantity: Math.min(existing.quantity + 1, maxAllowed),
  };

  return { nextLines: updated, added: true };
}

export function updateCartLineQuantity(
  lines: CartLine[],
  productId: string,
  quantity: number
): CartLine[] {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return lines.filter((item) => item.productId !== productId);
  }

  const next: CartLine[] = [];
  for (const item of lines) {
    if (item.productId !== productId) {
      next.push(item);
      continue;
    }

    const maxQty = getMaxAllowedQuantity(item.stockSeen);
    if (maxQty <= 0) {
      continue;
    }

    next.push({
      ...item,
      quantity: Math.min(quantity, maxQty),
    });
  }

  return next;
}

export function mergeHydratedCart(
  storedLines: CartLine[],
  currentLines: CartLine[]
): CartLine[] {
  const merged = new Map<string, CartLine>();

  for (const stored of storedLines) {
    const maxQty = getMaxAllowedQuantity(stored.stockSeen);
    if (maxQty <= 0) continue;

    merged.set(stored.productId, {
      ...stored,
      quantity: Math.min(stored.quantity, maxQty),
    });
  }

  for (const current of currentLines) {
    const latestMaxQty = getMaxAllowedQuantity(current.stockSeen);
    if (latestMaxQty <= 0) {
      merged.delete(current.productId);
      continue;
    }

    const existing = merged.get(current.productId);
    if (existing) {
      merged.set(current.productId, {
        ...current,
        quantity: Math.min(existing.quantity + current.quantity, latestMaxQty),
      });
    } else {
      merged.set(current.productId, {
        ...current,
        quantity: Math.min(current.quantity, latestMaxQty),
      });
    }
  }

  return Array.from(merged.values());
}

export function CartProvider({
  children,
  ownerKey = null,
}: {
  children: ReactNode;
  ownerKey?: string | null;
}) {
  const [items, setItems] = useState<CartLine[]>([]);
  const itemsRef = useRef<CartLine[]>([]);
  const activeStorageKeyRef = useRef<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const storageKey = ownerKey
    ? `${CART_STORAGE_KEY}:${ownerKey}`
    : `${CART_STORAGE_KEY}:guest`;
  const guestStorageKey = `${CART_STORAGE_KEY}:guest`;

  const commitItems = useCallback((nextLines: CartLine[]) => {
    itemsRef.current = nextLines;
    setItems(nextLines);
  }, []);

  useEffect(() => {
    // Clear any legacy global cart key so logged-out users never see stale items
    try {
      window.localStorage.removeItem(CART_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }

    activeStorageKeyRef.current = storageKey;

    let storedLines: CartLine[] = [];
    try {
      const stored = window.localStorage.getItem(storageKey);
      if (stored) {
        const parsed: unknown = JSON.parse(stored);
        storedLines = sanitizeStoredCart(parsed);
      }
    } catch {
      storedLines = [];
    }

    // If transitioning from guest to authenticated user, carry over guest cart lines
    if (ownerKey) {
      try {
        const guestRaw = window.localStorage.getItem(guestStorageKey);
        if (guestRaw) {
          const guestLines = sanitizeStoredCart(JSON.parse(guestRaw));
          if (guestLines.length > 0) {
            storedLines = mergeHydratedCart(storedLines, guestLines);
            window.localStorage.removeItem(guestStorageKey);
          }
        }
      } catch {
        // Ignore storage errors
      }
    }

    commitItems(storedLines);
    setHydrated(true);
  }, [storageKey, ownerKey, guestStorageKey, commitItems]);

  useEffect(() => {
    if (!hydrated || !storageKey || activeStorageKeyRef.current !== storageKey) {
      return;
    }
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(items));
    } catch {
      // Ignore storage quota or private-browsing errors
    }
  }, [items, hydrated, storageKey]);

  const getItemQuantity = useCallback(
    (productId: string) => {
      const found = items.find((item) => item.productId === productId);
      return found ? found.quantity : 0;
    },
    [items]
  );

  const addItem = useCallback(
    (product: Product) => {
      const { nextLines, added } = addProductToCartLines(
        itemsRef.current,
        product
      );
      if (added) {
        commitItems(nextLines);
      }
      return added;
    },
    [commitItems]
  );

  const updateQuantity = useCallback(
    (productId: string, quantity: number) => {
      const nextLines = updateCartLineQuantity(
        itemsRef.current,
        productId,
        quantity
      );
      commitItems(nextLines);
    },
    [commitItems]
  );

  const removeItem = useCallback(
    (productId: string) => {
      const nextLines = itemsRef.current.filter(
        (item) => item.productId !== productId
      );
      commitItems(nextLines);
    },
    [commitItems]
  );

  const clearCart = useCallback(() => {
    commitItems([]);
  }, [commitItems]);

  const totalItems = useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items]
  );

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      totalItems,
      getItemQuantity,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
    }),
    [
      items,
      totalItems,
      getItemQuantity,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return ctx;
}
