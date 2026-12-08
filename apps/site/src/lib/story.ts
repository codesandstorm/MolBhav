/**
 * The story paragraph: its words brighten as the visitor scrolls through it (owner decision,
 * 2026-12-09). The brightening is a colour step from the muted text colour (8.1:1 on the page)
 * to the text colour, one word at a time and never an opacity fade, so every word passes AA
 * in every frame. Without JavaScript or under reduced motion every word is simply bright.
 */
import { clamp01, watchProgress } from './scroll-progress.ts';

/** 0 when the paragraph's top is at 85 % of the viewport, 1 when its bottom reaches 45 %. */
export const litShare = (top: number, height: number, vh: number) =>
  clamp01((vh * 0.85 - top) / Math.max(height + vh * 0.4, 1));

export const startStory = (root: HTMLElement) => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  const words = [...root.querySelectorAll<HTMLElement>('.w')];
  if (words.length === 0) return () => {};
  root.dataset.motion = 'on';
  let lit = 0;
  const show = (n: number) => {
    for (let i = Math.min(lit, n); i < Math.max(lit, n); i++)
      words[i]!.classList.toggle('is-lit', i < n);
    lit = n;
  };
  let unwatch: (() => void) | null = null;
  const io = new IntersectionObserver(([e]) => {
    if (e?.isIntersecting && !unwatch)
      unwatch = watchProgress(() => {
        const r = root.getBoundingClientRect();
        return Math.round(litShare(r.top, r.height, innerHeight) * words.length);
      }, show);
    else if (!e?.isIntersecting && unwatch) {
      unwatch();
      unwatch = null;
    }
  });
  io.observe(root);
  // keyboard and find-in-page: anything focused or searched inside shows the whole paragraph
  root.addEventListener('focusin', () => show(words.length));
  return () => {
    io.disconnect();
    unwatch?.();
  };
};
