// An arrow leaving a node, drawn by hand because neither icon library has one.
import type { Variants } from "motion/react";
import { motion, useAnimation } from "motion/react";
import { forwardRef, useImperativeHandle, useRef } from "react";

import { cn } from "../../lib/cn";
import type { AnimatedIconHandle, AnimatedIconProps } from "./types";

const LINE_VARIANTS: Variants = {
  normal: { pathLength: 1, transition: { duration: 0.2 } },
  animate: { pathLength: [0.05, 1], transition: { duration: 0.45, ease: "easeOut" } },
};

const HEAD_VARIANTS: Variants = {
  normal: { translateX: 0, translateY: 0 },
  animate: { translateX: [-9, 0], translateY: [9, 0], transition: { duration: 0.45, ease: "easeOut" } },
};

const DrawArrowIcon = forwardRef<AnimatedIconHandle, AnimatedIconProps>(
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
          <rect x="3" y="15" width="6" height="6" rx="1.5" />
          <motion.path animate={controls} d="M10 14 19.5 4.5" strokeWidth="3" variants={LINE_VARIANTS} />
          <motion.path animate={controls} d="M12.5 4H20v7.5" strokeWidth="3" variants={HEAD_VARIANTS} />
        </svg>
      </span>
    );
  }
);

DrawArrowIcon.displayName = "DrawArrowIcon";

export { DrawArrowIcon };
