export type UserRole = "customer" | "admin";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

export interface AuthUser {
  name: string | null;
  email: string | null;
  phone: string | null;
  role: UserRole;
  avatarUrl?: string | null;
}

export interface LoginCredentials {
  identifier: string;
  code: string;
}

export interface RegisterStartPayload {
  name: string;
  identifier: string;
}

export interface RegisterStartResult {
  qrCodeDataUrl: string;
  manualKey: string;
}

export interface RegisterVerifyPayload {
  identifier: string;
  code: string;
}
