/**
 * The hero's phones (docs/design/VISUAL_DIRECTION.md §4.2): scroll parallax through one custom
 * property, --p (0 at the top, 1 when the phones have scrolled away), which the CSS turns into
 * each phone's drift and turn. The idle float is a CSS animation, paused off screen. Nothing
 * runs under reduced motion: the composed layout is the design.
 */
import { clamp01, watchProgress } from './scroll-progress.ts';

/** 0 while the phones' top is at or below the viewport top, 1 once they have fully left it. */
export const parallaxOf = (top: number, height: number) =>
  height <= 0 ? 0 : clamp01(-top / height);

export const startHeroPhones = (root: HTMLElement) => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  let unwatch: (() => void) | null = null;
  const io = new IntersectionObserver(([e]) => {
    const on = Boolean(e?.isIntersecting);
    root.classList.toggle('is-off', !on);
    if (on && !unwatch)
      unwatch = watchProgress(
        () => {
          const r = root.getBoundingClientRect();
          return Math.round(parallaxOf(r.top, r.height) * 1000) / 1000;
        },
        (p) => root.style.setProperty('--p', String(p)),
      );
    else if (!on && unwatch) {
      unwatch();
      unwatch = null;
    }
  });
  io.observe(root);
  return () => {
    io.disconnect();
    unwatch?.();
  };
};
