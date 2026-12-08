/**
 * The hero's background layer, behind the phones (docs/design/DESIGN.md §5.1).
 * - With the owner's video (public/media/hero.mp4 and hero-poster.webp; the page renders the
 *   <video> only when both exist): the poster shows first; the video loads and plays only after
 *   the page's load event, never under reduced motion or Save-Data, and pauses off screen.
 * - Without it: a slow drift of fine dust on a canvas, in the text colour at low alpha (gold is
 *   reserved for money and the floor line), with the same rules.
 * Neither is ever the largest paint: both start after load, and the CSS keeps them behind and
 * smaller than the headline block.
 */
import { wantsSaveData } from './fps-guard.ts';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || wantsSaveData();

/** Runs `on(visible)` as the element enters and leaves the viewport, and as the tab hides. */
const whenVisible = (el: Element, on: (visible: boolean) => void) => {
  let seen = false;
  const io = new IntersectionObserver(([e]) => {
    seen = Boolean(e?.isIntersecting);
    on(seen && !document.hidden);
  });
  io.observe(el);
  document.addEventListener('visibilitychange', () => on(seen && !document.hidden));
};

const afterLoad = (fn: () => void) =>
  document.readyState === 'complete' ? fn() : addEventListener('load', fn, { once: true });

export const startVideo = (v: HTMLVideoElement) => {
  // reduced motion or Save-Data: no video at all (the CSS gradient behind it stays)
  if (calm()) {
    v.hidden = true;
    return;
  }
  afterLoad(() => {
    v.preload = 'auto';
    whenVisible(v, (on) => (on ? void v.play().catch(() => {}) : v.pause()));
  });
};

/** One mote: position and speed in CSS px, size and alpha. */
interface Mote {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  a: number;
}

export const startDust = (c: HTMLCanvasElement, count = 34) => {
  if (calm()) return;
  const g = c.getContext('2d');
  if (!g) return;
  afterLoad(() => {
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    let w = 0;
    let h = 0;
    const size = () => {
      w = c.clientWidth;
      h = c.clientHeight;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = getComputedStyle(c).color;
    };
    size();
    new ResizeObserver(size).observe(c);
    // a fixed seed, so every visitor sees the same field
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const motes: Mote[] = Array.from({ length: count }, () => ({
      x: rnd() * w,
      y: rnd() * h,
      r: 0.6 + rnd() * 1.4,
      vx: (rnd() - 0.5) * 6,
      vy: -(3 + rnd() * 9),
      a: 0.15 + rnd() * 0.35,
    }));
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0);
      last = now;
      g.clearRect(0, 0, w, h);
      for (const m of motes) {
        m.x = (m.x + m.vx * dt + w) % w;
        m.y += m.vy * dt;
        if (m.y < -4) m.y = h + 4;
        g.globalAlpha = m.a;
        g.beginPath();
        g.arc(m.x, m.y, m.r, 0, 6.2832);
        g.fill();
      }
      frame = requestAnimationFrame(tick);
    };
    whenVisible(c, (on) => {
      if (on && !frame) frame = requestAnimationFrame(tick);
      else if (!on && frame) {
        cancelAnimationFrame(frame);
        frame = 0;
        last = 0;
      }
    });
  });
};
