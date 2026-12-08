# 19 · Sprint contract: trace format, thread model, track boundaries

Version 0.1, 2026-12-07. This is the agreement the parallel sprint tracks (T1–T7) build against. Code: `packages/explain` (the trace format) and `packages/thread` (`types.ts` and `guards.ts`: the conversation and playbook types). Ownership: `scripts/tracks.json`, enforced by `scripts/check-boundaries.ts`. Changing any of these is a contract change: it needs its own PR from a non-track branch, and every open track rebases on it.

## 1. Rules

1. **No numeric change.** Adding trace or explain output must not change any numeric result. The 13 hand-verified engine examples (`npm run test:hand`) and every existing suite must pass unchanged.
2. **Labels.** Every trace step and every input in it carries exactly one of the five epistemic labels: FACT, CALCULATION, ESTIMATE, USER DECISION, RECOMMENDATION. `validateSet()` rejects anything else.
3. **Safe prices by type.** The playbook types cannot represent a reply below the floor, or a reply price that is not in the option's `AllowedNumbers`:
   - `PreparedReply.price` is a `SafePrice`;
   - `PreparedReply.limit` and `Playbook.walkAway.price` are `FloorSafe`;
   - the advance share is `AdvancePct` (25 or 50).
   - The brands come only from `floorSafe()` and `safePrice()`, which return null on a violation. A plain `bigint` does not type-check. `packages/thread/test/contract.test.ts` fails if any source file outside `guards.ts` casts to a brand.
4. **Boundaries.** Each track branch changes only the paths it owns (§3) plus the shared files. `npm test` starts with `scripts/check-boundaries.ts`. On a pull request from a `phase-t<n>-*` branch, it fails when the PR changes:
   - a path that track does not own;
   - a contract file;
   - a locked file.
5. **Deterministic explanations.** Explanations come from deterministic trace objects: never from an LLM, the clock or randomness. A counterfactual is computed by running the same code again with one input changed.
6. **Floor stays private.** The floor appears in explanations (they are for the user), never in client-facing text.

## 2. The trace format (`@molbhav/explain`)

Every number and every recommendation the app shows carries an `explanationId` that points into an `ExplanationSet`.

| Field | Meaning |
|---|---|
| `id` | stable and dotted, e.g. `engine.floor`, `analyser.move`, `planner.option.TRADE`, `thread.state`, `playbook.tree.pushes_back.counters_lower` |
| `label` | the label of the result |
| `title`, `formula`, `plain` | `Bilingual`: `en`, and `hi` in Roman Hinglish |
| `inputs[]` | name, displayed value, label, and `from` (the explanation that produced it) |
| `result` | the result as displayed |
| `because[]` | the ids it builds on; the drawer walks them with `chain()` |
| `counterfactuals[]` | "if X were Y, the result would be Z", computed by re-running the code |
| `changers[]` | what would change this advice |

Helpers:

- `validateSet()`: ids match their keys, both languages are present, labels are valid, references resolve, and there are no cycles.
- `mergeSets()`: refuses two different explanations under one id.
- `chain()`: the explanation and everything it builds on.
- `untraced()`: the numbers on screen that have no explanation; it must return nothing.

## 3. Track boundaries (who edits what)

**Shared** (any track may edit):

- `package-lock.json`
- `docs/progress/PROGRESS.md` (append only, at the end)
- `docs/product/11_claims_register.md`

**Contract** (contract PRs only):

- `packages/explain/**`
- `packages/thread/src/types.ts` and `guards.ts`, and its package files (T2 owns `index.ts`, to export its modules)
- `packages/thread/test/contract.test.ts`
- `scripts/tracks.json`, `scripts/check-boundaries.ts` and its test
- this document
- the root `package.json`

**Locked** (the owner's explicit instruction only):

- `packages/engine/test/hand_verified.json`
- `packages/tokens/src/**`
- `ml/gold/data/**`
- `.github/**`

| Track | Branch | Owns |
|---|---|---|
| T1 input and extraction | `phase-t1-extract` | `apps/app/src/extract/**`, `apps/app/src/ocr.worker.ts`, `apps/app/test/extract/**`, `apps/app/test/fixtures/**`, `apps/app/public/ocr/**`, `apps/app/scripts/**`, `apps/app/package.json`, `apps/app/vite.config.ts`, `scripts/fixtures/**` |
| T2 thread and playbook | `phase-t2-playbook` | `packages/thread/src/**`, `packages/thread/test/**` (excluding the contract files above) |
| T3 explainability | `phase-t3-explain` | `packages/engine/src/explain.ts`, `packages/engine/src/index.ts`, `packages/engine/test/explain*.test.ts`, `packages/engine/package.json`, `packages/analyser/src/explain.ts`, `packages/analyser/src/index.ts`, `packages/analyser/test/explain*.test.ts`, `packages/analyser/package.json`, `packages/planner/src/explain.ts`, `packages/planner/src/index.ts`, `packages/planner/test/explain*.test.ts`, `packages/planner/package.json`, `apps/app/src/components/Why*.tsx`, `apps/app/src/components/why*.ts`, `apps/app/test/why*.test.ts`, `apps/app/test/why*.test.tsx` |
| T4 backend | `phase-t4-worker` | `apps/worker/**`, `docs/privacy.md` |
| T5 ML | `phase-t5-ml` | `ml/model/**`, `packages/analyser/src/model/**`, `packages/analyser/test/model*.test.ts`, `packages/analyser/package.json` |
| T6 frontend | `phase-t6-flow` | `apps/app/src/**`, `apps/app/e2e/**`, `apps/app/test/**`, `apps/app/index.html`, `apps/app/public/**`, `apps/app/package.json`, `apps/app/playwright.config.ts`, `docs/product/screens/**` |
| T7 deploy | `phase-t7-deploy` | `apps/app/public/_headers`, `apps/app/e2e/csp.spec.ts` (shared with T6, so a CSP change and its test land in one PR), `apps/site/public/_headers`, `apps/app/wrangler.toml`, `apps/site/wrangler.toml`, `apps/worker/wrangler.toml`, `apps/app/vite.config.ts`, `apps/site/astro.config.mjs`, `scripts/smoke-deployed.mjs`, `docs/product/16_deploy.md`, `docs/report/**` |
| T8 site visual upgrade | `phase-t8-site` | `apps/site/src/**`, `apps/site/public/product/**`, `apps/site/public/media/**`, `apps/site/e2e/hero.spec.ts`, `apps/site/e2e/helpers.ts`, `apps/site/e2e/visual*.spec.ts`, `apps/site/scripts/**`, `apps/site/test/**`, `apps/site/package.json`, `docs/design/**`. `apps/site/budgets.ts` and `apps/site/e2e/budget.spec.ts`, only to retire the 3D ladder (owner decision, 2026-12-08): the 3D-only budgets (`heroThreeDJs`, `sceneTotal`) and their checks go with the scene; every other budget keeps its value or gets stricter, and the JS loaded after the first interaction gets a budget no looser than its measured size plus a stated margin. Also `apps/site/e2e/csp.spec.ts` and `apps/site/astro.config.mjs` (shared with T7), only to retire the 3D ladder: the CSP test may wait for the new motion section instead of the 3D scene, but it keeps every CSP assertion (no new source allowed, no violations, no page errors), and the config may drop the React integration. Not `_headers`. |

**Merge order:**

1. Contract.
2. T2 and T3.
3. T1 and T6.
4. T4, T5 and T7.
5. T8 (owner update, 2026-12-08): the site visual upgrade starts after T1 and T6 have merged the working flow; before that it only prepares (docs and a motion spike on a branch, no merges).

**Early deploy (owner update, 2026-12-07).** T7 deploys the current app and a Worker skeleton early, to prove the pipeline, CSP, headers and wrangler config before the features land. So T4 merges a skeleton PR first (from a `phase-t4-*` branch: health route, and `/v1/draft` validating and rejecting input) ahead of the order above. T7's early deploy PR follows it. Their feature PRs keep their place in the order.

After each merge, every remaining track branch updates from main with `git merge origin/main` (no force push) and re-runs its tests.

**Workflow changes.** A per-PR preview deploy needs a change under `.github/workflows`. That change is locked: it goes in its own PR from a non-track branch (`phase-t7x-preview-workflow`), which is left open for the owner to review and merge. No track ever merges it.

## 4. Privacy

- Client text (pasted, OCR'd or from an email) stays in memory on the device. It is never written to IndexedDB, localStorage, logs or the network.
- The one exception is the opt-in "Improve wording with AI" call (T4). It never sends the raw client message or any free text. It sends only a structured brief:
  - the detected move;
  - the objection;
  - the confirmed numbers;
  - the chosen option;
  - the language;
  - the tone.

  The UI shows exactly that brief before the user confirms. The model output is a wording suggestion only. Every draft goes through `checkDraft` (fail closed), and the app falls back to the template draft if the check fails, if the model fails, or if the daily budget is spent.
- The default provider is Cloudflare Workers AI, through the Worker's AI binding, with no API key. Other providers can be added later behind the same adapter interface. What Cloudflare's data-usage page says about training and retention is quoted in `docs/privacy.md`.
- A Playwright test asserts that no request carries message text unless the opt-in is used.
