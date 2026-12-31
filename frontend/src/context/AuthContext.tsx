"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  fetchCurrentSession,
  loginWithTotp,
  logoutSession,
  updateUserAvatar,
  verifyCustomerSignup,
} from "@/lib/api";
import type {
  AuthStatus,
  AuthUser,
  LoginCredentials,
  RegisterVerifyPayload,
} from "@/types/auth";

interface AuthContextValue {
  user: AuthUser | null;
  status: AuthStatus;
  isAuthenticated: boolean;
  isAdmin: boolean;
  login: (credentials: LoginCredentials) => Promise<AuthUser>;
  completeSignupVerification: (payload: RegisterVerifyPayload) => Promise<AuthUser>;
  updateAvatar: (avatarUrl: string | null) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const bootstrapAbortRef = useRef<AbortController | null>(null);

  const refreshSession = useCallback(async (): Promise<AuthUser | null> => {
    bootstrapAbortRef.current?.abort();
    const controller = new AbortController();
    bootstrapAbortRef.current = controller;

    try {
      const sessionUser = await fetchCurrentSession(controller.signal);
      if (controller.signal.aborted) {
        return null;
      }
      setUser(sessionUser);
      setStatus(sessionUser ? "authenticated" : "unauthenticated");
      return sessionUser;
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return null;
      }
      if (!controller.signal.aborted) {
        setUser(null);
        setStatus("unauthenticated");
      }
      return null;
    }
  }, []);

  useEffect(() => {
    void refreshSession();
    return () => {
      bootstrapAbortRef.current?.abort();
    };
  }, [refreshSession]);

  const login = useCallback(
    async (credentials: LoginCredentials): Promise<AuthUser> => {
      const loggedInUser = await loginWithTotp(credentials);
      let resolvedUser = loggedInUser;
      try {
        const fullSession = await fetchCurrentSession();
        if (fullSession) {
          resolvedUser = fullSession;
        }
      } catch {
        // Keep login response if /me refresh fails transiently
      }
      setUser(resolvedUser);
      setStatus("authenticated");
      return resolvedUser;
    },
    []
  );

  const completeSignupVerification = useCallback(
    async (payload: RegisterVerifyPayload): Promise<AuthUser> => {
      const verifiedUser = await verifyCustomerSignup(payload);
      let resolvedUser = verifiedUser;
      try {
        const fullSession = await fetchCurrentSession();
        if (fullSession) {
          resolvedUser = fullSession;
        }
      } catch {
        // Keep verification response if /me refresh fails transiently
      }
      setUser(resolvedUser);
      setStatus("authenticated");
      return resolvedUser;
    },
    []
  );

  const updateAvatar = useCallback(
    async (avatarUrl: string | null): Promise<AuthUser> => {
      const updatedUser = await updateUserAvatar(avatarUrl);
      setUser(updatedUser);
      setStatus("authenticated");
      return updatedUser;
    },
    []
  );

  const logout = useCallback(async (): Promise<void> => {
    await logoutSession();
    // Preserve cart in CartContext; clear only authentication state
    setUser(null);
    setStatus("unauthenticated");
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      isAuthenticated: status === "authenticated" && user !== null,
      isAdmin: status === "authenticated" && user?.role === "admin",
      login,
      completeSignupVerification,
      updateAvatar,
      logout,
      refreshSession,
    }),
    [user, status, login, completeSignupVerification, updateAvatar, logout, refreshSession]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}

