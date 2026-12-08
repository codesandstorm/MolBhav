/**
 * Track boundaries (docs/product/19_sprint_contract.md §3): a branch named phase-t<n>-<slug>
 * may change only the paths its track owns in scripts/tracks.json, plus the shared files.
 * Contract files (the trace format, the thread types, this checker) and locked files change
 * only in a contract PR from a non-track branch.
 *
 * Runs at the start of `npm test`, locally and in CI:
 * - in a GitHub pull_request run: the branch is GITHUB_HEAD_REF and the changed files are
 *   the PR merge commit against its first parent (main);
 * - locally: the current branch, against its merge base with origin/main, including
 *   uncommitted and untracked files;
 * - BOUNDARY_BRANCH and BOUNDARY_FILES (newline-separated) override both, for tests.
 * Any other branch (main, contract and fix branches) is not checked.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface Tracks {
  contract: string[];
  locked: string[];
  shared: string[];
  tracks: Record<string, { name: string; owns: string[] }>;
}

/** glob to RegExp: `**` any path, `*` within one segment, everything else literal */
export const globToRegExp = (glob: string): RegExp => {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === '*' && glob[i + 1] === '*') {
      re += '.*';
      i++;
      if (glob[i + 1] === '/') i++;
    } else if (c === '*') re += '[^/]*';
    else re += c.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
};

const matches = (globs: string[], file: string) => globs.some((g) => globToRegExp(g).test(file));

export const trackOf = (branch: string): string | null =>
  /^phase-(t[1-8])-/.exec(branch)?.[1] ?? null;

export interface Violation {
  file: string;
  why: 'contract' | 'locked' | 'not_owned';
}

/** the files a track branch may not change, each with the reason */
export const violations = (tracks: Tracks, track: string, files: string[]): Violation[] => {
  const t = tracks.tracks[track];
  if (!t) throw new Error(`unknown track ${track}`);
  const out: Violation[] = [];
  for (const file of files) {
    if (matches(tracks.locked, file)) out.push({ file, why: 'locked' });
    else if (matches(tracks.contract, file)) out.push({ file, why: 'contract' });
    else if (!matches(tracks.shared, file) && !matches(t.owns, file))
      out.push({ file, why: 'not_owned' });
  }
  return out;
};

const git = (...args: string[]) =>
  execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const lines = (s: string) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

const changed = (): { branch: string; files: string[] } => {
  const env = process.env;
  if (env.BOUNDARY_BRANCH !== undefined)
    return { branch: env.BOUNDARY_BRANCH, files: lines(env.BOUNDARY_FILES ?? '') };
  if (env.GITHUB_EVENT_NAME === 'pull_request') {
    const branch = env.GITHUB_HEAD_REF ?? '';
    if (!trackOf(branch)) return { branch, files: [] };
    // the checkout is the PR merge commit, cloned at depth 1: fetch its parents to diff
    git('fetch', '--no-tags', '--quiet', '--deepen=1', 'origin', env.GITHUB_SHA ?? 'HEAD');
    return { branch, files: lines(git('diff', '--name-only', 'HEAD^1', 'HEAD')) };
  }
  if (env.GITHUB_ACTIONS === 'true') return { branch: env.GITHUB_REF_NAME ?? '', files: [] };
  const branch = git('branch', '--show-current');
  if (!trackOf(branch)) return { branch, files: [] };
  const base = git('merge-base', 'HEAD', 'origin/main');
  const files = new Set([
    ...lines(git('diff', '--name-only', base)),
    ...lines(git('ls-files', '--others', '--exclude-standard')),
  ]);
  return { branch, files: [...files] };
};

const WHY: Record<Violation['why'], string> = {
  contract: 'contract file: change it in a contract PR, not on a track branch',
  locked: 'locked file: needs the owner’s explicit instruction and its own PR',
  not_owned: 'outside this track’s owned paths (scripts/tracks.json)',
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const tracks = JSON.parse(
    readFileSync(new URL('./tracks.json', import.meta.url), 'utf8'),
  ) as Tracks;
  const { branch, files } = changed();
  const track = trackOf(branch);
  if (!track) {
    console.log(`boundaries: branch "${branch}" is not a track branch; not checked`);
  } else {
    const bad = violations(tracks, track, files);
    if (bad.length > 0) {
      console.error(`boundaries: ${branch} (${track}, ${tracks.tracks[track]!.name}) changes:`);
      for (const v of bad) console.error(`  ${v.file}: ${WHY[v.why]}`);
      process.exit(1);
    }
    console.log(`boundaries: ${branch} (${track}): ${files.length} changed files, all owned`);
  }
}
