"use client";

import React, {
  Children,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { cva, type VariantProps } from "class-variance-authority";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  KeyRound,
  Loader2,
  Mail,
  PartyPopper,
  Sprout,
  User,
} from "lucide-react";
import {
  AnimatePresence,
  motion,
  useInView,
  useReducedMotion,
  type Transition,
  type Variants,
} from "framer-motion";
import confetti, {
  type CreateTypes as ConfettiInstance,
  type GlobalOptions as ConfettiGlobalOptions,
  type Options as ConfettiOptions,
} from "canvas-confetti";
import { cn } from "@/lib/utils";
import { NutrigramMascot } from "@/components/cta/NutrigramMascot";
import {
  validateIdentifier,
  validateName,
  validateTotpCode,
} from "@/lib/auth";
import type {
  LoginCredentials,
  RegisterStartPayload,
  RegisterStartResult,
  RegisterVerifyPayload,
} from "@/types/auth";

// --- CONFETTI ---
type ConfettiApi = { fire: (options?: ConfettiOptions) => void };
export type ConfettiRef = ConfettiApi | null;

const Confetti = forwardRef<
  ConfettiRef,
  React.ComponentPropsWithRef<"canvas"> & {
    options?: ConfettiOptions;
    globalOptions?: ConfettiGlobalOptions;
    manualstart?: boolean;
  }
>((props, ref) => {
  const {
    options,
    globalOptions = { resize: true, useWorker: true },
    manualstart = false,
    ...rest
  } = props;
  const instanceRef = useRef<ConfettiInstance | null>(null);
  const canvasRef = useCallback(
    (node: HTMLCanvasElement | null) => {
      if (node !== null) {
        if (instanceRef.current) return;
        instanceRef.current = confetti.create(node, {
          ...globalOptions,
          resize: true,
        });
      } else if (instanceRef.current) {
        instanceRef.current.reset();
        instanceRef.current = null;
      }
    },
    [globalOptions]
  );

  const fire = useCallback(
    (opts: ConfettiOptions = {}) => instanceRef.current?.({ ...options, ...opts }),
    [options]
  );
  const api = useMemo(() => ({ fire }), [fire]);
  useImperativeHandle(ref, () => api, [api]);

  useEffect(() => {
    if (!manualstart) fire();
  }, [manualstart, fire]);

  return <canvas ref={canvasRef} {...rest} />;
});
Confetti.displayName = "Confetti";

// --- TEXT LOOP ---
type TextLoopProps = {
  children: React.ReactNode[];
  className?: string;
  interval?: number;
  transition?: Transition;
  variants?: Variants;
  onIndexChange?: (index: number) => void;
  stopOnEnd?: boolean;
};

export function TextLoop({
  children,
  className,
  interval = 1.4,
  transition = { duration: 0.28 },
  variants,
  onIndexChange,
  stopOnEnd = false,
}: TextLoopProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const items = Children.toArray(children);

  useEffect(() => {
    if (items.length <= 1) return;
    const timer = setInterval(() => {
      setCurrentIndex((current) => {
        if (stopOnEnd && current === items.length - 1) {
          clearInterval(timer);
          return current;
        }
        const next = (current + 1) % items.length;
        onIndexChange?.(next);
        return next;
      });
    }, interval * 1000);
    return () => clearInterval(timer);
  }, [items.length, interval, onIndexChange, stopOnEnd]);

  const motionVariants: Variants = {
    initial: { y: 16, opacity: 0 },
    animate: { y: 0, opacity: 1 },
    exit: { y: -16, opacity: 0 },
  };

  return (
    <div className={cn("ng-glass-text-loop", className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={currentIndex}
          initial="initial"
          animate="animate"
          exit="exit"
          transition={transition}
          variants={variants || motionVariants}
        >
          {items[currentIndex]}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

// --- BLUR FADE ---
interface BlurFadeProps {
  children: React.ReactNode;
  className?: string;
  variant?: { hidden: { y: number }; visible: { y: number } };
  duration?: number;
  delay?: number;
  yOffset?: number;
  inView?: boolean;
  blur?: string;
}

function BlurFade({
  children,
  className,
  variant,
  duration = 0.36,
  delay = 0,
  yOffset = 6,
  inView = true,
  blur = "5px",
}: BlurFadeProps) {
  const prefersReducedMotion = useReducedMotion();
  const ref = useRef(null);
  const inViewResult = useInView(ref, { once: true });
  const isInView = !inView || inViewResult;

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  const defaultVariants: Variants = {
    hidden: { y: yOffset, opacity: 0, filter: `blur(${blur})` },
    visible: { y: 0, opacity: 1, filter: "blur(0px)" },
  };

  return (
    <motion.div
      ref={ref}
      initial="hidden"
      animate={isInView ? "visible" : "hidden"}
      exit="hidden"
      variants={variant || defaultVariants}
      transition={{ delay: 0.03 + delay, duration, ease: "easeOut" }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

// --- GLASS BUTTON ---
const glassButtonVariants = cva("glass-button", {
  variants: {
    size: {
      default: "glass-button--default",
      sm: "glass-button--sm",
      lg: "glass-button--lg",
      icon: "glass-button--icon",
    },
  },
  defaultVariants: { size: "default" },
});

const glassButtonTextVariants = cva("glass-button-text", {
  variants: {
    size: {
      default: "glass-button-text--default",
      sm: "glass-button-text--sm",
      lg: "glass-button-text--lg",
      icon: "glass-button-text--icon",
    },
  },
  defaultVariants: { size: "default" },
});

export interface GlassButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof glassButtonVariants> {
  contentClassName?: string;
}

const GlassButton = React.forwardRef<HTMLButtonElement, GlassButtonProps>(
  ({ className, children, size, contentClassName, onClick, ...props }, ref) => {
    const handleWrapperClick = (e: React.MouseEvent<HTMLDivElement>) => {
      const button = e.currentTarget.querySelector("button");
      if (button && e.target !== button && !button.contains(e.target as Node)) {
        button.click();
      }
    };

    return (
      <div
        className={cn("glass-button-wrap", className)}
        onClick={handleWrapperClick}
      >
        <button
          className={cn(glassButtonVariants({ size }))}
          ref={ref}
          onClick={onClick}
          {...props}
        >
          <span className={cn(glassButtonTextVariants({ size }), contentClassName)}>
            {children}
          </span>
        </button>
      </div>
    );
  }
);
GlassButton.displayName = "GlassButton";

const modalSteps = [
  {
    message: "Verifying code...",
    icon: <Loader2 className="ng-glass-modal-spinner" aria-hidden="true" />,
  },
  {
    message: "Securing session...",
    icon: <Loader2 className="ng-glass-modal-spinner" aria-hidden="true" />,
  },
  {
    message: "Welcome to Nutrigram!",
    icon: <PartyPopper className="ng-glass-modal-success-icon" aria-hidden="true" />,
  },
];

const DefaultLogo = () => (
  <span className="ng-glass-logo-badge" aria-hidden="true">
    <Sprout size={17} strokeWidth={2.2} />
  </span>
);

interface PendingSignupState {
  name: string;
  identifier: string;
  qrCodeDataUrl: string;
  manualKey: string;
}

export interface AuthComponentProps {
  logo?: React.ReactNode;
  brandName?: string;
  initialMode?: "login" | "signup";
  onAuthenticate: (credentials: LoginCredentials) => Promise<void>;
  onStartSignup: (payload: RegisterStartPayload) => Promise<RegisterStartResult>;
  onVerifySignup: (payload: RegisterVerifyPayload) => Promise<void>;
}

export const AuthComponent = ({
  logo = <DefaultLogo />,
  brandName = "Nutrigram",
  initialMode = "login",
  onAuthenticate,
  onStartSignup,
  onVerifySignup,
}: AuthComponentProps) => {
  const prefersReducedMotion = useReducedMotion();
  const [mode, setMode] = useState<"login" | "signup">(initialMode);

  // Login state
  const [identifier, setIdentifier] = useState("");
  const [code, setCode] = useState("");
  const [loginStep, setLoginStep] = useState<"identifier" | "code">("identifier");

  // Signup state (kept strictly in component memory, never persisted to storage)
  const [signupName, setSignupName] = useState("");
  const [signupIdentifier, setSignupIdentifier] = useState("");
  const [signupCode, setSignupCode] = useState("");
  const [signupStep, setSignupStep] = useState<"details" | "verify">("details");
  const [pendingSignup, setPendingSignup] = useState<PendingSignupState | null>(
    null
  );
  const [copiedKey, setCopiedKey] = useState(false);

  const [inlineError, setInlineError] = useState<string | null>(null);
  const [focusedField, setFocusedField] = useState<
    "none" | "identifier" | "code" | "name"
  >("none");
  const [modalStatus, setModalStatus] = useState<
    "closed" | "loading" | "success"
  >("closed");

  const stageRef = useRef<HTMLElement | null>(null);
  const confettiRef = useRef<ConfettiRef>(null);
  const codeInputRef = useRef<HTMLInputElement>(null);
  const identifierInputRef = useRef<HTMLInputElement>(null);
  const signupNameInputRef = useRef<HTMLInputElement>(null);
  const signupCodeInputRef = useRef<HTMLInputElement>(null);
  const submittingRef = useRef(false);

  const identifierCheck = useMemo(
    () => validateIdentifier(identifier),
    [identifier]
  );
  const codeCheck = useMemo(() => validateTotpCode(code), [code]);
  const signupNameCheck = useMemo(() => validateName(signupName), [signupName]);
  const signupIdentifierCheck = useMemo(
    () => validateIdentifier(signupIdentifier),
    [signupIdentifier]
  );
  const signupCodeCheck = useMemo(
    () => validateTotpCode(signupCode),
    [signupCode]
  );

  const clearTemporarySignupSecrets = useCallback(() => {
    setPendingSignup(null);
    setSignupCode("");
    setSignupStep("details");
    setCopiedKey(false);
  }, []);

  useEffect(() => {
    return () => {
      setPendingSignup(null);
      setSignupCode("");
    };
  }, []);

  const fireSideCanons = useCallback(() => {
    if (prefersReducedMotion) return;
    const fire = confettiRef.current?.fire;
    if (!fire) return;
    const defaults: ConfettiOptions = {
      startVelocity: 30,
      spread: 360,
      ticks: 60,
      zIndex: 100,
      colors: ["#26432f", "#f2c14e", "#4f7c5a", "#f2f4ec"],
    };
    fire({ ...defaults, particleCount: 45, origin: { x: 0.1, y: 0.9 }, angle: 60 });
    fire({ ...defaults, particleCount: 45, origin: { x: 0.9, y: 0.9 }, angle: 120 });
  }, [prefersReducedMotion]);

  useEffect(() => {
    if (mode === "login") {
      if (loginStep === "code") {
        const timer = setTimeout(() => codeInputRef.current?.focus(), 280);
        return () => clearTimeout(timer);
      }
      const timer = setTimeout(() => identifierInputRef.current?.focus(), 100);
      return () => clearTimeout(timer);
    }

    if (signupStep === "verify") {
      const timer = setTimeout(() => signupCodeInputRef.current?.focus(), 280);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => signupNameInputRef.current?.focus(), 100);
    return () => clearTimeout(timer);
  }, [mode, loginStep, signupStep]);

  const switchMode = (nextMode: "login" | "signup") => {
    if (nextMode === mode || submittingRef.current) return;
    setInlineError(null);
    setModalStatus("closed");
    if (mode === "signup") {
      clearTemporarySignupSecrets();
    } else {
      setCode("");
      setLoginStep("identifier");
    }
    setMode(nextMode);
  };

  const handleLoginProgressStep = () => {
    setInlineError(null);
    if (!identifierCheck.valid || !identifierCheck.normalized) {
      setInlineError(
        identifierCheck.error ?? "Enter a valid email address or mobile number."
      );
      return;
    }
    setLoginStep("code");
  };

  const handleLoginGoBack = () => {
    setInlineError(null);
    setLoginStep("identifier");
    setCode("");
  };

  const handleSignupCancelStep2 = () => {
    setInlineError(null);
    clearTemporarySignupSecrets();
  };

  const handleCopyManualKey = async () => {
    if (!pendingSignup?.manualKey || !navigator?.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(pendingSignup.manualKey);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 1800);
    } catch {
      setCopiedKey(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submittingRef.current || modalStatus !== "closed") return;

    setInlineError(null);

    if (loginStep === "identifier") {
      handleLoginProgressStep();
      return;
    }

    if (!identifierCheck.valid || !identifierCheck.normalized) {
      setLoginStep("identifier");
      setInlineError(
        identifierCheck.error ?? "Enter a valid email address or mobile number."
      );
      return;
    }

    if (!codeCheck.valid || !codeCheck.code) {
      setInlineError(
        codeCheck.error ?? "Enter the 6-digit code from your authenticator app."
      );
      return;
    }

    submittingRef.current = true;
    setModalStatus("loading");

    try {
      await onAuthenticate({
        identifier: identifierCheck.normalized,
        code: codeCheck.code,
      });
      setModalStatus("success");
      fireSideCanons();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Unable to sign in right now. Please try again.";
      setModalStatus("closed");
      setInlineError(message);
    } finally {
      submittingRef.current = false;
    }
  };

  const handleSignupStep1Submit = async (
    e: React.FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault();
    if (submittingRef.current || modalStatus !== "closed") return;

    setInlineError(null);

    if (!signupNameCheck.valid || !signupNameCheck.name) {
      setInlineError(signupNameCheck.error ?? "Name is required.");
      return;
    }

    if (!signupIdentifierCheck.valid || !signupIdentifierCheck.normalized) {
      setInlineError(
        signupIdentifierCheck.error ??
          "Enter a valid email address or mobile number."
      );
      return;
    }

    submittingRef.current = true;
    setModalStatus("loading");

    try {
      const setup = await onStartSignup({
        name: signupNameCheck.name,
        identifier: signupIdentifierCheck.normalized,
      });
      setPendingSignup({
        name: signupNameCheck.name,
        identifier: signupIdentifierCheck.normalized,
        qrCodeDataUrl: setup.qrCodeDataUrl,
        manualKey: setup.manualKey,
      });
      setSignupCode("");
      setSignupStep("verify");
      setModalStatus("closed");
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Unable to start registration right now. Please try again.";
      setModalStatus("closed");
      setInlineError(message);
    } finally {
      submittingRef.current = false;
    }
  };

  const handleSignupStep2Submit = async (
    e: React.FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault();
    if (submittingRef.current || modalStatus !== "closed") return;

    setInlineError(null);

    if (!pendingSignup) {
      clearTemporarySignupSecrets();
      setInlineError("Registration session expired. Please start again.");
      return;
    }

    if (!signupCodeCheck.valid || !signupCodeCheck.code) {
      setInlineError("Invalid or expired code. Check your authenticator app.");
      return;
    }

    submittingRef.current = true;
    setModalStatus("loading");

    try {
      await onVerifySignup({
        identifier: pendingSignup.identifier,
        code: signupCodeCheck.code,
      });
      clearTemporarySignupSecrets();
      setModalStatus("success");
      fireSideCanons();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Invalid or expired code. Check your authenticator app.";
      setModalStatus("closed");
      setInlineError(message);
    } finally {
      submittingRef.current = false;
    }
  };

  const handleIdentifierKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleLoginProgressStep();
    }
  };

  const headingTitle =
    mode === "login"
      ? loginStep === "identifier"
        ? "Welcome Back"
        : "Verify Code"
      : signupStep === "details"
        ? "Create Account"
        : "Setup Authenticator";

  const headingSubtitle =
    mode === "login"
      ? loginStep === "identifier"
        ? "Sign in to access your Nutrigram account"
        : "Enter the 6-digit code from your authenticator app"
      : signupStep === "details"
        ? "Join Nutrigram with your name and email or mobile"
        : "Scan the QR code with Google Authenticator, then enter the 6-digit code";

  const activeInputState = useMemo(() => {
    if (focusedField === "code") {
      const val = mode === "login" ? code : signupCode;
      return {
        active: true,
        progress: Math.min(1, val.length / 6),
        isSecret: true,
      };
    }
    if (focusedField === "identifier") {
      const val = mode === "login" ? identifier : signupIdentifier;
      return {
        active: true,
        progress: Math.min(1, val.length / 26),
        isSecret: false,
      };
    }
    if (focusedField === "name") {
      return {
        active: true,
        progress: Math.min(1, signupName.length / 22),
        isSecret: false,
      };
    }
    return { active: false, progress: 0, isSecret: false };
  }, [focusedField, mode, code, signupCode, identifier, signupIdentifier, signupName]);

  return (
    <div className="ng-glass-auth-root">
      <Confetti
        ref={confettiRef}
        manualstart
        className="ng-glass-confetti-canvas"
      />

      <AnimatePresence>
        {modalStatus !== "closed" && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="ng-glass-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-live="polite"
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.92, opacity: 0 }}
              className="ng-glass-modal-card"
            >
              {modalStatus === "loading" && (
                <TextLoop interval={1.2} stopOnEnd>
                  {modalSteps.slice(0, -1).map((step, index) => (
                    <div key={index} className="ng-glass-modal-step">
                      {step.icon}
                      <p className="ng-glass-modal-text">{step.message}</p>
                    </div>
                  ))}
                </TextLoop>
              )}

              {modalStatus === "success" && (
                <div className="ng-glass-modal-step">
                  {modalSteps[modalSteps.length - 1].icon}
                  <p className="ng-glass-modal-text">
                    {modalSteps[modalSteps.length - 1].message}
                  </p>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <header className="ng-glass-topbar">
        <Link href="/" className="ng-glass-brand">
          {logo}
          <span className="ng-glass-brand-name">{brandName}</span>
        </Link>
        <Link href="/" className="ng-glass-back-link">
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to Store</span>
        </Link>
      </header>

      <main ref={stageRef} className="ng-glass-stage">
        <fieldset
          disabled={modalStatus !== "closed"}
          className="ng-glass-fieldset"
        >
          <div className="ng-glass-mascot-top">
            <NutrigramMascot
              containerRef={stageRef}
              lookAtInput={activeInputState}
            />
          </div>

          <div
            className="ng-glass-tabs"
            role="tablist"
            aria-label="Authentication mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              onClick={() => switchMode("login")}
              className={cn(
                "ng-glass-tab",
                mode === "login" ? "ng-glass-tab--active" : ""
              )}
            >
              Log in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "signup"}
              onClick={() => switchMode("signup")}
              className={cn(
                "ng-glass-tab",
                mode === "signup" ? "ng-glass-tab--active" : ""
              )}
            >
              Sign up
            </button>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={`${mode}-${mode === "login" ? loginStep : signupStep}`}
              initial={{ y: 6, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.24, ease: "easeOut" }}
              className="ng-glass-header-group"
            >
              <BlurFade delay={0.04}>
                <h1 className="ng-glass-title">{headingTitle}</h1>
              </BlurFade>
              <BlurFade delay={0.09}>
                <p className="ng-glass-subtitle">{headingSubtitle}</p>
              </BlurFade>
              {mode === "signup" && signupStep === "details" && (
                <BlurFade delay={0.12}>
                  <p className="ng-glass-subtitle">
                    No SMS or email codes are used. You will set up Google
                    Authenticator to secure your account.
                  </p>
                </BlurFade>
              )}
            </motion.div>
          </AnimatePresence>

          {inlineError && (
            <div role="alert" className="ng-glass-inline-error">
              <AlertCircle size={15} aria-hidden="true" />
              <span>{inlineError}</span>
            </div>
          )}

          {mode === "login" ? (
            <form
              onSubmit={handleLoginSubmit}
              noValidate
              className="ng-glass-form"
            >
              <BlurFade delay={0.12} inView>
                <div className="ng-glass-field-wrap">
                  <AnimatePresence>
                    {loginStep === "code" && (
                      <motion.label
                        htmlFor="auth-identifier"
                        initial={{ y: -6, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="ng-glass-floating-label"
                      >
                        Email or mobile
                      </motion.label>
                    )}
                  </AnimatePresence>

                  <div className="glass-input-wrap">
                    <div className="glass-input">
                      <div
                        className={cn(
                          "ng-glass-icon-slot",
                          identifier.length > 24 && loginStep === "identifier"
                            ? "ng-glass-icon-slot--collapsed"
                            : ""
                        )}
                      >
                        <Mail size={17} strokeWidth={1.8} aria-hidden="true" />
                      </div>
                      <input
                        ref={identifierInputRef}
                        id="auth-identifier"
                        name="identifier"
                        type="text"
                        autoComplete="username"
                        inputMode="text"
                        maxLength={100}
                        required
                        aria-label="Email or mobile number"
                        placeholder="Email or mobile number"
                        value={identifier}
                        onChange={(e) => {
                          setIdentifier(e.target.value);
                          if (inlineError) setInlineError(null);
                        }}
                        onFocus={() => setFocusedField("identifier")}
                        onBlur={() => setFocusedField("none")}
                        onKeyDown={handleIdentifierKeyDown}
                        readOnly={loginStep === "code"}
                        className="ng-glass-input-control"
                      />
                      <div
                        className={cn(
                          "ng-glass-action-slot",
                          identifierCheck.valid && loginStep === "identifier"
                            ? "ng-glass-action-slot--visible"
                            : ""
                        )}
                      >
                        <GlassButton
                          type="button"
                          onClick={handleLoginProgressStep}
                          size="icon"
                          aria-label="Continue with email or mobile"
                        >
                          <ArrowRight size={17} />
                        </GlassButton>
                      </div>
                    </div>
                  </div>
                </div>
              </BlurFade>

              <AnimatePresence>
                {loginStep === "code" && (
                  <BlurFade
                    key="code-field"
                    delay={0.06}
                    className="ng-glass-code-block"
                  >
                    <div className="ng-glass-field-wrap">
                      <label
                        htmlFor="auth-code"
                        className="ng-glass-floating-label"
                      >
                        6-digit authenticator code
                      </label>

                      <div className="glass-input-wrap">
                        <div className="glass-input">
                          <div className="ng-glass-icon-slot">
                            <KeyRound
                              size={17}
                              strokeWidth={1.8}
                              aria-hidden="true"
                            />
                          </div>
                          <input
                            ref={codeInputRef}
                            id="auth-code"
                            name="code"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            required
                            aria-label="6-digit authenticator code"
                            placeholder="6-digit code"
                            value={code}
                            onChange={(e) => {
                              const digitsOnly = e.target.value.replace(
                                /\D/g,
                                ""
                              );
                              setCode(digitsOnly);
                              if (inlineError) setInlineError(null);
                            }}
                            onFocus={() => setFocusedField("code")}
                            onBlur={() => setFocusedField("none")}
                            className="ng-glass-input-control ng-glass-input-control--code"
                          />
                          <div
                            className={cn(
                              "ng-glass-action-slot",
                              codeCheck.valid
                                ? "ng-glass-action-slot--visible"
                                : ""
                            )}
                          >
                            <GlassButton
                              type="submit"
                              size="icon"
                              aria-label="Log in"
                            >
                              <ArrowRight size={17} />
                            </GlassButton>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="ng-glass-step-actions">
                      <button
                        type="button"
                        onClick={handleLoginGoBack}
                        className="ng-glass-back-btn"
                      >
                        <ArrowLeft size={14} aria-hidden="true" />
                        <span>Change email or mobile</span>
                      </button>

                      <GlassButton type="submit" size="sm">
                        Log in
                      </GlassButton>
                    </div>
                  </BlurFade>
                )}
              </AnimatePresence>

              {loginStep === "identifier" && (
                <div className="ng-glass-footer-note">
                  <span>Don&apos;t have an account?</span>{" "}
                  <button
                    type="button"
                    onClick={() => switchMode("signup")}
                    className="ng-glass-footer-link-btn"
                  >
                    Sign Up
                  </button>
                </div>
              )}
            </form>
          ) : signupStep === "details" ? (
            <form
              onSubmit={handleSignupStep1Submit}
              noValidate
              className="ng-glass-form"
            >
              <BlurFade delay={0.08} inView>
                <div className="ng-glass-field-wrap">
                  <div className="glass-input-wrap">
                    <div className="glass-input">
                      <div className="ng-glass-icon-slot">
                        <User size={17} strokeWidth={1.8} aria-hidden="true" />
                      </div>
                      <input
                        ref={signupNameInputRef}
                        id="signup-name"
                        name="name"
                        type="text"
                        autoComplete="name"
                        maxLength={80}
                        required
                        aria-label="Your name"
                        placeholder="Your name"
                        value={signupName}
                        onChange={(e) => {
                          setSignupName(e.target.value);
                          if (inlineError) setInlineError(null);
                        }}
                        onFocus={() => setFocusedField("name")}
                        onBlur={() => setFocusedField("none")}
                        className="ng-glass-input-control"
                      />
                    </div>
                  </div>
                </div>
              </BlurFade>

              <BlurFade delay={0.14} inView>
                <div className="ng-glass-field-wrap">
                  <div className="glass-input-wrap">
                    <div className="glass-input">
                      <div className="ng-glass-icon-slot">
                        <Mail size={17} strokeWidth={1.8} aria-hidden="true" />
                      </div>
                      <input
                        id="signup-identifier"
                        name="identifier"
                        type="text"
                        autoComplete="username"
                        inputMode="text"
                        maxLength={100}
                        required
                        aria-label="Email or mobile number"
                        placeholder="Email or mobile number"
                        value={signupIdentifier}
                        onChange={(e) => {
                          setSignupIdentifier(e.target.value);
                          if (inlineError) setInlineError(null);
                        }}
                        onFocus={() => setFocusedField("identifier")}
                        onBlur={() => setFocusedField("none")}
                        className="ng-glass-input-control"
                      />
                      <div
                        className={cn(
                          "ng-glass-action-slot",
                          signupNameCheck.valid && signupIdentifierCheck.valid
                            ? "ng-glass-action-slot--visible"
                            : ""
                        )}
                      >
                        <GlassButton
                          type="submit"
                          size="icon"
                          aria-label="Continue"
                        >
                          <ArrowRight size={17} />
                        </GlassButton>
                      </div>
                    </div>
                  </div>
                </div>
              </BlurFade>

              <div className="ng-glass-step-actions ng-glass-step-actions--center">
                <GlassButton type="submit" size="default">
                  Continue
                </GlassButton>
              </div>

              <div className="ng-glass-footer-note">
                <span>Already have an account?</span>{" "}
                <button
                  type="button"
                  onClick={() => switchMode("login")}
                  className="ng-glass-footer-link-btn"
                >
                  Log in
                </button>
              </div>
            </form>
          ) : (
            <form
              onSubmit={handleSignupStep2Submit}
              noValidate
              className="ng-glass-form"
            >
              {pendingSignup && (
                <div className="ng-glass-qr-card">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={pendingSignup.qrCodeDataUrl}
                    alt="Google Authenticator QR code"
                    width={160}
                    height={160}
                    className="ng-glass-qr-image"
                  />
                  <div className="ng-glass-manual-key-box">
                    <span className="ng-glass-manual-key-label">
                      Manual setup key
                    </span>
                    <div className="ng-glass-manual-key-row">
                      <code className="ng-glass-manual-key-code">
                        {pendingSignup.manualKey}
                      </code>
                      <button
                        type="button"
                        onClick={handleCopyManualKey}
                        className="ng-glass-copy-btn"
                        aria-label="Copy manual setup key"
                      >
                        {copiedKey ? (
                          <Check size={14} aria-hidden="true" />
                        ) : (
                          <Copy size={14} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="ng-glass-field-wrap">
                <label htmlFor="signup-code" className="ng-glass-floating-label">
                  6-digit verification code
                </label>
                <div className="glass-input-wrap">
                  <div className="glass-input">
                    <div className="ng-glass-icon-slot">
                      <KeyRound size={17} strokeWidth={1.8} aria-hidden="true" />
                    </div>
                    <input
                      ref={signupCodeInputRef}
                      id="signup-code"
                      name="code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      required
                      aria-label="6-digit verification code"
                      placeholder="6-digit code"
                      value={signupCode}
                      onChange={(e) => {
                        const digitsOnly = e.target.value.replace(/\D/g, "");
                        setSignupCode(digitsOnly);
                        if (inlineError) setInlineError(null);
                      }}
                      onFocus={() => setFocusedField("code")}
                      onBlur={() => setFocusedField("none")}
                      className="ng-glass-input-control ng-glass-input-control--code"
                    />
                  </div>
                </div>
              </div>

              <div className="ng-glass-step-actions">
                <button
                  type="button"
                  onClick={handleSignupCancelStep2}
                  className="ng-glass-back-btn"
                >
                  <ArrowLeft size={14} aria-hidden="true" />
                  <span>Back</span>
                </button>

                <GlassButton type="submit" size="sm">
                  Create my account
                </GlassButton>
              </div>
            </form>
          )}
        </fieldset>
      </main>
    </div>
  );
};
