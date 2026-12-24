type Wheel = Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode" | "timeStamp"> & { wheelDeltaY?: number };

/** Scroll events closer together than this belong to the same movement. */
const PAUSE_MS = 200;
/** The smallest step of a mouse wheel, where a full notch is 120. Trackpads start with smaller ones. */
const SMALLEST_WHEEL_STEP = 15;

/**
 * Tells two-finger trackpad scrolling, which moves the map, from a mouse wheel, which
 * zooms it. Browsers don't say which device was used, so this looks at how the movement
 * starts and keeps that answer until the scrolling pauses. When unsure it picks the wheel.
 */
export function createScrollDetector() {
  let last = -Infinity;
  let trackpad = false;
  return (e: Wheel): "wheel" | "trackpad" => {
    if (e.timeStamp - last > PAUSE_MS) {
      const step = Math.abs(e.wheelDeltaY || e.deltaY * 1.2);
      trackpad = e.deltaMode === 0 && step < SMALLEST_WHEEL_STEP;
    }
    // A wheel only turns up and down. Sideways movement, including Shift + wheel, moves the map.
    if (e.deltaX) trackpad = true;
    last = e.timeStamp;
    return trackpad ? "trackpad" : "wheel";
  };
}
