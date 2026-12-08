// @vitest-environment node
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WHY_CSS } from '../src/components/whyStyles.ts';

it('components/why.css is the drawer CSS from whyStyles.ts (served as a file for the CSP)', () => {
  const file = readFileSync(new URL('../src/components/why.css', import.meta.url), 'utf8');
  const body = file.slice(file.indexOf('*/') + 2).trim();
  // prettier formats the file; compare it with the string up to whitespace
  const squash = (s: string) =>
    s
      .replace(/\s+/g, ' ')
      .replace(/\s*([{};:,>()])\s*/g, '$1')
      .replace(/;}/g, '}')
      .replace(/"/g, "'")
      .trim();
  expect(squash(body)).toBe(squash(WHY_CSS));
});
