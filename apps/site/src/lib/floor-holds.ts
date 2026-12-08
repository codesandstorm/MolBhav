/**
 * THE FLOOR HOLDS, in the page (docs/design/VISUAL_DIRECTION.md §4.3). The markup is the final,
 * static state; this only adds motion when it is allowed. Scrolling stays native: scroll
 * progress is read at most once per frame, and each card gets one transform through the CSSOM
 * (allowed by the CSP; no style attributes in the markup).
 */
import { createFpsGuard } from './fps-guard.ts';
import { body, step, tiltOf, type Body, type Mode } from './floor-physics.ts';
import { progressFrom, watchProgress } from './scroll-progress.ts';

/** Scroll beats: the line draws by 0.15; offers fall from 0.15 to 0.6; rungs light after. */
export const DRAW_END = 0.15;
export const releaseAt = (i: number, n: number) => 0.18 + (0.36 * i) / Math.max(1, n - 1);
export const LIGHT_AT = { target: 0.62, opening: 0.74 } as const;

export const startFloorHolds = (root: HTMLElement) => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  const line = root.querySelector<HTMLElement>('[data-floor-line]');
  const cards = [...root.querySelectorAll<HTMLElement>('[data-offer]')];
  const rungs = [...root.querySelectorAll<HTMLElement>('[data-rung]')];
  if (!line || cards.length === 0) return () => {};
  root.dataset.motion = 'on';

  // start: well above the stage's top edge, measured once (and on resize)
  let start = 0;
  const measure = () => {
    start = -(line.offsetTop + 120);
  };
  measure();
  let bodies: Body[] = cards.map(() => body(start));
  let modes: Mode[] = cards.map(() => 'rise');
  const write = (i: number) => {
    const b = bodies[i]!;
    const card = cards[i]!;
    // the tilt eases out as the card comes to rest on the line
    const tilt = tiltOf(i) * (b.y === 0 && b.rest ? 0.25 : 1);
    card.style.transform = `translate3d(0, ${b.y.toFixed(1)}px, 0) rotate(${tilt}deg)`;
    card.classList.toggle('is-down', b.y === 0 && b.rest);
  };
  cards.forEach((_, i) => write(i));

  let frame = 0;
  let last = 0;
  const guard = createFpsGuard();
  const settleAll = () => {
    bodies = bodies.map((_, i) => body(modes[i] === 'fall' ? 0 : start));
    cards.forEach((_, i) => write(i));
  };
  const tick = (now: number) => {
    frame = 0;
    const dt = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    if (guard(now)) {
      // too slow to animate: the static layout takes over, in the same section height
      stop();
      root.dataset.motion = 'settled';
      for (const c of cards) {
        c.style.transform = '';
        c.classList.remove('is-down');
      }
      line.style.removeProperty('--draw');
      return;
    }
    let moving = false;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]!;
      const next = step(b, modes[i]!, start, dt);
      if (next === b) continue;
      bodies[i] = next;
      write(i);
      if (!next.rest) moving = true;
    }
    if (moving) frame = requestAnimationFrame(tick);
    else last = 0;
  };
  const kick = () => {
    if (!frame) frame = requestAnimationFrame(tick);
  };

  const onProgress = (p: number) => {
    line.style.setProperty('--draw', Math.min(1, p / DRAW_END).toFixed(3));
    let changed = false;
    modes = modes.map((m, i) => {
      const next: Mode = p >= releaseAt(i, cards.length) ? 'fall' : 'rise';
      if (next !== m) changed = true;
      return next;
    });
    for (const r of rungs) {
      const id = r.dataset.rung as keyof typeof LIGHT_AT;
      if (id in LIGHT_AT) r.classList.toggle('is-lit', p >= LIGHT_AT[id]);
    }
    if (changed) kick();
  };

  // only watch scroll while the section is near the viewport
  let unwatch: (() => void) | null = null;
  const io = new IntersectionObserver(
    ([e]) => {
      if (e?.isIntersecting && !unwatch) {
        measure();
        unwatch = watchProgress(
          () => progressFrom(root.getBoundingClientRect().top, root.offsetHeight, innerHeight, 1),
          onProgress,
        );
      } else if (!e?.isIntersecting && unwatch) {
        unwatch();
        unwatch = null;
      }
    },
    { rootMargin: '50% 0px' },
  );
  io.observe(root);
  // keyboard users: focusing inside jumps to the final state
  const onFocus = () => {
    modes = modes.map(() => 'fall');
    settleAll();
    for (const r of rungs) r.classList.add('is-lit');
    line.style.setProperty('--draw', '1');
  };
  root.addEventListener('focusin', onFocus);

  function stop() {
    io.disconnect();
    unwatch?.();
    unwatch = null;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    root.removeEventListener('focusin', onFocus);
  }
  return stop;
};
