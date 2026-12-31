"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useReducedMotion } from "framer-motion";

interface NutrigramMascotProps {
  /** Reference to the parent section so the teddy's eyes track the cursor anywhere in the CTA area. */
  containerRef: React.RefObject<HTMLElement | null>;
  /** Optional input-tracking state for login/signup fields. */
  lookAtInput?: {
    active: boolean;
    progress: number;
    isSecret?: boolean;
  };
}

export function NutrigramMascot({
  containerRef,
  lookAtInput,
}: NutrigramMascotProps) {
  const prefersReducedMotion = useReducedMotion();
  const mascotRef = useRef<HTMLDivElement | null>(null);
  const [eyeOffset, setEyeOffset] = useState({ x: 0, y: 0 });
  const [isBlinking, setIsBlinking] = useState(false);

  // Natural periodic eye blink
  useEffect(() => {
    if (prefersReducedMotion) {
      return;
    }
    let blinkTimeout: ReturnType<typeof setTimeout>;
    let openTimeout: ReturnType<typeof setTimeout>;
    const scheduleBlink = () => {
      const delay = 2500 + Math.random() * 2400;
      blinkTimeout = setTimeout(() => {
        setIsBlinking(true);
        openTimeout = setTimeout(() => {
          setIsBlinking(false);
          scheduleBlink();
        }, 140);
      }, delay);
    };
    scheduleBlink();
    return () => {
      clearTimeout(blinkTimeout);
      clearTimeout(openTimeout);
    };
  }, [prefersReducedMotion]);

  // Smooth cursor-tracking eyes only (no body tilt or movement)
  useEffect(() => {
    if (prefersReducedMotion) {
      return;
    }
    const container = containerRef.current;
    if (!container) {
      return;
    }

    let rafId = 0;
    const onPointerMove = (e: PointerEvent) => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const el = mascotRef.current;
        if (!el) {
          return;
        }
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.48;
        const cy = rect.top + rect.height * 0.43;
        const dx = e.clientX - cx;
        const dy = e.clientY - cy;
        const dist = Math.hypot(dx, dy) || 1;
        const maxEye = 1.05; // in SVG 0..100 units inside r=2.85 socket
        const strength = Math.min(1, dist / 220);

        setEyeOffset({
          x: (dx / dist) * maxEye * strength,
          y: (dy / dist) * maxEye * strength,
        });
      });
    };

    const onPointerLeave = () => {
      cancelAnimationFrame(rafId);
      setEyeOffset({ x: 0, y: 0 });
    };

    container.addEventListener("pointermove", onPointerMove, { passive: true });
    container.addEventListener("pointerleave", onPointerLeave, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      container.removeEventListener("pointermove", onPointerMove);
      container.removeEventListener("pointerleave", onPointerLeave);
    };
  }, [containerRef, prefersReducedMotion]);

  // Track active input typing position when user focuses/types in a field
  useEffect(() => {
    if (prefersReducedMotion || !lookAtInput?.active) {
      return;
    }
    const clamped = Math.max(0, Math.min(1, lookAtInput.progress));
    setEyeOffset({
      x: (clamped - 0.5) * 1.45,
      y: lookAtInput.isSecret ? 0.85 : 0.95,
    });
  }, [
    lookAtInput?.active,
    lookAtInput?.progress,
    lookAtInput?.isSecret,
    prefersReducedMotion,
  ]);

  return (
    <div ref={mascotRef} className="ng-mascot-stage" aria-hidden="true">
      <div className="ng-mascot-frame">
        <Image
          src="/images/nutrigram-teddy.jpg"
          alt="Nutrigram fluffy green teddy mascot at a desk"
          width={640}
          height={640}
          priority={false}
          className="ng-mascot-img"
        />

        {/* Interactive cursor-tracking eyes & blink aligned to exact teddy eye coordinates */}
        <svg
          viewBox="0 0 100 100"
          className="ng-mascot-eyes-svg"
          aria-hidden="true"
        >
          <defs>
            <clipPath id="ng-teddy-eye-l">
              <circle cx="42.95" cy="43.66" r="2.85" />
            </clipPath>
            <clipPath id="ng-teddy-eye-r">
              <circle cx="53.21" cy="43.22" r="2.85" />
            </clipPath>
          </defs>

          {isBlinking ? (
            <>
              <circle cx="42.95" cy="43.66" r="2.95" fill="#1F422B" />
              <path
                d="M40.6 43.7 Q42.95 45.2 45.3 43.7"
                stroke="#0F1812"
                strokeWidth="0.7"
                strokeLinecap="round"
                fill="none"
              />
              <circle cx="53.21" cy="43.22" r="2.95" fill="#1F422B" />
              <path
                d="M50.85 43.25 Q53.21 44.75 55.55 43.25"
                stroke="#0F1812"
                strokeWidth="0.7"
                strokeLinecap="round"
                fill="none"
              />
            </>
          ) : (
            <>
              {/* Left Eye */}
              <g clipPath="url(#ng-teddy-eye-l)">
                <circle cx="42.95" cy="43.66" r="2.85" fill="#FAFBF8" />
                <g
                  style={{
                    transform: `translate(${eyeOffset.x.toFixed(3)}px, ${eyeOffset.y.toFixed(3)}px)`,
                    transition: "transform 0.06s ease-out",
                  }}
                >
                  <circle cx="42.95" cy="43.66" r="1.95" fill="#0F1612" />
                  <circle cx="42.25" cy="42.85" r="0.68" fill="#FFFFFF" />
                  <circle cx="43.55" cy="44.2" r="0.32" fill="#FFFFFF" fillOpacity="0.75" />
                </g>
              </g>

              {/* Right Eye */}
              <g clipPath="url(#ng-teddy-eye-r)">
                <circle cx="53.21" cy="43.22" r="2.85" fill="#FAFBF8" />
                <g
                  style={{
                    transform: `translate(${eyeOffset.x.toFixed(3)}px, ${eyeOffset.y.toFixed(3)}px)`,
                    transition: "transform 0.06s ease-out",
                  }}
                >
                  <circle cx="53.21" cy="43.22" r="1.95" fill="#0F1612" />
                  <circle cx="52.5" cy="42.4" r="0.68" fill="#FFFFFF" />
                  <circle cx="53.8" cy="43.75" r="0.32" fill="#FFFFFF" fillOpacity="0.75" />
                </g>
              </g>
            </>
          )}
        </svg>
      </div>
    </div>
  );
}
