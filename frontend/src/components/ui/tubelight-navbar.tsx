"use client";

import React, { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { clsx } from "clsx";

export interface TubelightNavItem {
  name: string;
  url: string;
  icon: LucideIcon;
  tone?: "gold" | "forest";
}

interface TubelightNavProps {
  items: readonly TubelightNavItem[];
  className?: string;
}

export function TubelightNav({ items, className }: TubelightNavProps) {
  const prefersReducedMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState(items[0]?.name ?? "");

  useEffect(() => {
    const updateActiveFromScroll = () => {
      const vh = window.innerHeight || 800;
      const docHeight = document.documentElement.scrollHeight;

      if (window.scrollY < 100) {
        const first = items[0]?.name;
        if (first) {
          setActiveTab((prev) => (prev === first ? prev : first));
        }
        return;
      }

      // If near the bottom or footer is well in view, highlight the last (Footer) item
      const footerItem = items[items.length - 1];
      const footerEl = footerItem?.url.startsWith("#")
        ? document.getElementById(footerItem.url.slice(1))
        : null;
      if (
        footerEl &&
        (window.scrollY + vh >= docHeight - 40 ||
          footerEl.getBoundingClientRect().top <= vh * 0.62)
      ) {
        setActiveTab((prev) =>
          prev === footerItem.name ? prev : footerItem.name
        );
        return;
      }

      // Pick the furthest-down section whose top has crossed the upper-middle focal line
      const triggerY = vh * 0.42;
      let matched = items[0]?.name ?? "";
      for (const item of items) {
        if (!item.url.startsWith("#")) {
          continue;
        }
        const el = document.getElementById(item.url.slice(1));
        if (!el) {
          continue;
        }
        if (el.getBoundingClientRect().top <= triggerY) {
          matched = item.name;
        }
      }

      setActiveTab((prev) => (prev === matched ? prev : matched));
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
  }, [items]);

  return (
    <ul className={clsx("ng-tubelight-list", className)}>
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = activeTab === item.name;

        return (
          <li key={item.name}>
            <a
              href={item.url}
              onClick={() => setActiveTab(item.name)}
              className={clsx(
                "ng-tubelight-link",
                isActive && "ng-tubelight-link-active"
              )}
              aria-current={isActive ? "location" : undefined}
            >
              <Icon
                size={14}
                strokeWidth={2}
                className={clsx(
                  "ng-nav-link-icon",
                  item.tone === "gold"
                    ? "ng-nav-link-icon--gold"
                    : "ng-nav-link-icon--forest"
                )}
                aria-hidden="true"
              />
              <span>{item.name}</span>

              {isActive && (
                <motion.span
                  layoutId="ng-tubelight-lamp"
                  className="ng-tubelight-lamp"
                  initial={false}
                  transition={
                    prefersReducedMotion
                      ? { duration: 0 }
                      : { type: "spring", stiffness: 320, damping: 28 }
                  }
                  aria-hidden="true"
                >
                  <span className="ng-tubelight-bar">
                    <span className="ng-tubelight-glow-lg" />
                    <span className="ng-tubelight-glow-md" />
                    <span className="ng-tubelight-glow-sm" />
                  </span>
                </motion.span>
              )}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

