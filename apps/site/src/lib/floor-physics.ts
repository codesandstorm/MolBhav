/**
 * THE FLOOR HOLDS: the physics of one offer card, without a library (docs/design/VISUAL_DIRECTION.md §4.3).
 * y is in CSS pixels, downward; 0 is the card's resting place on the floor line, negative is
 * above it. A falling card is pulled down by gravity and hits the line, which absorbs most of
 * its speed. A card going back up (the visitor scrolled back) follows a damped spring to its
 * start. In both modes y is clamped at 0, so a card never crosses the floor in any frame.
 * Fixed sub-steps (semi-implicit Euler) make the motion the same at 30, 60 or 144 fps.
 */
export interface Body {
  y: number;
  v: number;
  /** true once the body has stopped where its mode sends it */
  rest: boolean;
}
export type Mode = 'fall' | 'rise';

export const GRAVITY = 2600; // px/s²
export const RESTITUTION = 0.18; // the share of speed a card keeps when it hits the line
export const SETTLE_SPEED = 60; // px/s: slower than this on the line, the card stays put
export const SPRING = { stiffness: 170, damping: 26 }; // per unit mass
export const STEP = 1 / 120; // s
const MAX_DT = 0.1; // s: a long pause (a background tab) is not replayed

export const body = (y: number): Body => ({ y, v: 0, rest: true });

const sub = (b: Body, mode: Mode, start: number, h: number): Body => {
  if (mode === 'fall') {
    const v = b.v + GRAVITY * h;
    const y = b.y + v * h;
    if (y < 0) return { y, v, rest: false };
    const bounce = -v * RESTITUTION;
    return Math.abs(bounce) < SETTLE_SPEED
      ? { y: 0, v: 0, rest: true }
      : { y: 0, v: bounce, rest: false };
  }
  const a = -SPRING.stiffness * (b.y - start) - SPRING.damping * b.v;
  const v = b.v + a * h;
  const y = Math.min(0, b.y + v * h);
  const done = Math.abs(y - start) < 0.5 && Math.abs(v) < 5;
  return done
    ? { y: start, v: 0, rest: true }
    : { y, v: y === 0 ? Math.min(0, v) : v, rest: false };
};

/** Advances one body by `dtSeconds` in `mode`; `start` is where a rising card goes back to. */
export const step = (b: Body, mode: Mode, start: number, dtSeconds: number): Body => {
  const atGoal = mode === 'fall' ? b.y === 0 : b.y === start;
  if (b.rest && atGoal) return b;
  const dt = Math.min(Math.max(dtSeconds, 0), MAX_DT);
  const n = Math.max(1, Math.ceil(dt / STEP));
  let next: Body = { ...b, rest: false };
  for (let i = 0; i < n && !next.rest; i++) next = sub(next, mode, start, dt / n);
  return next;
};

/** A small tilt per card, fixed by its index, so every visitor sees the same stack. */
export const tiltOf = (i: number) => [-4, 3, -2, 5, -3][i % 5]!;
