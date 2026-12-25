// A dotted line, drawn by hand because neither icon library has one.
import type { Variants } from "motion/react";
import { motion, useAnimation } from "motion/react";
import { forwardRef, useImperativeHandle, useRef } from "react";

import { cn } from "../../lib/cn";
import type { AnimatedIconHandle, AnimatedIconProps } from "./types";

const DOT_VARIANTS: Variants = {
  normal: { opacity: 1 },
  animate: (i: number) => ({ opacity: [0.2, 1], transition: { duration: 0.3, delay: i * 0.08 } }),
};

const LineDottedIcon = forwardRef<AnimatedIconHandle, AnimatedIconProps>(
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
          {[3.5, 9.2, 14.8, 20.5].map((x, i) => (
            <motion.circle key={x} animate={controls} custom={i} cx={x} cy="12" r="1.7" fill="currentColor" stroke="none" variants={DOT_VARIANTS} />
          ))}
        </svg>
      </span>
    );
  }
);

LineDottedIcon.displayName = "LineDottedIcon";

export { LineDottedIcon };
