"use client";

import React, { useRef } from "react";
import { Sparkles } from "lucide-react";
import { LiquidMetalButton } from "@/components/ui/liquid-metal-button";
import { NutrigramMascot } from "@/components/cta/NutrigramMascot";

export function FinalCTASection() {
  const sectionRef = useRef<HTMLElement | null>(null);

  return (
    <section
      ref={sectionRef}
      id="final-cta"
      aria-labelledby="ng-final-cta-heading"
      className="ng-final-cta-section"
    >
      <div className="ng-final-cta-inner">
        <div className="ng-final-cta-card">
          <div className="ng-final-cta-grid">
            <div className="ng-final-cta-mascot-col">
              <NutrigramMascot containerRef={sectionRef} />
            </div>

            <div className="ng-final-cta-copy-col">
              <span className="ng-final-cta-eyebrow">
                <Sparkles className="ng-final-cta-eyebrow-icon" aria-hidden="true" />
                <span>NUTRIGRAM PANTRY</span>
              </span>
              <h2 id="ng-final-cta-heading" className="ng-final-cta-heading">
                <span className="ng-final-cta-heading-gradient">
                  Bring Goodness
                </span>{" "}
                <span className="ng-final-cta-heading-accent">Home.</span>
              </h2>
              <p className="ng-final-cta-sub">
                Explore thoughtfully selected everyday pantry essentials and
                find something good for your kitchen.
              </p>
              <div className="ng-final-cta-actions">
                <LiquidMetalButton
                  label="Explore Our Collection"
                  href="/store"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
