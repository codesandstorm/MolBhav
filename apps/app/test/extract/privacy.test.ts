// @vitest-environment node
/**
 * Privacy guards for extraction (contract §4): the code that touches client text makes no
 * network request, never logs, never stores, and names no remote URL. OCR assets come only
 * from this origin's /ocr/ path.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = join(import.meta.dirname, '..', '..', 'src');
const files = [
  ...readdirSync(join(src, 'extract'))
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => join(src, 'extract', f)),
  join(src, 'ocr.worker.ts'),
];
const code = (f: string) =>
  readFileSync(f, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

describe('extraction privacy', () => {
  it.each(files.map((f) => [f.slice(src.length + 1), f]))(
    '%s: no network, logging or storage',
    (_, f) => {
      const c = code(f);
      expect(c).not.toMatch(/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/);
      expect(c).not.toMatch(/\bconsole\./);
      expect(c).not.toMatch(/localStorage|sessionStorage|indexedDB|caches\./);
      expect(c).not.toMatch(/https?:\/\//);
    },
  );
  it('the OCR worker uses same-origin assets only, with the cache off', () => {
    const c = code(join(src, 'ocr.worker.ts'));
    expect(c).toMatch(/self\.location\.origin/);
    expect(c).toMatch(/cacheMethod: 'none'/);
    expect(c).toMatch(/workerBlobURL: false/);
    for (const k of ['workerPath', 'corePath', 'langPath'])
      expect(c).toMatch(new RegExp(`${k}: \`\\$\\{base\\}`));
  });
});
