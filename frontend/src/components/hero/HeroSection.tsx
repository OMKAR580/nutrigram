"use client";

import { useRef, useState } from "react";
import { MotionConfig, motion } from "framer-motion";
import { CheckCircle2 } from "lucide-react";
import { LiquidMetalButton } from "@/components/ui/liquid-metal-button";
import { HeroShowcase } from "./HeroShowcase";
import { VariableWeightText } from "./VariableWeightText";

const fadeUp = {
  hidden: { opacity: 0, y: 18 },
  visible: (delay: number) => ({
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.6,
      delay,
      ease: [0.22, 1, 0.36, 1] as const,
    },
  }),
};

const MARQUEE_ITEMS = [
  "Pure Ingredients",
  "Stone-Milled Flours",
  "Unpolished Seeds",
  "Small-Batch Packed",
  "Honest Everyday Staples",
];

export function HeroSection() {
  const [isHeadlineHovered, setIsHeadlineHovered] = useState(false);
  const headlinePointerRef = useRef<{ x: number; y: number } | null>(null);

  function handleHeadlinePointerMove(event: React.PointerEvent<HTMLHeadingElement>) {
    if (event.pointerType !== "mouse") return;
    headlinePointerRef.current = { x: event.clientX, y: event.clientY };
    if (!isHeadlineHovered) {
      setIsHeadlineHovered(true);
    }
  }

  function handleHeadlinePointerLeave() {
    setIsHeadlineHovered(false);
    headlinePointerRef.current = null;
  }

  return (
    <MotionConfig reducedMotion="user">
      <main id="top">
        <section className="ng-hero" aria-labelledby="hero-headline">
          <div className="ng-hero-bg-arc" aria-hidden="true" />
          <div className="ng-hero-bg-glow" aria-hidden="true" />

          <div className="ng-hero-inner">
            <div className="ng-hero-copy">
              <motion.h1
                id="hero-headline"
                aria-label="Good Food. Rooted in Nature."
                className="ng-headline"
                variants={fadeUp}
                initial="hidden"
                animate="visible"
                custom={0.08}
                onPointerEnter={handleHeadlinePointerMove}
                onPointerMove={handleHeadlinePointerMove}
                onPointerLeave={handleHeadlinePointerLeave}
              >
                <span className="ng-headline-line">
                  <VariableWeightText
                    text="Good Food."
                    isHovered={isHeadlineHovered}
                    pointerRef={headlinePointerRef}
                  />
                </span>
                <span className="ng-headline-line ng-headline-accent">
                  <VariableWeightText
                    text="Rooted in "
                    isHovered={isHeadlineHovered}
                    pointerRef={headlinePointerRef}
                  />
                  <span className="ng-headline-underline">
                    <VariableWeightText
                      text="Nature."
                      isHovered={isHeadlineHovered}
                      pointerRef={headlinePointerRef}
                    />
                    <svg
                      className="ng-headline-arc"
                      viewBox="0 0 180 14"
                      fill="none"
                      aria-hidden="true"
                      preserveAspectRatio="none"
                    >
                      <motion.path
                        d="M2 10C48 3 132 3 178 10"
                        stroke="#F2C14E"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        initial={{ pathLength: 0, opacity: 0 }}
                        animate={{ pathLength: 1, opacity: 1 }}
                        transition={{
                          duration: 0.75,
                          delay: 0.35,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                      />
                    </svg>
                  </span>
                </span>
              </motion.h1>

              <motion.p
                className="ng-description"
                variants={fadeUp}
                initial="hidden"
                animate="visible"
                custom={0.16}
              >
                Discover wholesome flours, nourishing seeds and natural
                essentials made to bring goodness back to your everyday kitchen.
              </motion.p>

              <motion.div
                className="ng-cta-row"
                variants={fadeUp}
                initial="hidden"
                animate="visible"
                custom={0.24}
              >
                <LiquidMetalButton
                  label="Explore Our Collection"
                  href="#collection-preview"
                  width={238}
                  height={54}
                  fontSize={15.5}
                  showArrow
                />

                <motion.a
                  href="#our-story"
                  className="ng-btn-secondary"
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.98 }}
                >
                  Discover Our Story
                </motion.a>
              </motion.div>

              <motion.div
                className="ng-trust-block"
                variants={fadeUp}
                initial="hidden"
                animate="visible"
                custom={0.32}
              >
                <p className="ng-trust-line">
                  <CheckCircle2
                    size={17}
                    strokeWidth={2}
                    color="#FFFFFF"
                    aria-hidden="true"
                  />
                  <span>Simple ingredients. Everyday nourishment.</span>
                </p>

                <div className="ng-editorial-metrics" aria-label="Brand standards">
                  <motion.div
                    className="ng-metric-item"
                    whileHover={{ y: -3 }}
                    transition={{ duration: 0.2 }}
                  >
                    <span className="ng-metric-value">100%</span>
                    <span className="ng-metric-label">Pure Grains &amp; Seeds</span>
                  </motion.div>
                  <motion.div
                    className="ng-metric-item"
                    whileHover={{ y: -3 }}
                    transition={{ duration: 0.2 }}
                  >
                    <span className="ng-metric-value">Zero</span>
                    <span className="ng-metric-label">Unnecessary Additives</span>
                  </motion.div>
                  <motion.div
                    className="ng-metric-item"
                    whileHover={{ y: -3 }}
                    transition={{ duration: 0.2 }}
                  >
                    <span className="ng-metric-value">Fresh</span>
                    <span className="ng-metric-label">Small-Batch Packed</span>
                  </motion.div>
                </div>
              </motion.div>
            </div>

            <HeroShowcase />
          </div>
        </section>

        <div className="ng-marquee-band" aria-hidden="true">
          <div className="ng-marquee-track">
            {[0, 1].map((dup) => (
              <div key={dup} className="ng-marquee-group">
                {MARQUEE_ITEMS.map((item) => (
                  <span
                    key={`${dup}-${item}`}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "1.75rem",
                    }}
                  >
                    <span>{item}</span>
                    <span className="ng-marquee-dot" />
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      </main>
    </MotionConfig>
  );
}
