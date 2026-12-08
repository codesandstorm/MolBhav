import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from '../src/lib/product-shot.json';
import {
  REVIEW_FIXTURE,
  SHOT_IDS,
  fixtureImage,
  fixtureMessage,
  shotSourceHash,
} from '../scripts/shot-source.ts';

const pub = join(import.meta.dirname, '..', 'public');

describe('the product shots match the app they claim to show', () => {
  it('has one shot per screen, in order', () => {
    expect(manifest.shots.map((s) => s.id)).toEqual(SHOT_IDS);
  });

  for (const shot of manifest.shots)
    it(`${shot.id}: taken from the current screen (else run: npm run shots:product)`, () => {
      expect(
        shot.sourceSha256,
        `The app’s ${shot.id} screen changed since its shot was taken. Run \`npm run shots:product\`.`,
      ).toBe(shotSourceHash(shot.id as (typeof SHOT_IDS)[number]));
      expect(existsSync(join(pub, shot.src))).toBe(true);
      expect(existsSync(join(pub, shot.small))).toBe(true);
    });

  it('the conversation is T1’s synthetic fixture, not real client text', () => {
    for (const s of manifest.shots)
      expect(s.fixture).toBe(s.id === 'ladder' ? null : REVIEW_FIXTURE);
    expect(existsSync(fixtureImage())).toBe(true);
    expect(fixtureMessage()).toBe('Thoda kam karo, 30 hazaar me final karte hain');
  });
});
