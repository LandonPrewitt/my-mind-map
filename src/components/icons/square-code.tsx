// Lucide "square-code" (https://lucide.dev/icons/square-code), animated by hand in the style of Lucide Animated.
import type { Variants } from "motion/react";
import { motion, useAnimation } from "motion/react";
import { forwardRef, useCallback, useImperativeHandle, useRef } from "react";

import { cn } from "../../lib/cn";
import type { AnimatedIconHandle, AnimatedIconProps } from "./types";

const LEFT_VARIANTS: Variants = {
  normal: { x: 0 },
  animate: { x: [0, -1.5, 0], transition: { duration: 0.35, ease: "easeInOut" } },
};

const RIGHT_VARIANTS: Variants = {
  normal: { x: 0 },
  animate: { x: [0, 1.5, 0], transition: { duration: 0.35, ease: "easeInOut" } },
};

const SquareCodeIcon = forwardRef<AnimatedIconHandle, AnimatedIconProps>(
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

    const handleMouseEnter = useCallback(
      (e: React.MouseEvent<HTMLSpanElement>) => {
        if (isControlledRef.current) onMouseEnter?.(e);
        else controls.start("animate");
      },
      [controls, onMouseEnter],
    );

    const handleMouseLeave = useCallback(
      (e: React.MouseEvent<HTMLSpanElement>) => {
        if (isControlledRef.current) onMouseLeave?.(e);
        else controls.start("normal");
      },
      [controls, onMouseLeave],
    );

    return (
      <span
        className={cn("inline-flex shrink-0", className)}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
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
          <rect height="18" rx="2" width="18" x="3" y="3" />
          <motion.path animate={controls} d="m10 9-3 3 3 3" variants={LEFT_VARIANTS} />
          <motion.path animate={controls} d="m14 15 3-3-3-3" variants={RIGHT_VARIANTS} />
        </svg>
      </span>
    );
  },
);

SquareCodeIcon.displayName = "SquareCodeIcon";

export { SquareCodeIcon };
