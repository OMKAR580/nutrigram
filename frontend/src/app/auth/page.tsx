"use client";

import React, { Suspense, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthComponent } from "@/components/ui/sign-up";
import { useAuth } from "@/context/AuthContext";
import { ApiClientError, startCustomerSignup } from "@/lib/api";
import { resolvePostLoginRedirect } from "@/lib/auth";
import type {
  LoginCredentials,
  RegisterStartPayload,
  RegisterStartResult,
  RegisterVerifyPayload,
} from "@/types/auth";

function AuthLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, status, login, completeSignupVerification } = useAuth();
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const rawReturnTo = searchParams.get("returnTo");
  const initialMode =
    searchParams.get("mode") === "signup" ? "signup" : "login";

  useEffect(() => {
    if (status === "authenticated" && user && !redirectTimerRef.current) {
      const target = resolvePostLoginRedirect(user.role, rawReturnTo);
      router.replace(target);
    }
  }, [status, user, rawReturnTo, router]);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  async function handleAuthenticate(credentials: LoginCredentials) {
    try {
      const loggedInUser = await login(credentials);
      const destination = resolvePostLoginRedirect(
        loggedInUser.role,
        rawReturnTo
      );
      redirectTimerRef.current = setTimeout(() => {
        router.replace(destination);
      }, 900);
    } catch (err) {
      if (err instanceof ApiClientError) {
        throw new Error(err.message);
      }
      throw new Error("Unable to sign in right now. Please try again.");
    }
  }

  async function handleStartSignup(
    payload: RegisterStartPayload
  ): Promise<RegisterStartResult> {
    try {
      return await startCustomerSignup(payload);
    } catch (err) {
      if (err instanceof ApiClientError) {
        throw new Error(err.message);
      }
      throw new Error(
        "Unable to start registration right now. Please try again."
      );
    }
  }

  async function handleVerifySignup(payload: RegisterVerifyPayload) {
    try {
      const verifiedUser = await completeSignupVerification(payload);
      const destination = resolvePostLoginRedirect(
        verifiedUser.role,
        rawReturnTo
      );
      redirectTimerRef.current = setTimeout(() => {
        router.replace(destination);
      }, 900);
    } catch (err) {
      if (err instanceof ApiClientError) {
        throw new Error(err.message);
      }
      throw new Error(
        "Invalid or expired code. Check your authenticator app."
      );
    }
  }

  if (status === "loading" || (status === "authenticated" && user)) {
    return (
      <main className="ng-auth-page">
        <section className="ng-auth-card" aria-busy="true">
          <p className="ng-auth-status">Checking your session...</p>
        </section>
      </main>
    );
  }

  return (
    <AuthComponent
      brandName="Nutrigram"
      initialMode={initialMode}
      onAuthenticate={handleAuthenticate}
      onStartSignup={handleStartSignup}
      onVerifySignup={handleVerifySignup}
    />
  );
}

export default function AuthPage() {
  return (
    <Suspense
      fallback={
        <main className="ng-auth-page">
          <section className="ng-auth-card" aria-busy="true">
            <p className="ng-auth-status">Loading login...</p>
          </section>
        </main>
      }
    >
      <AuthLoginContent />
    </Suspense>
  );
}
