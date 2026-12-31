"use client";

import type { ReactNode } from "react";
import { useAuth } from "@/context/AuthContext";
import { CartProvider } from "@/context/CartContext";

export function AccountCartProvider({ children }: { children: ReactNode }) {
  const { user, status } = useAuth();

  const ownerKey =
    status === "authenticated" && user
      ? `${user.role}:${(user.email ?? user.phone ?? user.name ?? "user").toLowerCase()}`
      : null;

  return <CartProvider ownerKey={ownerKey}>{children}</CartProvider>;
}

