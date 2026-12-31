"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Camera,
  Compass,
  Home,
  LayoutGrid,
  LogOut,
  Menu,
  PanelBottom,
  ShoppingCart,
  Sparkles,
  Sprout,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { fetchStoreSettings } from "@/lib/api";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { LiquidMetalButton } from "@/components/ui/liquid-metal-button";
import {
  TubelightNav,
  type TubelightNavItem,
} from "@/components/ui/tubelight-navbar";

const NAV_ITEMS: readonly TubelightNavItem[] = [
  { name: "Home", url: "#top", icon: Home, tone: "forest" },
  { name: "Shop", url: "#collection-preview", icon: Compass, tone: "gold" },
  { name: "Categories", url: "#shop-by-category", icon: LayoutGrid, tone: "forest" },
  { name: "Our Story", url: "#our-story", icon: Sprout, tone: "forest" },
  { name: "Why Us", url: "#why-choose-nutrigram", icon: Sparkles, tone: "gold" },
  { name: "Footer", url: "#footer", icon: PanelBottom, tone: "forest" },
] as const;

interface TeddyAvatarSpec {
  id: string;
  label: string;
  bg: string;
  fur: string;
  earInner: string;
  muzzle: string;
  accent?: string;
}

const AVATAR_PRESETS: readonly TeddyAvatarSpec[] = [
  {
    id: "avatar:teddy-1",
    label: "Forest Teddy",
    bg: "#EAF2EC",
    fur: "#26432F",
    earInner: "#4F7C5A",
    muzzle: "#F2F4EC",
    accent: "#F2C14E",
  },
  {
    id: "avatar:teddy-2",
    label: "Honey Teddy",
    bg: "#FDF5DF",
    fur: "#D99B38",
    earInner: "#F5D799",
    muzzle: "#FFF9EC",
    accent: "#26432F",
  },
  {
    id: "avatar:teddy-3",
    label: "Cloud Teddy",
    bg: "#EFF2EE",
    fur: "#F7F5EF",
    earInner: "#E7C5B5",
    muzzle: "#FFFFFF",
    accent: "#26432F",
  },
  {
    id: "avatar:teddy-4",
    label: "Cocoa Teddy",
    bg: "#F5ECE4",
    fur: "#7B4F35",
    earInner: "#C89D7C",
    muzzle: "#F6E7D8",
    accent: "#F2C14E",
  },
] as const;

function TeddyAvatarSvg({
  preset,
  size = 28,
}: {
  preset: TeddyAvatarSpec;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle cx="20" cy="20" r="20" fill={preset.bg} />
      <circle cx="11" cy="12" r="5.2" fill={preset.fur} />
      <circle cx="29" cy="12" r="5.2" fill={preset.fur} />
      <circle cx="11" cy="12" r="2.7" fill={preset.earInner} />
      <circle cx="29" cy="12" r="2.7" fill={preset.earInner} />
      {preset.accent && (
        <path
          d="M20 7.5C20 5.3 22 4 23.6 5.2C24.5 5.9 23.8 7.5 22.1 7.9"
          stroke={preset.accent}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      )}
      <circle cx="20" cy="22" r="11.5" fill={preset.fur} />
      <ellipse cx="20" cy="25.2" rx="5.2" ry="4" fill={preset.muzzle} />
      <circle cx="15.5" cy="20.2" r="1.5" fill="#1C2A20" />
      <circle cx="24.5" cy="20.2" r="1.5" fill="#1C2A20" />
      <circle cx="15.9" cy="19.7" r="0.5" fill="#FFFFFF" />
      <circle cx="24.9" cy="19.7" r="0.5" fill="#FFFFFF" />
      <ellipse cx="13.2" cy="23.2" rx="1.7" ry="1" fill="#F29E9D" opacity="0.8" />
      <ellipse cx="26.8" cy="23.2" rx="1.7" ry="1" fill="#F29E9D" opacity="0.8" />
      <ellipse cx="20" cy="23.7" rx="1.5" ry="1.1" fill="#1C2A20" />
      <path
        d="M18.3 26C19.2 27 20.8 27 21.7 26"
        stroke="#1C2A20"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

async function resizeAvatarImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please select a PNG, JPEG, or WebP image.");
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Please choose an image smaller than 5 MB.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Unable to read selected image."));
      image.src = objectUrl;
    });

    const size = 192;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas is not supported in this browser.");
    }

    const minSide = Math.min(img.width, img.height);
    const sx = (img.width - minSide) / 2;
    const sy = (img.height - minSide) / 2;
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

    const dataUrl = canvas.toDataURL("image/webp", 0.82);
    if (dataUrl.startsWith("data:image/webp") && dataUrl.length <= 145000) {
      return dataUrl;
    }
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function Navbar() {
  const router = useRouter();
  const { user, isAuthenticated, isAdmin, logout, updateAvatar } = useAuth();
  const { totalItems } = useCart();
  const [menuOpen, setMenuOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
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
  const avatarWrapRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!avatarMenuOpen) return;
    function handleOutsideClick(event: MouseEvent) {
      if (
        avatarWrapRef.current &&
        !avatarWrapRef.current.contains(event.target as Node)
      ) {
        setAvatarMenuOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setAvatarMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [avatarMenuOpen]);

  function showComingSoonNotice(featureLabel: string) {
    setNotice(
      `${featureLabel} will be available once the storefront sections are connected.`
    );
    setMenuOpen(false);
  }

  async function handleSelectAvatar(nextAvatarUrl: string | null) {
    if (avatarSaving) return;
    setAvatarError(null);
    setAvatarSaving(true);
    try {
      await updateAvatar(nextAvatarUrl);
    } catch (err) {
      setAvatarError(
        err instanceof Error ? err.message : "Unable to update avatar."
      );
    } finally {
      setAvatarSaving(false);
    }
  }

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setAvatarError(null);
    setAvatarSaving(true);
    try {
      const dataUrl = await resizeAvatarImage(file);
      await updateAvatar(dataUrl);
    } catch (err) {
      setAvatarError(
        err instanceof Error ? err.message : "Unable to upload photo."
      );
    } finally {
      setAvatarSaving(false);
    }
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    setMenuOpen(false);
    setAvatarMenuOpen(false);
    try {
      await logout();
      router.push("/");
    } catch {
      setNotice("Unable to log out right now. Please try again.");
    } finally {
      setLoggingOut(false);
    }
  }

  function renderAvatarVisual() {
    const current = user?.avatarUrl ?? null;
    if (current && current.startsWith("data:image/")) {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={current}
          alt={user?.name || "Customer avatar"}
          className="ng-avatar-img"
        />
      );
    }
    const matchedPreset = AVATAR_PRESETS.find((preset) => preset.id === current);
    if (matchedPreset) {
      return <TeddyAvatarSvg preset={matchedPreset} size={36} />;
    }
    const initial = (user?.name || user?.email || user?.phone || "N")
      .trim()
      .charAt(0)
      .toUpperCase();
    return <span className="ng-avatar-initial">{initial}</span>;
  }

  return (
    <header className="ng-nav-header">
      <div className="ng-nav-bar-bg">
        <nav className="ng-nav-inner" aria-label="Primary navigation">
          {/* Left: Brand (scrolls to top / Hero) */}
          <a href="#top" className="ng-brand" aria-label="Nutrigram home">
            <span className="ng-brand-mark" aria-hidden="true" style={storeLogoUrl ? { overflow: "hidden", padding: 0 } : undefined}>
              {storeLogoUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={storeLogoUrl}
                  alt="Nutrigram"
                  style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%", display: "block" }}
                />
              ) : (
                <svg
                  width="26"
                  height="26"
                  viewBox="0 0 32 32"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <circle
                    cx="16"
                    cy="16"
                    r="14"
                    stroke="#F2C14E"
                    strokeOpacity="0.4"
                    strokeWidth="1.2"
                    strokeDasharray="2 2"
                  />
                  <path
                    d="M16 25.5V7.5"
                    stroke="#F2C14E"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                  />
                  <path
                    d="M16 9.5C14.6 8.1 14.6 6.2 16 4.8C17.4 6.2 17.4 8.1 16 9.5Z"
                    fill="#F2C14E"
                  />
                  <path
                    d="M15.4 13.8C12.5 13.4 10.4 11.4 10.2 8.7C13.1 9.1 15.2 11.1 15.4 13.8Z"
                    fill="#F2C14E"
                  />
                  <path
                    d="M16.6 13.8C19.5 13.4 21.6 11.4 21.8 8.7C18.9 9.1 16.8 11.1 16.6 13.8Z"
                    fill="#F2F4EC"
                  />
                  <path
                    d="M15.4 18.8C12.3 18.4 10 16.3 9.8 13.5C12.9 13.9 15.2 16 15.4 18.8Z"
                    fill="#F2F4EC"
                  />
                  <path
                    d="M16.6 18.8C19.7 18.4 22 16.3 22.2 13.5C19.1 13.9 16.8 16 16.6 18.8Z"
                    fill="#F2C14E"
                  />
                  <path
                    d="M15.4 23.2C12.9 22.9 11.1 21.2 10.9 18.9C13.4 19.2 15.2 20.9 15.4 23.2Z"
                    fill="#F2C14E"
                  />
                  <path
                    d="M16.6 23.2C19.1 22.9 20.9 21.2 21.1 18.9C18.6 19.2 16.8 20.9 16.6 23.2Z"
                    fill="#F2F4EC"
                  />
                </svg>
              )}
            </span>
            <span className="ng-brand-text">
              <span className="ng-brand-wordmark">
                Nutri<span className="ng-brand-accent">gram</span>
              </span>
              <span className="ng-brand-sub">Natural Pantry</span>
            </span>
          </a>

          {/* Center: Inverted-Notch Architectural Tab with Scroll-Synced Tubelight */}
          <div className="ng-nav-notch-wrap">
            <svg
              className="ng-notch-scoop ng-notch-scoop--left"
              width="18"
              height="18"
              viewBox="0 0 18 18"
              fill="none"
              aria-hidden="true"
            >
              <path d="M0 0H18V18C18 8.05887 9.94113 0 0 0Z" fill="#FFFFFF" />
            </svg>

            <div className="ng-nav-notch-links">
              <TubelightNav items={NAV_ITEMS} />
            </div>

            <svg
              className="ng-notch-scoop ng-notch-scoop--right"
              width="18"
              height="18"
              viewBox="0 0 18 18"
              fill="none"
              aria-hidden="true"
            >
              <path d="M18 0H0V18C0 8.05887 8.05887 0 18 0Z" fill="#FFFFFF" />
            </svg>
          </div>

          {/* Right: Actions */}
          <div className="ng-nav-actions">
            {isAuthenticated && (
              <Link href="/orders" className="ng-nav-link">
                My orders
              </Link>
            )}
            {isAdmin && (
              <Link href="/admin" className="ng-nav-link">
                Admin
              </Link>
            )}
            <div className="ng-cart-btn-wrap">
              <LiquidMetalButton
                viewMode="icon"
                label={`Shopping cart (${totalItems} ${totalItems === 1 ? "item" : "items"})`}
                height={42}
                icon={<ShoppingCart size={17} strokeWidth={2} aria-hidden="true" />}
                onClick={() => {
                  setMenuOpen(false);
                  setCartOpen(true);
                }}
              />
              {totalItems > 0 && (
                <span className="ng-cart-badge" aria-hidden="true">
                  {totalItems > 99 ? "99+" : totalItems}
                </span>
              )}
            </div>

            {isAuthenticated ? (
              <div className="ng-avatar-menu-wrap" ref={avatarWrapRef}>
                <button
                  type="button"
                  className="ng-avatar-trigger"
                  aria-label="Open account menu"
                  aria-expanded={avatarMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => {
                    setAvatarError(null);
                    setAvatarMenuOpen((prev) => !prev);
                  }}
                >
                  {renderAvatarVisual()}
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="ng-avatar-file-input"
                  aria-label="Upload profile photo"
                  onChange={handleFileChange}
                />

                {avatarMenuOpen && (
                  <div
                    className="ng-avatar-popover"
                    role="menu"
                    aria-label="Account options"
                  >
                    <div className="ng-avatar-popover-head">
                      <div className="ng-avatar-popover-preview">
                        {renderAvatarVisual()}
                      </div>
                      <div className="ng-avatar-popover-meta">
                        <p className="ng-avatar-popover-name">
                          {user?.name || "Nutrigram Member"}
                        </p>
                        <p className="ng-avatar-popover-sub">
                          {user?.email || user?.phone || user?.role}
                        </p>
                      </div>
                    </div>

                    <div className="ng-avatar-section">
                      <span className="ng-avatar-section-label">
                        Choose avatar
                      </span>
                      <div className="ng-avatar-presets">
                        {AVATAR_PRESETS.map((preset) => {
                          const isSelected = user?.avatarUrl === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              disabled={avatarSaving}
                              aria-label={`Use ${preset.label} avatar`}
                              onClick={() => handleSelectAvatar(preset.id)}
                              className={`ng-avatar-preset-btn ${
                                isSelected ? "ng-avatar-preset-btn--active" : ""
                              }`}
                            >
                              <TeddyAvatarSvg preset={preset} size={28} />
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="ng-avatar-actions">
                      <button
                        type="button"
                        disabled={avatarSaving}
                        onClick={() => fileInputRef.current?.click()}
                        className="ng-avatar-action-btn"
                      >
                        <Camera size={15} aria-hidden="true" />
                        <span>
                          {avatarSaving ? "Saving..." : "Upload new photo"}
                        </span>
                      </button>

                      {user?.avatarUrl && (
                        <button
                          type="button"
                          disabled={avatarSaving}
                          onClick={() => handleSelectAvatar(null)}
                          className="ng-avatar-action-btn"
                        >
                          <Trash2 size={15} aria-hidden="true" />
                          <span>Reset avatar</span>
                        </button>
                      )}

                      {avatarError && (
                        <p role="alert" className="ng-avatar-error">
                          {avatarError}
                        </p>
                      )}

                      <button
                        type="button"
                        disabled={loggingOut}
                        onClick={handleLogout}
                        className="ng-avatar-action-btn ng-avatar-action-btn--logout"
                      >
                        <LogOut size={15} aria-hidden="true" />
                        <span>{loggingOut ? "Logging out..." : "Log out"}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <LiquidMetalButton
                label="Log in / Sign up"
                href="/auth"
                width={168}
                height={42}
                showArrow
              />
            )}
          </div>

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            className="ng-menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation-drawer"
            aria-label={
              menuOpen ? "Close navigation menu" : "Open navigation menu"
            }
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            {menuOpen ? (
              <X size={20} strokeWidth={2} aria-hidden="true" />
            ) : (
              <Menu size={20} strokeWidth={2} aria-hidden="true" />
            )}
          </button>
        </nav>
      </div>

      <AnimatePresence>
        {menuOpen && (
          <motion.div
            id="mobile-navigation-drawer"
            className="ng-mobile-drawer"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
          >
            <ul className="ng-mobile-links">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.url}>
                    <a
                      href={item.url}
                      className="ng-nav-link"
                      onClick={() => setMenuOpen(false)}
                    >
                      <Icon
                        size={15}
                        strokeWidth={2}
                        className={`ng-nav-link-icon ${
                          item.tone === "gold"
                            ? "ng-nav-link-icon--gold"
                            : "ng-nav-link-icon--forest"
                        }`}
                        aria-hidden="true"
                      />
                      <span>{item.name}</span>
                    </a>
                  </li>
                );
              })}
            </ul>
            <div className="ng-mobile-actions">
              <button
                type="button"
                className="ng-nav-icon-btn ng-cart-btn-wrap"
                aria-label={`Shopping cart (${totalItems} ${totalItems === 1 ? "item" : "items"})`}
                onClick={() => {
                  setMenuOpen(false);
                  setCartOpen(true);
                }}
              >
                <ShoppingCart size={18} strokeWidth={2} aria-hidden="true" />
                {totalItems > 0 && (
                  <span className="ng-cart-badge" aria-hidden="true">
                    {totalItems > 99 ? "99+" : totalItems}
                  </span>
                )}
              </button>
              {isAuthenticated && (
                <Link
                  href="/orders"
                  className="ng-nav-link"
                  onClick={() => setMenuOpen(false)}
                >
                  My orders
                </Link>
              )}
              {isAdmin && (
                <Link
                  href="/admin"
                  className="ng-nav-link"
                  onClick={() => setMenuOpen(false)}
                >
                  Admin
                </Link>
              )}
              {isAuthenticated ? (
                <button
                  type="button"
                  className="ng-nav-btn ng-nav-btn--accent"
                  disabled={loggingOut}
                  onClick={handleLogout}
                >
                  <span>{loggingOut ? "Logging out..." : "Log out"}</span>
                </button>
              ) : (
                <Link
                  href="/auth"
                  className="ng-nav-btn ng-nav-btn--accent"
                  onClick={() => setMenuOpen(false)}
                >
                  <span>Log in / Sign up</span>
                  <ArrowRight size={15} strokeWidth={2.2} aria-hidden="true" />
                </Link>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {notice && (
        <div className="ng-toast" role="status" aria-live="polite">
          <span>{notice}</span>
          <button
            type="button"
            className="ng-toast-close"
            aria-label="Dismiss notice"
            onClick={() => setNotice(null)}
          >
            <X size={14} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
      )}

      <CartDrawer open={cartOpen} onClose={() => setCartOpen(false)} />
    </header>
  );
}
