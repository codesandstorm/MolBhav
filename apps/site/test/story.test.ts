import { describe, expect, it } from 'vitest';
import { litShare } from '../src/lib/story.ts';

describe('story brightening', () => {
  const vh = 800;
  it('is dark until the paragraph top reaches 85 % of the viewport', () => {
    expect(litShare(vh, 400, vh)).toBe(0);
    expect(litShare(vh * 0.85, 400, vh)).toBe(0);
  });
  it('is fully lit once the bottom passes 45 % of the viewport, and stays lit', () => {
    // top at 0.85vh - (height + 0.4vh) puts the bottom at 0.45vh
    expect(litShare(vh * 0.85 - (400 + vh * 0.4), 400, vh)).toBe(1);
    expect(litShare(-5000, 400, vh)).toBe(1);
  });
  it('grows steadily in between', () => {
    const a = litShare(500, 400, vh);
    const b = litShare(300, 400, vh);
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(b).toBeLessThan(1);
  });
});
