// Lucide "text-quote" (https://lucide.dev/icons/text-quote), animated by hand in the style of Lucide Animated.
import type { Variants } from "motion/react";
import { motion, useAnimation } from "motion/react";
import { forwardRef, useCallback, useImperativeHandle, useRef } from "react";

import { cn } from "../../lib/cn";
import type { AnimatedIconHandle, AnimatedIconProps } from "./types";

const BAR_VARIANTS: Variants = {
  normal: { scaleY: 1 },
  animate: { scaleY: [0.4, 1], transition: { duration: 0.28, ease: "easeOut" } },
};

const LINE_VARIANTS: Variants = {
  normal: { pathLength: 1, opacity: 1 },
  animate: (row: number) => ({
    pathLength: [0, 1],
    opacity: [0.2, 1],
    transition: { delay: 0.08 * row, duration: 0.24 },
  }),
};

const TextQuoteIcon = forwardRef<AnimatedIconHandle, AnimatedIconProps>(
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
          <path d="M17 5H3" />
          <motion.path
            animate={controls}
            d="M3 12v7"
            style={{ originY: "12px" }}
            variants={BAR_VARIANTS}
          />
          <motion.path animate={controls} custom={0} d="M8 12h13" variants={LINE_VARIANTS} />
          <motion.path animate={controls} custom={1} d="M8 19h13" variants={LINE_VARIANTS} />
        </svg>
      </span>
    );
  },
);

TextQuoteIcon.displayName = "TextQuoteIcon";

export { TextQuoteIcon };
