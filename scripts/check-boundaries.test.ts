import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { globToRegExp, trackOf, violations, type Tracks } from './check-boundaries.ts';

const tracks = JSON.parse(
  readFileSync(new URL('./tracks.json', import.meta.url), 'utf8'),
) as Tracks;
const script = fileURLToPath(new URL('./check-boundaries.ts', import.meta.url));

const run = (branch: string, files: string[]) => {
  try {
    execFileSync(process.execPath, [script], {
      env: { ...process.env, BOUNDARY_BRANCH: branch, BOUNDARY_FILES: files.join('\n') },
      stdio: 'pipe',
    });
    return 0;
  } catch (e) {
    return (e as { status: number }).status;
  }
};

test('globs: ** spans folders, * stays in one segment', () => {
  assert.ok(globToRegExp('apps/worker/**').test('apps/worker/src/index.ts'));
  assert.ok(globToRegExp('packages/thread/src/**').test('packages/thread/src/state.ts'));
  assert.ok(globToRegExp('apps/app/test/why*.test.ts').test('apps/app/test/why-drawer.test.ts'));
  assert.ok(!globToRegExp('apps/app/test/why*.test.ts').test('apps/app/test/x/why.test.ts'));
  assert.ok(!globToRegExp('apps/app/src/ocr.worker.ts').test('apps/app/src/ocrXworker.ts'));
});

test('only phase-t1 … phase-t7 branches are tracks', () => {
  assert.equal(trackOf('phase-t2-playbook'), 't2');
  assert.equal(trackOf('phase-s0-contract'), null);
  assert.equal(trackOf('main'), null);
  assert.equal(trackOf('phase-t8-site'), 't8');
  assert.equal(trackOf('phase-t9-x'), null);
});

test('a track may change its own files and the shared ones', () => {
  assert.deepEqual(
    violations(tracks, 't4', [
      'apps/worker/src/index.ts',
      'package-lock.json',
      'docs/progress/PROGRESS.md',
    ]),
    [],
  );
});

test('a track may not change another track’s files, contract files or locked files', () => {
  assert.deepEqual(
    violations(tracks, 't2', [
      'apps/worker/src/index.ts',
      'packages/thread/src/types.ts',
      'packages/explain/src/index.ts',
      'packages/engine/test/hand_verified.json',
      'packages/tokens/src/tokens.ts',
      '.github/workflows/ci.yml',
      'ml/gold/data/messages.jsonl',
    ]).map((v) => `${v.why}:${v.file}`),
    [
      'not_owned:apps/worker/src/index.ts',
      'contract:packages/thread/src/types.ts',
      'contract:packages/explain/src/index.ts',
      'locked:packages/engine/test/hand_verified.json',
      'locked:packages/tokens/src/tokens.ts',
      'locked:.github/workflows/ci.yml',
      'locked:ml/gold/data/messages.jsonl',
    ],
  );
});

test('every owned path is listed in the contract doc', () => {
  const doc = readFileSync(
    new URL('../docs/product/19_sprint_contract.md', import.meta.url),
    'utf8',
  );
  const missing = Object.values(tracks.tracks)
    .flatMap((t) => t.owns)
    .filter((g) => !doc.includes(`\`${g}\``));
  assert.deepEqual(missing, []);
});

test('the script exits 1 on a violation and 0 otherwise', () => {
  assert.equal(run('phase-t4-worker', ['apps/worker/src/index.ts']), 0);
  assert.equal(run('phase-t4-worker', ['apps/app/src/App.tsx']), 1);
  assert.equal(run('phase-s0-contract', ['packages/explain/src/index.ts']), 0);
});
