/** Higher is snappier. One wheel notch takes about 300 ms to settle. */
const STIFFNESS = 16;

/**
 * Moves the zoom toward its target by one frame. It speeds up from rest, goes faster the
 * more zoom is still waiting, and slows to a stop without overshooting. Zoom is handled as
 * a logarithm so that every step looks equally large at any zoom level.
 */
export function easeZoom(k: number, target: number, speed: number, seconds: number) {
  // The exact solution for a critically damped spring, so the frame rate doesn't matter.
  const distance = Math.log(k / target);
  const push = speed + STIFFNESS * distance;
  const fade = Math.exp(-STIFFNESS * seconds);
  const left = (distance + push * seconds) * fade;
  const nextSpeed = (speed - STIFFNESS * push * seconds) * fade;
  if (Math.abs(left) < 0.0005 && Math.abs(nextSpeed) < 0.01) return { k: target, speed: 0, done: true };
  return { k: target * Math.exp(left), speed: nextSpeed, done: false };
}
