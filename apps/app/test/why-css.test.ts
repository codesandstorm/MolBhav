// @vitest-environment node
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WHY_CSS } from '../src/components/whyStyles.ts';

it('components/why.css is the drawer CSS from whyStyles.ts (served as a file for the CSP)', () => {
  const file = readFileSync(new URL('../src/components/why.css', import.meta.url), 'utf8');
  // the file takes the scrim from the bg token (#0F0D0E) where whyStyles.ts spells it out, since
  // the tokens test allows no raw colours in a stylesheet
  const SCRIM = 'background: rgb(15 13 14 / 0.72);';
  const body = file
    .slice(file.indexOf('*/') + 2)
    .replace(/\/\*[^*]*\*\//g, '')
    .replace('background: color-mix(in srgb, var(--mb-color-bg) 72%, transparent);', SCRIM)
    .trim();
  // prettier formats the file; compare it with the string up to whitespace
  const squash = (s: string) =>
    s
      .replace(/\/\*[^*]*\*\//g, '')
      .replace(/\s+/g, ' ')
      .replace(/\s*([{};:,>()])\s*/g, '$1')
      .replace(/;}/g, '}')
      .replace(/"/g, "'")
      .trim();
  expect(squash(body)).toBe(squash(WHY_CSS));
});
