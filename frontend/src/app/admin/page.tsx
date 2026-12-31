"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { verifyAdminAccess } from "@/lib/api";
import { GlassyDashboard } from "@/components/ui/glassy-dashboard";

export default function AdminPortalPage() {
  const router = useRouter();
  const { user, status, logout, updateAvatar } = useAuth();
  const [backendAuthorized, setBackendAuthorized] = useState<boolean | null>(
    null
  );
  const [loggingOut, setLoggingOut] = useState(false);
  const loggingOutRef = useRef(false);

  useEffect(() => {
    if (status === "loading" || loggingOut || loggingOutRef.current) {
      return;
    }

    if (status === "unauthenticated" || !user) {
      router.replace("/auth?returnTo=/admin");
      return;
    }

    if (user.role !== "admin") {
      setBackendAuthorized(false);
      return;
    }

    const controller = new AbortController();
    verifyAdminAccess(controller.signal)
      .then((allowed) => {
        if (!controller.signal.aborted) {
          setBackendAuthorized(allowed);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setBackendAuthorized(false);
        }
      });

    return () => controller.abort();
  }, [status, user, loggingOut, router]);

  async function handleLogout() {
    if (loggingOutRef.current) return;
    loggingOutRef.current = true;
    setLoggingOut(true);
    try {
      await logout();
      router.replace("/");
    } catch {
      loggingOutRef.current = false;
      setLoggingOut(false);
    }
  }

  if (
    loggingOut ||
    status === "loading" ||
    (status === "authenticated" && user?.role === "admin" && backendAuthorized === null)
  ) {
    return (
      <main className="ng-auth-page">
        <section className="ng-auth-card" aria-busy="true">
          <p className="ng-auth-status">
            {loggingOut ? "Signing out..." : "Verifying admin access..."}
          </p>
        </section>
      </main>
    );
  }

  if (!user || user.role !== "admin" || backendAuthorized === false) {
    return (
      <main className="ng-auth-page">
        <section className="ng-auth-card" aria-labelledby="ng-admin-denied">
          <h1 id="ng-admin-denied" className="ng-auth-heading">
            Admins only
          </h1>
          <p className="ng-auth-sub">
            Administrator access is required to view this page.
          </p>
          <div className="ng-auth-actions">
            <Link href="/" className="ng-auth-submit">
              Return to Shop
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <GlassyDashboard
      workspaceName="NUTRIGRAM"
      panelFrost={12}
      adminName={user.name}
      user={user}
      onUpdateAvatar={async (nextAvatar) => {
        await updateAvatar(nextAvatar);
      }}
      backHref="/"
      onLogout={handleLogout}
      loggingOut={loggingOut}
    />
  );
}
