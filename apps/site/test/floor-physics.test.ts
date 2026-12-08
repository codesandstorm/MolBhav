import { describe, expect, it } from 'vitest';
import { body, step, tiltOf, type Body, type Mode } from '../src/lib/floor-physics.ts';

const run = (b: Body, mode: Mode, start: number, fps: number, seconds: number) => {
  const frames: Body[] = [];
  for (let t = 0; t < seconds; t += 1 / fps) frames.push((b = step(b, mode, start, 1 / fps)));
  return frames;
};

describe('floor physics', () => {
  for (const fps of [30, 60, 144]) {
    it(`a falling card never crosses the floor, at ${fps} fps`, () => {
      const frames = run(body(-600), 'fall', -600, fps, 3);
      for (const f of frames) expect(f.y).toBeLessThanOrEqual(0);
      expect(frames.at(-1)).toEqual({ y: 0, v: 0, rest: true });
    });
  }

  it('lands, bounces a little, and settles within the scene duration', () => {
    const frames = run(body(-600), 'fall', -600, 60, 3);
    const settled = frames.findIndex((f) => f.rest);
    expect(settled / 60).toBeLessThan(1.2);
    const firstHit = frames.findIndex((f) => f.y === 0);
    const bounce = Math.min(...frames.slice(firstHit).map((f) => f.y));
    expect(bounce).toBeLessThan(-2); // it does bounce
    expect(bounce).toBeGreaterThan(-30); // only a few pixels
  });

  it('goes back up to its start when the visitor scrolls back, without crossing the floor', () => {
    const down = run(body(-600), 'fall', -600, 60, 0.4).at(-1)!;
    const frames = run(down, 'rise', -600, 60, 3);
    for (const f of frames) expect(f.y).toBeLessThanOrEqual(0);
    expect(frames.at(-1)).toEqual({ y: -600, v: 0, rest: true });
  });

  it('does not replay a long pause', () => {
    const once = step(body(-600), 'fall', -600, 5);
    expect(once.y).toBeLessThan(-100);
  });

  it('tilts are fixed by index', () => {
    expect([0, 1, 2].map(tiltOf)).toEqual([-4, 3, -2]);
  });
});
