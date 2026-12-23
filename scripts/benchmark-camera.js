// Run in a fresh demo tab with playwright-cli run-code --filename=scripts/benchmark-camera.js
async page => {
  await page.locator("[data-concept]").first().waitFor();
  await page.waitForTimeout(800);
  return page.evaluate(async () => {
    const svg = document.querySelector('svg[aria-label="Interactive mind map"]');
    const world = svg.querySelector("g[transform]");
    const updates = [], intervals = [];
    const frame = () => new Promise(requestAnimationFrame);
    const initial = world.getScreenCTM();
    let previous = performance.now();
    for (let i = 0; i < 66; i++) {
      await frame();
      const start = performance.now();
      if (i >= 6) intervals.push(start - previous);
      previous = start;
      await new Promise((resolve, reject) => {
        const observer = new MutationObserver(() => {
          observer.disconnect();
          clearTimeout(timer);
          resolve();
        });
        // The original renderer changes the group. The fast path moves the SVG.
        observer.observe(world, { attributeFilter: ["transform"] });
        observer.observe(svg, { attributeFilter: ["style"] });
        const timer = setTimeout(() => {
          observer.disconnect();
          reject(new Error("No camera update within one second"));
        }, 1000);
        svg.dispatchEvent(new WheelEvent("wheel", {
          bubbles: true, cancelable: true, ctrlKey: true, clientX: 400, clientY: 400, deltaY: i % 2 ? 10 : -10,
        }));
      });
      if (i >= 6) updates.push(performance.now() - start);
    }
    await new Promise(resolve => setTimeout(resolve, 250));
    const final = world.getScreenCTM();
    if (["a", "d", "e", "f"].some(key => Math.abs(initial[key] - final[key]) > 0.01)) {
      throw new Error("Zoom drift after alternating wheel events");
    }
    function stats(values) {
      values.sort((a, b) => a - b);
      return { median: values[30], p95: values[56] };
    }
    return { wheelToTransformMs: stats(updates), frameIntervalMs: stats(intervals) };
  });
}
