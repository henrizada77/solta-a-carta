/**
 * Tiny quality watchdog: measures real frame rate once and, when the machine
 * cannot keep up (or reports very few cores), switches the UI to a cheaper
 * mode (body.perf-low) that drops glows, lamp blobs and idle animations.
 */

let started = false;
let lowQuality = false;

export function isLowQuality(): boolean {
  return lowQuality;
}

function enableLowQuality(): void {
  lowQuality = true;
  document.body.classList.add('perf-low');
}

export function initQualityMonitor(): void {
  if (started || typeof window === 'undefined') return;
  started = true;

  const cores = navigator.hardwareConcurrency ?? 8;
  if (cores <= 4) {
    enableLowQuality();
  }

  let frames = 0;
  let start = performance.now();
  const sample = (now: number) => {
    frames++;
    const span = now - start;
    if (span >= 1600) {
      const fps = (frames * 1000) / span;
      if (fps < 42) enableLowQuality();
      return;
    }
    window.requestAnimationFrame(sample);
  };
  window.requestAnimationFrame(sample);

  // Re-check after tab switches (throttled tabs report bogus FPS, so reset).
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    frames = 0;
    start = performance.now();
    window.requestAnimationFrame(sample);
  });
}
