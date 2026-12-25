// Lucide "spline" with smaller ends, animated by hand: the curve draws itself.
import type { Variants } from "motion/react";
import { motion, useAnimation } from "motion/react";
import { forwardRef, useImperativeHandle, useRef } from "react";

import { cn } from "../../lib/cn";
import type { AnimatedIconHandle, AnimatedIconProps } from "./types";

const LINE_VARIANTS: Variants = {
  normal: { pathLength: 1 },
  animate: { pathLength: [0.2, 1], transition: { duration: 0.4, ease: "easeOut" } },
};

const LineCurvedIcon = forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  ({ onMouseEnter, onMouseLeave, className, size = 28, ...props }, ref) => {
    const controls = useAnimation();
    const isControlledRef = useRef(false);

    useImperativeHandle(ref, () => {
      isControlledRef.current = true;

      return {
        startAnimation: () => controls.start("animate"),
        stopAnimation: () => controls.start("normal"),
      };
    });

    return (
      <span
        className={cn("inline-flex shrink-0", className)}
        onMouseEnter={(e) => {
          if (isControlledRef.current) onMouseEnter?.(e);
          else controls.start("animate");
        }}
        onMouseLeave={(e) => {
          if (isControlledRef.current) onMouseLeave?.(e);
          else controls.start("normal");
        }}
        {...props}
      >
        <svg
          fill="none"
          height={size}
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
          viewBox="0 0 24 24"
          width={size}
          xmlns="http://www.w3.org/2000/svg"
        >
          <circle cx="4.5" cy="19.5" r="2" />
          <circle cx="19.5" cy="4.5" r="2" />
          <motion.path animate={controls} d="M4.5 17.5A13 13 0 0 1 17.5 4.5" variants={LINE_VARIANTS} />
        </svg>
      </span>
    );
  }
);

LineCurvedIcon.displayName = "LineCurvedIcon";

export { LineCurvedIcon };
