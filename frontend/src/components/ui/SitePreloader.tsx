"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import StrokeInterlockLogoPreloader from "@/components/ui/stroke-interlock-logo-preloader";

export function SitePreloader() {
  const pathname = usePathname();
  const [visible, setVisible] = React.useState(() => pathname === "/");

  const handleComplete = React.useCallback(() => {
    window.setTimeout(() => {
      setVisible(false);
    }, 550);
  }, []);

  if (pathname !== "/" && visible) {
    return null;
  }

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="nutrigram-preloader"
          initial={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 1.03, filter: "blur(6px)" }}
          transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            pointerEvents: "none",
          }}
        >
          <StrokeInterlockLogoPreloader
            word="NUTRI"
            accent="GRAM"
            height="100dvh"
            duration={5.2}
            loop={false}
            blue="#F2C14E"
            navy="#26432F"
            pale="#F2F4EC"
            onComplete={handleComplete}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
