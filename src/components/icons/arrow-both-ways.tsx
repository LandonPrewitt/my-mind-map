// Lucide "move-horizontal", animated by hand to match arrow-right.
import type { Variants } from "motion/react";
import { motion, useAnimation } from "motion/react";
import { forwardRef, useImperativeHandle, useRef } from "react";

import { cn } from "../../lib/cn";
import type { AnimatedIconHandle, AnimatedIconProps } from "./types";

const LEFT_VARIANTS: Variants = {
  normal: { translateX: 0 },
  animate: { translateX: [0, 3, 0], transition: { duration: 0.4 } },
};

const RIGHT_VARIANTS: Variants = {
  normal: { translateX: 0 },
  animate: { translateX: [0, -3, 0], transition: { duration: 0.4 } },
};

const ArrowBothWaysIcon = forwardRef<AnimatedIconHandle, AnimatedIconProps>(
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
          <path d="M4 12h16" />
          <motion.path animate={controls} d="m8 7-5 5 5 5" variants={LEFT_VARIANTS} />
          <motion.path animate={controls} d="m16 7 5 5-5 5" variants={RIGHT_VARIANTS} />
        </svg>
      </span>
    );
  }
);

ArrowBothWaysIcon.displayName = "ArrowBothWaysIcon";

export { ArrowBothWaysIcon };
