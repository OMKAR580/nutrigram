"use client";

import { useEffect, useRef } from "react";

interface VariableWeightTextProps {
  text: string;
  baseWeight?: number;
  hoverWeight?: number;
  radius?: number;
  isHovered: boolean;
  pointerRef: React.MutableRefObject<{ x: number; y: number } | null>;
}

export function VariableWeightText({
  text,
  baseWeight = 800,
  hoverWeight = 240,
  radius = 135,
  isHovered,
  pointerRef,
}: VariableWeightTextProps) {
  const letterRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const currentWeights = useRef<number[]>(
    Array.from({ length: text.length }, () => baseWeight)
  );

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReducedMotion) return;

    let rafId = 0;

    function tick() {
      const pointer = pointerRef.current;

      letterRefs.current.forEach((el, idx) => {
        if (!el) return;

        let targetWeight = baseWeight;

        if (isHovered && pointer) {
          const rect = el.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const dist = Math.hypot(pointer.x - cx, pointer.y - cy);

          if (dist < radius) {
            const falloff = Math.cos((dist / radius) * (Math.PI / 2));
            const strength = falloff * falloff;
            targetWeight = baseWeight + (hoverWeight - baseWeight) * strength;
          }
        }

        const prev = currentWeights.current[idx] ?? baseWeight;
        const next = prev + (targetWeight - prev) * 0.16;
        currentWeights.current[idx] = next;

        const rounded = Math.round(next);
        el.style.fontWeight = String(rounded);
        el.style.fontVariationSettings = `"wght" ${rounded}`;
      });

      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [baseWeight, hoverWeight, isHovered, pointerRef, radius, text.length]);

  return (
    <>
      {Array.from(text).map((char, idx) => (
        <span
          key={`${idx}-${char}`}
          ref={(node) => {
            letterRefs.current[idx] = node;
          }}
          aria-hidden="true"
          style={{
            display: "inline-block",
            whiteSpace: char === " " ? "pre" : undefined,
            fontWeight: baseWeight,
            fontVariationSettings: `"wght" ${baseWeight}`,
          }}
        >
          {char}
        </span>
      ))}
    </>
  );
}

