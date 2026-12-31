"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
} from "framer-motion";
import {
  ArrowUpRight,
  PackageCheck,
  Sparkles,
  Sprout,
  Truck,
  Wheat,
  X,
} from "lucide-react";
import {
  STORY_STAGES,
  type StoryStage,
  type StoryStageId,
} from "@/lib/story/storyConfig";

const STAGE_ICONS: Record<StoryStageId, React.ComponentType<{ className?: string }>> = {
  origin: Sprout,
  craft: Wheat,
  freshness: PackageCheck,
  kitchen: Truck,
};

export function StorySection() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const flowRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const prefersReducedMotion = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [selectedStage, setSelectedStage] = useState<StoryStage | null>(null);

  const { scrollYProgress } = useScroll({
    target: flowRef,
    offset: ["start 0.72", "end 0.85"],
  });
  const smoothTrackProgress = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 28,
    restDelta: 0.002,
  });

  useEffect(() => {
    const updateActiveFromScroll = () => {
      const sectionEl = sectionRef.current;
      if (!sectionEl) {
        return;
      }

      const sectionRect = sectionEl.getBoundingClientRect();
      const vh = window.innerHeight || 800;

      // Before section enters viewport
      if (sectionRect.top > vh * 0.82) {
        setActiveIndex((prev) => (prev === -1 ? prev : -1));
        return;
      }

      // If scrolled to the very bottom of the page, highlight the final stage
      const docHeight = document.documentElement.scrollHeight;
      if (window.scrollY + vh >= docHeight - 24) {
        const lastIdx = STORY_STAGES.length - 1;
        setActiveIndex((prev) => (prev === lastIdx ? prev : lastIdx));
        return;
      }

      // Otherwise highlight the stage card closest to the upper-center focal band
      const focalY = vh * 0.46;
      let bestIdx = 0;
      let bestDist = Infinity;

      cardRefs.current.forEach((cardEl, idx) => {
        if (!cardEl) {
          return;
        }
        const rect = cardEl.getBoundingClientRect();
        const centerY = rect.top + rect.height / 2;
        const dist = Math.abs(centerY - focalY);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = idx;
        }
      });

      setActiveIndex((prev) => (prev === bestIdx ? prev : bestIdx));
    };

    let rafId = 0;
    const onScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(updateActiveFromScroll);
    };

    updateActiveFromScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  useEffect(() => {
    if (!selectedStage) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedStage(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedStage]);

  return (
    <section
      ref={sectionRef}
      id="our-story"
      aria-label="From Nature to Your Kitchen"
      className="ng-journey-section"
    >
      {/* Subtle dotted grid & warm studio glow */}
      <div className="ng-journey-dots-bg" aria-hidden="true" />
      <div className="ng-journey-header-glow" aria-hidden="true" />

      <div className="ng-journey-inner">
        {/* Centered Header */}
        <header className="ng-journey-header">
          <div className="ng-journey-badge">
            <Sparkles className="ng-journey-badge-icon" aria-hidden="true" />
            <span>FROM NATURE TO YOUR KITCHEN</span>
          </div>
          <h2 className="ng-journey-heading">
            How <span className="ng-journey-heading-gradient">wholesome staples</span>{" "}
            <span className="ng-journey-heading-accent">reach your pantry</span>
          </h2>
          <p className="ng-journey-sub">
            Scroll through our vertical journey or click any stage card to see how pure grains become everyday staples.
          </p>
        </header>

        {/* Vertical Zigzag Timeline (Left -> Right -> Left -> Right) */}
        <div ref={flowRef} className="ng-journey-flow">
          {/* Dashed Bezier connector SVG + scroll-synced glowing tracker (desktop) */}
          <svg
            className="ng-journey-connectors"
            viewBox="0 0 1000 1500"
            preserveAspectRatio="none"
            fill="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient
                id="ng-journey-track-grad"
                x1="0%"
                y1="0%"
                x2="0%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#26432F" />
                <stop offset="45%" stopColor="#5B8A4E" />
                <stop offset="80%" stopColor="#D9AE59" />
                <stop offset="100%" stopColor="#F2C14E" />
              </linearGradient>
              <marker
                id="ng-journey-arrow"
                markerWidth="10"
                markerHeight="10"
                refX="7"
                refY="5"
                orient="auto"
              >
                <polygon points="0 1, 9 5, 0 9" fill="#D9AE59" />
              </marker>
            </defs>

            {/* Base dashed guide track (static for zero idle repaint) */}
            <path
              className="ng-journey-track-base"
              d="M 500 0 C 500 90, 360 100, 340 165 C 325 275, 520 385, 660 520 C 745 625, 480 760, 340 905 C 255 1015, 520 1145, 660 1295"
              stroke="rgba(38, 67, 47, 0.2)"
              strokeWidth="3.5"
              strokeDasharray="9 9"
              strokeLinecap="round"
            />

            {/* Soft vector glow under-stroke (no expensive feGaussianBlur filter) */}
            <motion.path
              d="M 500 0 C 500 90, 360 100, 340 165 C 325 275, 520 385, 660 520 C 745 625, 480 760, 340 905 C 255 1015, 520 1145, 660 1295"
              stroke="rgba(242, 193, 78, 0.24)"
              strokeWidth="12"
              strokeLinecap="round"
              style={
                prefersReducedMotion
                  ? { pathLength: 1 }
                  : { pathLength: smoothTrackProgress }
              }
            />

            {/* Scroll-synced golden-emerald progress tracker */}
            <motion.path
              d="M 500 0 C 500 90, 360 100, 340 165 C 325 275, 520 385, 660 520 C 745 625, 480 760, 340 905 C 255 1015, 520 1145, 660 1295"
              stroke="url(#ng-journey-track-grad)"
              strokeWidth="4.5"
              strokeLinecap="round"
              markerEnd="url(#ng-journey-arrow)"
              style={
                prefersReducedMotion
                  ? { pathLength: 1 }
                  : { pathLength: smoothTrackProgress }
              }
            />
          </svg>

          <div className="ng-journey-rows">
            {STORY_STAGES.map((stage, idx) => {
              const isActive = activeIndex === idx;
              const isLeft = idx % 2 === 0;
              const Icon = STAGE_ICONS[stage.id];

              return (
                <div
                  key={stage.id}
                  className={`ng-journey-row ${
                    isLeft ? "ng-journey-row-left" : "ng-journey-row-right"
                  }`}
                >
                  <motion.button
                    ref={(el) => {
                      cardRefs.current[idx] = el;
                    }}
                    type="button"
                    onClick={() => setSelectedStage(stage)}
                    className={`ng-journey-card ${isActive ? "ng-journey-card-active" : ""}`}
                    animate={
                      prefersReducedMotion
                        ? undefined
                        : {
                            scale: isActive ? 1.035 : 1,
                            rotate: isActive ? stage.activeRotate : stage.restRotate,
                          }
                    }
                    transition={{ type: "spring", stiffness: 240, damping: 24 }}
                  >
                    {/* Top shimmer bar on active card */}
                    <span
                      className={`ng-journey-shimmer ${
                        isActive ? "ng-journey-shimmer-active" : ""
                      }`}
                      aria-hidden="true"
                    />

                    {/* Studio image header */}
                    <div className="ng-journey-media">
                      <Image
                        src={stage.image}
                        alt={stage.imageAlt}
                        fill
                        sizes="(max-width: 768px) 100vw, 440px"
                        className={`ng-journey-img ${
                          isActive ? "ng-journey-img-active" : ""
                        }`}
                      />
                      <span className="ng-journey-step-chip">{stage.step}</span>
                    </div>

                    <div className="ng-journey-card-top">
                      <span
                        className={`ng-journey-pill ${
                          isActive ? "ng-journey-pill-active" : ""
                        }`}
                      >
                        <span
                          className={`ng-journey-pill-dot ${
                            isActive ? "ng-journey-pill-dot-active" : ""
                          }`}
                        />
                        {stage.eyebrow}
                      </span>

                      <span
                        className={`ng-journey-icon-box ${
                          isActive ? "ng-journey-icon-box-active" : ""
                        }`}
                        aria-hidden="true"
                      >
                        <Icon className="ng-journey-icon" />
                      </span>
                    </div>

                    <h3 className="ng-journey-card-title">{stage.title}</h3>
                    <p
                      className={`ng-journey-card-summary ${
                        isActive ? "ng-journey-card-summary-active" : ""
                      }`}
                    >
                      {stage.summary}
                    </p>

                    <div className="ng-journey-card-footer">
                      <span
                        className={`ng-journey-explore ${
                          isActive ? "ng-journey-explore-active" : ""
                        }`}
                      >
                        Click card to explore
                      </span>
                      <span
                        className={`ng-journey-arrow-btn ${
                          isActive ? "ng-journey-arrow-btn-active" : ""
                        }`}
                        aria-hidden="true"
                      >
                        <ArrowUpRight className="ng-journey-arrow-svg" />
                      </span>
                    </div>
                  </motion.button>

                  {/* Floating badge opposite Stage 04 */}
                  {idx === 3 && (
                    <motion.div
                      className="ng-journey-floating-badge"
                      animate={
                        prefersReducedMotion
                          ? undefined
                          : { y: [0, -7, 0] }
                      }
                      transition={{
                        duration: 3.2,
                        repeat: Infinity,
                        ease: "easeInOut",
                      }}
                    >
                      <span className="ng-journey-pulse-wrap" aria-hidden="true">
                        <span className="ng-journey-pulse-ring" />
                        <span className="ng-journey-pulse-dot" />
                      </span>
                      <span className="ng-journey-floating-text">
                        Freshly packed for your pantry
                      </span>
                    </motion.div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Stage detail modal */}
      <AnimatePresence>
        {selectedStage && (
          <motion.div
            className="ng-journey-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelectedStage(null)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="ng-journey-modal-title"
              className="ng-journey-modal"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.22 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="ng-journey-modal-bar" aria-hidden="true" />
              <div className="ng-journey-modal-glow" aria-hidden="true" />

              <button
                type="button"
                onClick={() => setSelectedStage(null)}
                className="ng-journey-modal-close"
                aria-label="Close stage details"
              >
                <X className="ng-journey-close-icon" />
              </button>

              <div className="ng-journey-modal-body">
                <div className="ng-journey-modal-content">
                  <span className="ng-journey-modal-eyebrow">
                    <span className="ng-journey-modal-eyebrow-dot" aria-hidden="true" />
                    {selectedStage.eyebrow}
                  </span>

                  <h3 id="ng-journey-modal-title" className="ng-journey-modal-title">
                    {selectedStage.title}
                  </h3>
                  <p className="ng-journey-modal-detail">{selectedStage.detail}</p>

                  <div className="ng-journey-modal-cols">
                    <div>
                      <h4 className="ng-journey-modal-sub">Focus Areas</h4>
                      <div className="ng-journey-chips">
                        {selectedStage.highlights.map((item) => (
                          <span key={item} className="ng-journey-chip">
                            {item}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div>
                      <h4 className="ng-journey-modal-sub">Quality Standards</h4>
                      <ul className="ng-journey-list">
                        {selectedStage.standards.map((std) => (
                          <li key={std}>{std}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>

                <div className="ng-journey-modal-media-panel">
                  <div className="ng-journey-modal-media">
                    <Image
                      src={selectedStage.image}
                      alt={selectedStage.imageAlt}
                      fill
                      sizes="(max-width: 768px) 100vw, 380px"
                      className="ng-journey-modal-img"
                    />
                    <span className="ng-journey-step-chip">{selectedStage.step}</span>
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
