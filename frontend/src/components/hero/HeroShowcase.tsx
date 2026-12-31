"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useScroll,
  useSpring,
  useTransform,
} from "framer-motion";
import { Wheat } from "lucide-react";

const SHOWCASE_SLIDES = [
  {
    src: "/images/938bda32-305c-4b03-b06e-d1587b568386.jpg",
    alt: "Nutrigram Whole Wheat Flour Natural Pantry pouch surrounded by golden wheat stalks",
  },
  {
    src: "/images/Gemini_Generated_Image.png",
    alt: "Nutrigram Natural Pantry Whole Wheat Flour pouch with wooden bowl of flour",
  },
  {
    src: "/images/magnific_exceptionally-premium_N2gOeur6D9.png",
    alt: "Nutrigram Natural Pantry Whole Wheat Flour pouch on dark green stone podium",
  },
];

const SLIDE_INTERVAL_MS = 4200;

export function HeroShowcase() {
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start start", "end start"],
  });
  const parallaxY = useTransform(scrollYProgress, [0, 1], [0, -24]);

  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const springConfig = { stiffness: 170, damping: 24, mass: 0.6 };
  const rotateX = useSpring(
    useTransform(mouseY, [-0.5, 0.5], [3.5, -3.5]),
    springConfig
  );
  const rotateY = useSpring(
    useTransform(mouseX, [-0.5, 0.5], [-4.5, 4.5]),
    springConfig
  );
  const sheenX = useSpring(
    useTransform(mouseX, [-0.5, 0.5], [18, 82]),
    springConfig
  );
  const sheenY = useSpring(
    useTransform(mouseY, [-0.5, 0.5], [14, 72]),
    springConfig
  );
  const dynamicSheen = useMotionTemplate`radial-gradient(circle 280px at ${sheenX}% ${sheenY}%, rgba(255, 250, 232, 0.22) 0%, rgba(242, 193, 78, 0.06) 42%, rgba(255, 255, 255, 0) 72%)`;

  // Auto-cycle product images inside the arched frame
  useEffect(() => {
    if (isPaused) return;
    const timer = window.setInterval(() => {
      setActiveSlideIndex((prev) => (prev + 1) % SHOWCASE_SLIDES.length);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isPaused]);

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse") return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    mouseX.set(x);
    mouseY.set(y);
  }

  function handlePointerLeave() {
    mouseX.set(0);
    mouseY.set(0);
  }

  return (
    <motion.div
      ref={containerRef}
      className="ng-showcase-wrap"
      initial={{ opacity: 0, y: 24, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1], delay: 0.12 }}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      style={{ perspective: 1100 }}
    >
      <div className="ng-showcase-ambient-glow" aria-hidden="true" />
      <div className="ng-showcase-floor-shadow" aria-hidden="true" />
      <div className="ng-showcase-halo" aria-hidden="true" />

      {/* Rotating circular botanical harvest seal */}
      <motion.div
        className="ng-seal-wrap"
        aria-hidden="true"
        initial={{ opacity: 0, scale: 0.7 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.55, delay: 0.35, ease: [0.22, 1, 0.36, 1] }}
      >
        <svg className="ng-seal-spinner" viewBox="0 0 120 120">
          <defs>
            <path
              id="ng-seal-circle"
              d="M 60, 60 m -42, 0 a 42,42 0 1,1 84,0 a 42,42 0 1,1 -84,0"
            />
          </defs>
          <text
            fill="#1C2A20"
            fontSize="9.5"
            fontWeight="700"
            letterSpacing="2.4"
          >
            <textPath href="#ng-seal-circle">
              FRESH HARVEST • PURE INGREDIENTS •
            </textPath>
          </text>
        </svg>
        <span className="ng-seal-center">
          <Wheat size={18} strokeWidth={2.2} />
        </span>
      </motion.div>

      <motion.div
        className="ng-showcase-arch-frame"
        style={{
          rotateX,
          rotateY,
          y: parallaxY,
          transformStyle: "preserve-3d",
        }}
      >
        {SHOWCASE_SLIDES.map((slide, idx) => {
          const isActive = idx === activeSlideIndex;
          return (
            <motion.div
              key={slide.src}
              style={{
                position: "absolute",
                inset: 0,
                zIndex: isActive ? 1 : 0,
                pointerEvents: "none",
              }}
              initial={false}
              animate={{
                opacity: isActive ? 1 : 0,
                scale: isActive ? 1.04 : 1.075,
              }}
              transition={{
                opacity: {
                  duration: 1.8,
                  ease: [0.4, 0, 0.2, 1],
                },
                scale: {
                  duration: 4.2,
                  ease: "easeOut",
                },
              }}
            >
              <Image
                src={slide.src}
                alt={slide.alt}
                fill
                sizes="(max-width: 768px) 92vw, 540px"
                className="ng-showcase-photo"
                priority
              />
            </motion.div>
          );
        })}

        <div className="ng-showcase-vignette" aria-hidden="true" />
        <motion.div
          className="ng-showcase-glass-sheen"
          style={{ backgroundImage: dynamicSheen }}
          aria-hidden="true"
        />
      </motion.div>
    </motion.div>
  );
}
