"use client";

import * as React from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { clsx } from "clsx";

export type ServiceCardVariant = "default" | "forest" | "gold" | "sage";

export interface ServiceCardProps {
  eyebrow?: string;
  title: string;
  description: string;
  href?: string;
  ctaLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  decor?: React.ReactNode;
  variant?: ServiceCardVariant;
  interactive?: boolean;
  className?: string;
}

const VARIANT_CLASS: Record<ServiceCardVariant, string> = {
  default: "ng-service-card-default",
  forest: "ng-service-card-forest",
  gold: "ng-service-card-gold",
  sage: "ng-service-card-sage",
};

export const ServiceCard = React.forwardRef<HTMLDivElement, ServiceCardProps>(
  (
    {
      className,
      variant = "default",
      eyebrow,
      title,
      description,
      href = "#featured-products",
      ctaLabel = "EXPLORE",
      icon: Icon,
      decor,
      interactive = true,
      ...props
    },
    ref
  ) => {
    const prefersReducedMotion = useReducedMotion();

    if (!interactive) {
      return (
        <div
          ref={ref}
          className={clsx("ng-service-card", VARIANT_CLASS[variant], className)}
          {...props}
        >
          <div className="ng-service-card-content">
            {eyebrow && (
              <div className="ng-why-card-top">
                <span className="ng-why-card-pill">
                  <span className="ng-why-card-dot" aria-hidden="true" />
                  {eyebrow}
                </span>
                <span className="ng-why-card-icon-wrap" aria-hidden="true">
                  <Icon className="ng-why-card-icon" />
                </span>
              </div>
            )}

            <div className="ng-why-card-body">
              <h3 className="ng-why-card-title">{title}</h3>
              <p className="ng-why-card-desc">{description}</p>
            </div>

            <span className="ng-service-card-link">
              <span>{ctaLabel}</span>
              <span className="ng-service-card-arrow-wrap">
                <ArrowRight className="ng-service-card-arrow" aria-hidden="true" />
              </span>
            </span>
          </div>

          <div className="ng-service-card-decor" aria-hidden="true">
            {decor ?? <Icon className="ng-service-card-decor-icon" />}
          </div>
        </div>
      );
    }

    const cardAnimation = prefersReducedMotion
      ? undefined
      : {
          rest: { y: 0 },
          hover: {
            y: -3,
            transition: { duration: 0.22, ease: "easeOut" as const },
          },
        };

    const topIconAnimation = prefersReducedMotion
      ? undefined
      : {
          rest: { scale: 1, rotate: 0 },
          hover: {
            scale: 1.14,
            rotate: -8,
            transition: { type: "spring" as const, stiffness: 340, damping: 18 },
          },
        };

    const decorAnimation = prefersReducedMotion
      ? undefined
      : {
          rest: {
            scale: 0.92,
            y: 10,
            x: 6,
            rotate: -5,
            opacity: 0.9,
          },
          hover: {
            scale: 1.18,
            y: -14,
            x: -8,
            rotate: 6,
            opacity: 1,
            transition: { type: "spring" as const, stiffness: 300, damping: 16 },
          },
        };

    const arrowAnimation = prefersReducedMotion
      ? undefined
      : {
          rest: { x: 0 },
          hover: {
            x: 4,
            transition: {
              duration: 0.2,
              ease: "easeOut" as const,
            },
          },
        };

    return (
      <motion.div
        ref={ref}
        className={clsx("ng-service-card", VARIANT_CLASS[variant], className)}
        variants={cardAnimation}
        initial="rest"
        animate="rest"
        whileHover={prefersReducedMotion ? undefined : "hover"}
        {...props}
      >
        <div className="ng-service-card-content">
          {eyebrow && (
            <div className="ng-why-card-top">
              <span className="ng-why-card-pill">
                <span className="ng-why-card-dot" aria-hidden="true" />
                {eyebrow}
              </span>
              <motion.span
                className="ng-why-card-icon-wrap"
                variants={topIconAnimation}
                aria-hidden="true"
              >
                <Icon className="ng-why-card-icon" />
              </motion.span>
            </div>
          )}

          <div className="ng-why-card-body">
            <h3 className="ng-why-card-title">{title}</h3>
            <p className="ng-why-card-desc">{description}</p>
          </div>

          {href.startsWith("/") ? (
            <Link
              href={href}
              aria-label={`${ctaLabel} ${title}`}
              className="ng-service-card-link"
            >
              <span>{ctaLabel}</span>
              <motion.span className="ng-service-card-arrow-wrap" variants={arrowAnimation}>
                <ArrowRight className="ng-service-card-arrow" aria-hidden="true" />
              </motion.span>
            </Link>
          ) : (
            <a
              href={href}
              aria-label={`${ctaLabel} ${title}`}
              className="ng-service-card-link"
            >
              <span>{ctaLabel}</span>
              <motion.span className="ng-service-card-arrow-wrap" variants={arrowAnimation}>
                <ArrowRight className="ng-service-card-arrow" aria-hidden="true" />
              </motion.span>
            </a>
          )}
        </div>

        {/* Colorful decorative illustration that pops up on card hover */}
        <motion.div
          className="ng-service-card-decor"
          variants={decorAnimation}
          aria-hidden="true"
        >
          {decor ?? <Icon className="ng-service-card-decor-icon" />}
        </motion.div>
      </motion.div>
    );
  }
);

ServiceCard.displayName = "ServiceCard";
