"use client";

import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Check,
  Copy,
  Edit3,
  Leaf,
  ShieldCheck,
  Sprout,
  Sun,
  Upload,
  User,
  Wheat,
  X,
} from "lucide-react";
import type { AuthUser } from "@/types/auth";

export interface AdminAvatarPreset {
  id: string;
  label: string;
  bg: string;
  kind: "teddy" | "icon";
  fur?: string;
  earInner?: string;
  muzzle?: string;
  accent?: string;
  iconName?: "sprout" | "wheat" | "leaf" | "sun";
  iconColor?: string;
}

export const ADMIN_AVATAR_PRESETS: readonly AdminAvatarPreset[] = [
  {
    id: "avatar:teddy-1",
    label: "Forest Teddy",
    bg: "#EAF2EC",
    kind: "teddy",
    fur: "#26432F",
    earInner: "#4F7C5A",
    muzzle: "#F2F4EC",
    accent: "#F2C14E",
  },
  {
    id: "avatar:teddy-2",
    label: "Honey Teddy",
    bg: "#FDF5DF",
    kind: "teddy",
    fur: "#D99B38",
    earInner: "#F5D799",
    muzzle: "#FFF9EC",
    accent: "#26432F",
  },
  {
    id: "avatar:teddy-3",
    label: "Cloud Teddy",
    bg: "#EFF2EE",
    kind: "teddy",
    fur: "#F7F5EF",
    earInner: "#E7C5B5",
    muzzle: "#FFFFFF",
    accent: "#26432F",
  },
  {
    id: "avatar:teddy-4",
    label: "Cocoa Teddy",
    bg: "#F5ECE4",
    kind: "teddy",
    fur: "#7B4F35",
    earInner: "#C89D7C",
    muzzle: "#F6E7D8",
    accent: "#F2C14E",
  },
  {
    id: "avatar:sprout",
    label: "Fresh Sprout",
    bg: "#E3F2E8",
    kind: "icon",
    iconName: "sprout",
    iconColor: "#1F5E3B",
  },
  {
    id: "avatar:wheat",
    label: "Golden Wheat",
    bg: "#FAF0D7",
    kind: "icon",
    iconName: "wheat",
    iconColor: "#9A6715",
  },
  {
    id: "avatar:leaf",
    label: "Organic Leaf",
    bg: "#E6EFEA",
    kind: "icon",
    iconName: "leaf",
    iconColor: "#26432F",
  },
  {
    id: "avatar:sun",
    label: "Harvest Sun",
    bg: "#FFF1D6",
    kind: "icon",
    iconName: "sun",
    iconColor: "#C87A19",
  },
] as const;

export function renderAdminAvatarVisual(
  avatarUrl: string | null | undefined,
  displayName: string,
  size = 40
) {
  if (avatarUrl && avatarUrl.startsWith("data:image/")) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={avatarUrl}
        alt={displayName}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          borderRadius: "inherit",
          display: "block",
        }}
      />
    );
  }

  const preset = ADMIN_AVATAR_PRESETS.find((item) => item.id === avatarUrl);
  if (preset) {
    if (preset.kind === "teddy") {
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

    const iconSize = Math.round(size * 0.52);
    return (
      <span
        style={{
          width: "100%",
          height: "100%",
          display: "grid",
          placeItems: "center",
          background: preset.bg,
          color: preset.iconColor,
          borderRadius: "inherit",
        }}
      >
        {preset.iconName === "sprout" && <Sprout size={iconSize} />}
        {preset.iconName === "wheat" && <Wheat size={iconSize} />}
        {preset.iconName === "leaf" && <Leaf size={iconSize} />}
        {preset.iconName === "sun" && <Sun size={iconSize} />}
      </span>
    );
  }

  const initial = (displayName || "A").trim().charAt(0).toUpperCase();
  return (
    <span
      style={{
        width: "100%",
        height: "100%",
        display: "grid",
        placeItems: "center",
        background: "linear-gradient(135deg, #1f5e3b 0%, #3b7d54 55%, #d69d33 100%)",
        color: "#ffffff",
        fontWeight: 800,
        fontSize: Math.max(13, Math.round(size * 0.42)),
        borderRadius: "inherit",
      }}
    >
      {initial}
    </span>
  );
}

async function resizeAvatarFile(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please select a PNG, JPEG, or WebP image.");
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not read image file."));
      el.src = objectUrl;
    });
    const maxDim = 240;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Unable to process image in this browser.");
    }
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.84);
    if (dataUrl.length > 145000) {
      return canvas.toDataURL("image/jpeg", 0.65);
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export interface AdminProfileViewProps {
  user: AuthUser;
  displayName: string;
  handle: string;
  onSaveProfile: (next: { displayName: string; handle: string }) => void;
  onUpdateAvatar: (avatarUrl: string | null) => Promise<void>;
}

export function AdminProfileView({
  user,
  displayName,
  handle,
  onSaveProfile,
  onUpdateAvatar,
}: AdminProfileViewProps) {
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);
  const [avatarTab, setAvatarTab] = useState<"presets" | "upload" | "initial">(
    "presets"
  );
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(displayName);
  const [draftHandle, setDraftHandle] = useState(handle);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (avatarModalOpen && !dialog.open) {
      dialog.showModal();
    } else if (!avatarModalOpen && dialog.open) {
      dialog.close();
    }
  }, [avatarModalOpen]);

  useEffect(() => {
    setDraftName(displayName);
    setDraftHandle(handle);
  }, [displayName, handle]);

  const primaryIdentifier = user.phone || user.email || "admin@nutrigram.in";

  function handleCopyIdentifier() {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    navigator.clipboard.writeText(primaryIdentifier).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  }

  async function handleSelectAvatar(nextUrl: string | null) {
    if (avatarSaving) return;
    setAvatarError(null);
    setAvatarSaving(true);
    try {
      await onUpdateAvatar(nextUrl);
      setAvatarModalOpen(false);
    } catch (err) {
      setAvatarError(
        err instanceof Error ? err.message : "Unable to update avatar."
      );
    } finally {
      setAvatarSaving(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || avatarSaving) return;
    setAvatarError(null);
    setAvatarSaving(true);
    try {
      const dataUrl = await resizeAvatarFile(file);
      await onUpdateAvatar(dataUrl);
      setAvatarModalOpen(false);
    } catch (err) {
      setAvatarError(
        err instanceof Error ? err.message : "Unable to upload photo."
      );
    } finally {
      setAvatarSaving(false);
    }
  }

  function handleSaveDetails(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = draftName.trim() || displayName;
    const rawHandle = draftHandle.trim().replace(/^@+/, "");
    const cleanHandle = rawHandle ? `@${rawHandle}` : handle;
    onSaveProfile({ displayName: cleanName, handle: cleanHandle });
    setEditing(false);
  }

  return (
    <div className="gd-profile-wrap">
      <div className="gd-profile-tophead" data-gd-enter>
        <div>
          <span className="gd-profile-eyebrow">ADMIN MENU // SYSTEM SETTINGS</span>
          <h2 className="gd-profile-title">Admin Profile &amp; Account Workspace</h2>
          <p className="gd-profile-sub">
            Manage your authenticated administrator profile, avatar photo, and workspace identity.
          </p>
        </div>
      </div>

      <section className="gd-panel gd-profile-card" data-gd-enter>
        <div className="gd-profile-identity">
          <div className="gd-profile-avatar-box">
            <div className="gd-profile-avatar-frame">
              {renderAdminAvatarVisual(user.avatarUrl, displayName, 76)}
            </div>
            <button
              type="button"
              className="gd-profile-cam-btn"
              aria-label="Customize Admin Avatar"
              title="Change or upload admin DP"
              onClick={() => {
                setAvatarError(null);
                setAvatarModalOpen(true);
              }}
            >
              <Camera size={14} aria-hidden="true" />
            </button>
          </div>

          <div className="gd-profile-meta">
            <div className="gd-profile-name-row">
              <h3>{displayName}</h3>
              <span className="gd-profile-pill gd-profile-pill--active">
                ACTIVE ADMIN
              </span>
              <span className="gd-profile-pill gd-profile-pill--role">
                ROLE: ADMIN
              </span>
            </div>
            <p className="gd-profile-contact">
              {primaryIdentifier} <span>·</span> {handle}
            </p>
            <p className="gd-profile-note">
              Authenticated via Google Authenticator TOTP · Session secured with HttpOnly cookie
            </p>
          </div>
        </div>

        <div className="gd-profile-idbox">
          <span className="gd-profile-idlabel">ACCOUNT IDENTIFIER</span>
          <div className="gd-profile-idrow">
            <code>{primaryIdentifier}</code>
            <button
              type="button"
              className="gd-icon-button"
              aria-label="Copy account identifier"
              onClick={handleCopyIdentifier}
              title="Copy identifier"
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
            </button>
          </div>
        </div>
      </section>

      <section className="gd-panel gd-profile-details" data-gd-enter>
        <div className="gd-profile-details-head">
          <div className="gd-profile-details-title">
            <User size={16} aria-hidden="true" />
            <h3>Personal Information &amp; Identity</h3>
          </div>
          {!editing ? (
            <button
              type="button"
              className="gd-profile-edit-btn"
              onClick={() => setEditing(true)}
            >
              <Edit3 size={14} aria-hidden="true" />
              <span>Edit Details</span>
            </button>
          ) : null}
        </div>

        <form onSubmit={handleSaveDetails} className="gd-profile-grid">
          <div className="gd-profile-field">
            <label htmlFor="gd-admin-displayname">Full Display Name</label>
            {editing ? (
              <input
                id="gd-admin-displayname"
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                maxLength={60}
                required
              />
            ) : (
              <div className="gd-profile-readonly">
                <span>{displayName}</span>
                <button
                  type="button"
                  className="gd-profile-inline-edit"
                  onClick={() => setEditing(true)}
                >
                  <Edit3 size={12} aria-hidden="true" /> Edit
                </button>
              </div>
            )}
          </div>

          <div className="gd-profile-field">
            <label htmlFor="gd-admin-handle">Username / Handle</label>
            {editing ? (
              <input
                id="gd-admin-handle"
                type="text"
                value={draftHandle}
                onChange={(e) => setDraftHandle(e.target.value)}
                maxLength={32}
                required
              />
            ) : (
              <div className="gd-profile-readonly">
                <span>{handle}</span>
                <button
                  type="button"
                  className="gd-profile-inline-edit"
                  onClick={() => setEditing(true)}
                >
                  <Edit3 size={12} aria-hidden="true" /> Edit
                </button>
              </div>
            )}
          </div>

          <div className="gd-profile-field">
            <label>Primary Identifier</label>
            <div className="gd-profile-readonly">
              <span>{primaryIdentifier}</span>
              <span className="gd-profile-verified">
                <Check size={12} aria-hidden="true" /> Verified
              </span>
            </div>
            <small>Protected attribute. Managed via Admin Setup CLI.</small>
          </div>

          <div className="gd-profile-field">
            <label>Access Level &amp; Security Role</label>
            <div className="gd-profile-readonly">
              <span>ADMIN</span>
              <span className="gd-profile-role-note">
                <ShieldCheck size={13} aria-hidden="true" /> Nutrigram Store Admin
              </span>
            </div>
            <small>Role authorization governs products, orders, and customer controls.</small>
          </div>

          {editing && (
            <div className="gd-profile-form-actions">
              <button type="submit" className="gd-primary-button">
                Save Changes
              </button>
              <button
                type="button"
                className="gd-top-pill"
                onClick={() => {
                  setDraftName(displayName);
                  setDraftHandle(handle);
                  setEditing(false);
                }}
              >
                Cancel
              </button>
            </div>
          )}
        </form>
      </section>

      <dialog
        ref={dialogRef}
        className="gd-dialog gd-avatar-modal"
        aria-labelledby="gd-avatar-modal-title"
        onClose={() => setAvatarModalOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            setAvatarModalOpen(false);
          }
        }}
      >
        <section className="gd-dialog-inner gd-avatar-modal-inner">
          <div className="gd-avatar-modal-head">
            <div className="gd-avatar-modal-titlewrap">
              <span className="gd-avatar-modal-icon">
                <Camera size={16} aria-hidden="true" />
              </span>
              <div>
                <h2 id="gd-avatar-modal-title">Customize Admin Avatar</h2>
                <p>Select a curated preset, upload a photo, or reset to initials.</p>
              </div>
            </div>
            <button
              type="button"
              className="gd-icon-button"
              aria-label="Close"
              onClick={() => setAvatarModalOpen(false)}
            >
              <X size={16} />
            </button>
          </div>

          <div className="gd-avatar-preview-card">
            <div className="gd-avatar-preview-thumb">
              {renderAdminAvatarVisual(user.avatarUrl, displayName, 54)}
            </div>
            <div>
              <strong>Live Preview</strong>
              <p>
                {user.avatarUrl?.startsWith("data:image/")
                  ? "Custom uploaded photo"
                  : ADMIN_AVATAR_PRESETS.find((p) => p.id === user.avatarUrl)
                      ?.label ?? "Default Initial Monogram"}
              </p>
              <span className="gd-avatar-verified-tag">
                ✓ Synced to Nutrigram account
              </span>
            </div>
          </div>

          <div className="gd-avatar-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={avatarTab === "presets"}
              onClick={() => setAvatarTab("presets")}
            >
              Curated Presets
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={avatarTab === "upload"}
              onClick={() => setAvatarTab("upload")}
            >
              Upload Photo
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={avatarTab === "initial"}
              onClick={() => setAvatarTab("initial")}
            >
              Name Initial
            </button>
          </div>

          {avatarError && (
            <p className="gd-avatar-error" role="alert">
              {avatarError}
            </p>
          )}

          {avatarTab === "presets" && (
            <div className="gd-avatar-preset-grid">
              {ADMIN_AVATAR_PRESETS.map((preset) => {
                const selected = user.avatarUrl === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={avatarSaving}
                    className={`gd-avatar-preset-btn${
                      selected ? " is-selected" : ""
                    }`}
                    onClick={() => handleSelectAvatar(preset.id)}
                  >
                    <span className="gd-avatar-preset-circle">
                      {renderAdminAvatarVisual(preset.id, displayName, 44)}
                    </span>
                    <span>{preset.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {avatarTab === "upload" && (
            <div className="gd-avatar-upload-box">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="gd-sr"
                onChange={handleFileUpload}
              />
              <Upload size={26} aria-hidden="true" />
              <p>Choose a PNG, JPEG, or WebP photo from your device.</p>
              <button
                type="button"
                className="gd-primary-button"
                disabled={avatarSaving}
                onClick={() => fileInputRef.current?.click()}
              >
                {avatarSaving ? "Uploading..." : "Select Photo"}
              </button>
            </div>
          )}

          {avatarTab === "initial" && (
            <div className="gd-avatar-upload-box">
              <div className="gd-avatar-preview-thumb">
                {renderAdminAvatarVisual(null, displayName, 54)}
              </div>
              <p>Use your clean initial monogram based on {displayName}.</p>
              <button
                type="button"
                className="gd-primary-button"
                disabled={avatarSaving}
                onClick={() => handleSelectAvatar(null)}
              >
                {avatarSaving ? "Saving..." : "Reset to Initial"}
              </button>
            </div>
          )}
        </section>
      </dialog>
    </div>
  );
}

