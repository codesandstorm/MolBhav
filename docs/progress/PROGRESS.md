# Sprint progress log

The 48-hour sprint: screenshot or email in, explained negotiation playbook out, deployed. Append one entry after every merged PR: hours, what changed, what is next. Numbers only from a test run or a measurement, each with its command. No accuracy, F1 or kappa figure appears here unless it comes from the frozen-test evaluation.

Earlier phases (A to C1) are logged in [docs/product/progress_log.md](../product/progress_log.md).

## Baseline (pre-flight), 2026-12-07 22:37 +0530, main at `30c4d41`

On Windows, after `npm ci`:

| Check | Command | Result |
|---|---|---|
| Unit and property tests | `npm test` | 37 files, 1,030 passed, 1 skipped, 0 failed |
| — app | | 8 files, 40 passed |
| — site | | 8 files, 44 passed |
| — analyser | | 3 files, 204 passed |
| — engine | | 3 files, 64 passed |
| — gold | | 9 files, 62 passed, 1 skipped (the frozen-split hash check: no split yet) |
| — planner | | 5 files, 526 passed |
| — tokens | | 1 file, 90 passed |
| Hand-verified examples | `npm run test:hand` | 14 passed (13 examples and the count check) |
| App e2e | `CI=1 npm run test:e2e -w apps/app` | 19 passed (5.9 min) |
| Site e2e and budgets | `CI=1 npm run test:e2e -w apps/site` | 26 passed (2.5 min) |
| Lint | `npm run lint` | pass |
| Typecheck | `npm run typecheck` | pass |
| Format | `npm run format:check` | pass on tracked files; locally it flags only an untracked, uncommitted backup folder that CI does not have |
| App build | `npm run build -w apps/app` | JS 335.15 kB (gzip 107.09 kB); CSS 32.89 kB (gzip 6.54 kB); analyser worker 27.39 kB; PWA precache 7 entries (387.05 KiB) |

Site budgets, from this site e2e run (`apps/site/.budget/report.json`, 29 runs, local, throttled mobile profile). All pass.

| Metric | Median | Budget |
|---|---|---|
| HTML + CSS (gzip) | 18.2 KB | 50 KB |
| Everything before interaction | 234.7 KB | 300 KB |
| Hero 3D JS after first scroll (gzip) | 239.8 KB | 350 KB |
| LCP, lab-throttled (min 508, max 812) | 560 ms | 2,500 ms |
| CLS before interaction | 0.001 | 0.1 |
| TBT before interaction (max 136) | 14 ms | 200 ms |
| TBT in the 3 s after the first scroll | 371 ms | none set |
| First scroll → scene live | 3,337 ms | none set |

Ports 4173, 4180, 4181 and 4321 were free before and after the run.

## PR #6: contract (`phase-s0-contract`), merged 2026-12-07

- **Hours:** about 0.5 (pre-flight and contract, 22:20 to 22:50 +0530).
- **Changed:**
  - `@molbhav/explain`: the trace format, with five labels, two languages, validation, `chain` and `untraced`.
  - `@molbhav/thread`: types, plus the `FloorSafe` and `SafePrice` brands.
  - `scripts/check-boundaries.ts` and `scripts/tracks.json`: file ownership per track, run first in `npm test`.
  - `docs/product/19_sprint_contract.md`.
  - No numeric code changed.
- **Tests:**
  - `npm test`: 1,044 workspace tests passed, 1 skipped. That is 1,030 from before, plus explain 7 and thread 7.
  - Boundary script: 6 node:test cases.
  - `npm run test:hand`: 14 passed, unchanged.
- **CI:** lint, typecheck and test green on run 47875540604. The boundary step logged "not a track branch; not checked".
- **Next:** T2 and T3 run in parallel worktrees, and merge first. Then T1 and T6, then T4, T5 and T7.

## PR (contract fix): `phase-s1-contract-index`

- **Hours:** about 0.1.
- **Changed:** `packages/thread/src/index.ts` moves from the contract to T2's owned paths, so T2 can export its modules. `types.ts` and `guards.ts` stay in the contract, and `contract.test.ts` still imports both through `index.ts`.
- **Next:** the T1 to T7 track sessions start from main.

## PR (contract update): `phase-s2-contract-privacy`

- **Hours:** about 0.1.
- **Changed** (owner's sprint update):
  - The opt-in AI call sends only a structured brief: move, objection, confirmed numbers, chosen option, language, tone. It sends no client text and no free text.
  - The default provider is Workers AI, through the AI binding.
  - T4 owns `docs/privacy.md`.
  - T4 merges a Worker skeleton early, so T7 can deploy early.
  - Track branches update with `git merge origin/main`.

## PR #9: T4 Worker skeleton (`phase-t4-worker-skeleton`), merged 2026-12-08 as `53dc854`

- **Hours:** about 0.5 (T4 session), plus one branch update from main with `gh pr update-branch`.
- **Changed:** new `apps/worker` package: a health route, and `/v1/draft` that validates the structured brief and rejects anything else. No AI call yet. Early-deploy step from the contract (§3), so T7 can deploy the Worker.
- **Tests:**
  - worker: 6 new.
  - `npm test` on main after the merge: 1,050 workspace tests (1,044 before, plus worker 6), 1 skipped; boundary script 6.
  - Locally, the planner property `drafts from random plans (2,500 runs)` timed out at vitest's 5 s default in 3 of 3 runs (about 6.8 s for the planner suite) while seven sessions shared the machine. CI ran it green on the same commit. Timing only; the test is unchanged.
- **Bundle:** no change (the app is untouched).
- **CI:** lint, typecheck and test green.
- **Next:** T7 registers the workers.dev subdomain, deploys the Worker and runs the smoke script; T2 and T3 open their PRs.

## PR #15: T7 early deploy (`phase-t7-deploy`), merged 2026-12-08 as `008b28d`

- **Changed:** app and site deployed to Cloudflare Pages with wrangler (app https://molbhav-app.pages.dev, site https://molbhav-es8.pages.dev; the `molbhav` Pages name was taken). `scripts/smoke-deployed.mjs` checks headers, immutable assets, the ladder in a real browser with no CSP violation and no cross-origin request, and the Worker routes once it has a URL. Worker deploy fields in `apps/worker/wrangler.toml`. `/ocr/` files stay out of the PWA precache. `docs/product/16_deploy.md`.
- **Smoke:** app headers, app ladder and site headers pass; the OCR check and the Worker checks are skipped (T1 not landed; workers.dev subdomain not registered yet, which needs the owner in the dashboard).
- **Tests:** no new unit tests. App e2e 19/19 and site e2e 26/26 on the T7 branch.
- **Bundle:** unchanged (precache still 7 entries, 387.05 KiB).
- **Open:** workflow PR #12 (per-PR preview deploys) is left for the owner; CSP additions wait on T1 and the Worker URL.

## PR #16: T3 explainability (`phase-t3-explain`), merged 2026-12-08 as `7867c21`

- **Changed:** `explainLadder`, `explainAnalysis` and `explainPlan` turn every engine, analyser and planner number into the trace format, with counterfactuals computed by re-running the code. `WhyButton` and `WhyDrawer` in the app, not wired into the screens yet (T6).
- **Tests:** 79 new (app 6, analyser 33, engine 30, planner 10). `npm test` on main after the merge: 1,129 workspace tests passed, 1 skipped; boundary script 6. `npm run test:hand`: unchanged. Properties show explaining never changes a result.
- **Bundle:** `npm run build -w apps/app` unchanged: JS 335.15 kB (gzip 107.09 kB), CSS 32.89 kB, analyser worker 27.39 kB (the drawer is not imported by a screen yet).
- **Next:** T2 (#14) reuses T3's `analyser.move` instead of its own, then merges; T1 and T6 follow.

## PR #13: T4 `/v1/draft` on Workers AI (`phase-t4-worker`), merged 2026-12-08 as `55186ca`

- **Changed:** `/v1/draft` calls Workers AI through the `AI` binding, behind a provider adapter. It sends only the structured brief, keeps a daily Neuron budget guard (9,000 a day per isolate) and a rate limit, checks every draft with a fail-closed `checkDraft`, and falls back to the template draft on any failure. CORS allows only the app origin. Adds prompt-injection tests and `docs/privacy.md`, which quotes Cloudflare's data-usage page.
- **Tests:** worker 6 → 41. `npm test` on main after #19: 1,164 workspace tests passed, 1 skipped; boundary script 6.
- **Bundle:** app unchanged. Worker upload 87.40 KiB (gzip 27.94 KiB).

## PR #19: Worker model switch (`phase-t4-granite`), merged 2026-12-08 as `1b3ac55`

- **Why:** the first live call on `@cf/google/gemma-4-26b-a4b-it` (one valid HOLD brief, English, polite) returned `{"fallback":"template","reason":"timeout"}`. The Worker logged `fallback_timeout` at 8,000 ms, and the round trip took 9.7 s.
- **Changed:** `MODEL` is now `@cf/ibm-granite/granite-4.0-h-micro`, which was already priced in `src/budget.ts`. Its model page also marks it "Zero data retention" (`docs/privacy.md`).

## Worker deploy and smoke, 2026-12-08

- **Deploy:** `npx wrangler deploy` from `apps/worker` on main `1b3ac55`, to https://molbhav-worker.molbhav.workers.dev (version `5d869385`). Deployed by hand: the Deploy workflow on main needs the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repo secrets.
- **Smoke:** `node scripts/smoke-deployed.mjs --app https://molbhav-app.pages.dev --site https://molbhav-es8.pages.dev --worker https://molbhav-worker.molbhav.workers.dev` (after #13):
  - pass: app ladder; site headers; worker `/health` (version 0.2.0); worker `/v1/draft` rejects bad input (400, 400, 400); worker CORS (app allowed, foreign origin 403);
  - fail: app headers, because `connect-src` does not list the Worker yet. #18 fixes this once it merges;
  - skip: the app OCR worker (T1 not landed).
- **One live draft on granite:** HTTP 200, `{"draft": …, "provider":"workers-ai"}`. The Worker logged outcome `draft` in 1,666 ms, and the round trip took 2.36 s. The draft quotes ₹52,500 and leaves a `[your edit: …]` slot.
- **Neurons:** the Worker does not report usage, and the dashboard was not read. Computed from the Worker's own 785-character prompt and the prices in `src/budget.ts`: the budget guard reserves at most 4.67 Neurons a call, and the estimate at 4 characters per token is about 0.85 Neurons. Gemma 4 would reserve 14.48 for the same prompt.

## PR #14: T2 thread and playbook (`phase-t2-playbook`), merged 2026-12-08 as `52cd816`

- **Changed:**
  - `threadState`, `understand` and `buildPlaybook`: situation, position, 2–4 replies, a 4×4 tree over the client's responses, the exchange and the walk-away;
  - `clientView`, and `replyRequest` for drafting any tree reply.
  - Every price is built with `safePrice` and every limit with `floorSafe`. Any reply that fails a guard becomes a number-free ASK.
  - It reuses T3's `analyser.move`, engine and planner explanations, so the merged set has one explanation per id.
- **Tests:** thread 7 → 47. That includes 7 fast-check properties at 1,000 runs each: no price below the floor, every price allowed, client text passes `checkDraft`, the floor never appears in the summary, determinism, `validateSet` and `untraced` empty, and Roman-script Hinglish.
- **Bundle:** app unchanged.

## PR #21: T1 input and extraction (`phase-t1-extract`), merged 2026-12-08 as `cd3b488`

- **Changed:**
  - S1 input: screenshots, `.eml`/`.txt`, paste.
  - S2 on-device extraction: tesseract.js in a worker, self-hosted under `/ocr/`, and postal-mime.
  - S3 review: bubbles, amounts with confidence, a Client/Me toggle and the confirm gate.
  - Synthetic fixtures only.
- **Tests:** app 46 → 119 (73 new). They include tesseract reading 3 fixture screenshots in Node, with every misread amount flagged `ocrLow`. App e2e 19 and site e2e 26 passed on the T1 branch.
- **Bundle:** main JS unchanged (335.15 kB, gzip 107.09 kB, same hash). The screens are not wired into the app entry yet (T6), so the live smoke still skips the OCR check.

## PR #18: app CSP (`phase-t7-csp-wasm`), merged 2026-12-08 as `1c98f14`

- **Changed:**
  - `script-src 'self' 'wasm-unsafe-eval'`, for tesseract's WebAssembly; plain `unsafe-eval` stays forbidden.
  - `connect-src 'self' https://molbhav-worker.molbhav.workers.dev`, exactly, with no wildcard.
  - `apps/app/e2e/csp.spec.ts` asserts both directives exactly. It changes in the same PR as the header (owner rule; T7 co-owns the test after contract PR #20).
- **Also merged:** contract PR #22 (`ac52ba8`) adds track T8, the site visual upgrade. It runs prep only until T6 merges.

## App redeploy and smoke, 2026-12-08, main `ac52ba8`

- **Deploy:** `npx wrangler pages deploy --branch main` from `apps/app`, by hand: the Deploy workflow still needs its repo secrets.
- **Smoke:** `node scripts/smoke-deployed.mjs --app https://molbhav-app.pages.dev --site https://molbhav-es8.pages.dev --worker https://molbhav-worker.molbhav.workers.dev` reports all checks passed:
  - app headers, now with the new CSP;
  - app ladder;
  - site headers;
  - worker `/health`, `/v1/draft` rejects bad input, and CORS.

  The OCR check is skipped: no screen loads the OCR worker yet.
- **Tests:** `npm test` on main reports 1,277 workspace tests passed and 1 skipped (1,164 before, plus T1's 73 and T2's 40); the boundary script reports 6.
- **Next:** T6 wires S1–S7 and opens its PR; T8 starts section B after T6 merges.

## PR #26: T8 phase A, visual direction and FLOOR HOLDS spike (`phase-t8-site`), 2026-12-08

- **Doc:** `docs/design/VISUAL_DIRECTION.md` on `phase-t8-site`. It covers the principles, the motion rules, the fallbacks, the budgets, accessibility, the allowed claims and "What is NOT copied". Open for the owner: whether to keep the R3F ladder (move it below the hero) or retire it (needs a contract PR for `budget.spec.ts`).
- **Spike:** `phase-t8-spike`, pushed and never merged. It puts THE FLOOR HOLDS on `/spike/floor/`:
  - the physics is our own gravity, bounce and spring code (`src/lib/floor-physics.ts`), with no library;
  - unit tests show a card never crosses the floor at 30, 60 or 144 fps and settles in under 1.2 s.
- **Cost:** `node apps/site/scripts/measure-floor-spike.ts`, 5 runs, medians [min–max], on the budget.spec mobile profile (360 × 740, 4× CPU, 150 ms RTT, 1.6 Mbps):
  - section JS: 2,074 B gzip on the wire, the module plus the shared `fps-guard` and `scroll-progress`;
  - CSS: +560 B gzip in the shared stylesheet (main 5,211 B → 5,771 B);
  - TBT before interaction: 5 ms [1–14] (reduced-motion reference: 0 [0–10]);
  - TBT while scrolling through the section: 0 ms [0–0], with no long tasks;
  - rendered frames: 60 fps, p95 frame 17 ms (headless Chromium, no GPU raster cost, so optimistic);
  - LCP: 720 ms [700–756];
  - CLS: 0.019, the same with reduced motion, so it does not come from the motion.
- **Found:** with more than one page, Astro inlines small page-only CSS as `<style>`, which the site CSP blocks. New section CSS must go into `site.css`, and pages must import the same CSS set.

## PRs #24, #25, #10, #27, #28 and #29, merged 2026-12-08

- **#24 T6 flow** (`89fb3dc`): the S1–S7 flow runs on T1's input and review, T2's playbook, T3's Why drawer and T4's draft client.
  - Tests for the screens it replaced (reader, options, reply) were replaced by flow tests. Those cover keyboard use, axe on every screen and state, 360 px layout, and privacy: no request carries the conversation, and the opt-in POST is exactly the brief shown.
  - App e2e: 13 passed on the branch.
  - App build: JS 335.15 → 452.09 kB (gzip 107.09 → 146.35 kB); CSS 32.89 → 42.39 kB; precache 7 → 10 entries (387.05 → 594.22 KiB). The email reader (63.9 kB) and OCR (0.87 kB loader, 20.9 kB worker) load on demand.
- **#25, #27 contract** (`22ce62d`, `678d177`): the owner decided to retire the site's 3D ladder. T8 may change the site budget files, the site CSP test and the Astro config for that only. No budget gets looser, and the CSP test keeps every assertion.
- **#10 T5** (`6f443a5`): the learned-analyser pipeline and on-device inference. It is gated and not wired; no real-data run.
- **#28 smoke** (`25eda73`): the smoke test follows lazy chunks to the OCR worker and runs it on a synthetic image under the live CSP.
- **#29 thread** (`7568e05`): a property at 1,000 runs. For every prepared reply, the floor ≤ the limit ≤ the stated price. It held with no code change.
- **Deploy and smoke (main `678d177`, then #28's script):** the app and the Worker were redeployed by hand with wrangler. `node scripts/smoke-deployed.mjs --app https://molbhav-app.pages.dev --site https://molbhav-es8.pages.dev --worker https://molbhav-worker.molbhav.workers.dev` passed all 7 checks: app headers, app ladder, app OCR worker runs ("45000" read, no CSP violation, same origin only), site headers, worker `/health`, worker rejects bad input, worker CORS.
- **Live draft:** one `/v1/draft` call on `@cf/ibm-granite/granite-4.0-h-micro`. HTTP 200, a draft that passed the check, 2.73 s round trip. The log tail did not capture the Worker's timing for this call.
- **Tests on main `25eda73`:** `npm test` 1,340 passed and 1 skipped (app 117, site 44, worker 41, analyser 302, engine 94, explain 7, gold 62 + 1 skipped, planner 536, thread 47, tokens 90); boundary script 6; `npm run test:hand` 14. #29 adds 1 thread test.

## T5 silver labels: split frozen, two LLM passes, the rules stay (`contract-t5-silver-split`, `phase-t5-silver`), 2026-12-08

- **Wording:** labels were produced by an LLM annotator (two passes), with 32 messages labelled by a human; scores measure agreement with the LLM annotator, not accuracy on real-world messages. The same model family wrote the labels and is evaluated against them.
- **Split:** `npm run gold:split -- --seeded` (seed 42, 60/20/20, unstratified), frozen before any LLM labelling. test sha256 `d8a9720e0a184bb868044f737b9d279a0e5bce6d91aefbfc09bd693f8e3df37d`; 180/60/60. All 32 human-labelled messages fall in test (the labelling queue shares the seed).
- **Annotation:** two passes over 300 messages from GUIDELINES.md v0.2; 29 disputed (19 move, 10 objection). Kappa pass 1 vs pass 2: move 0.923, objection 0.956. Silver vs the owner's 32: move 0.363, objection 0.482.
- **Result (silver test, n = 60):** move macro-F1 model 0.769 [0.640, 0.868], rules 0.600 [0.479, 0.706], Δ +0.168 [−0.002, +0.320]. On the 32 human-labelled messages (point estimates, not conclusive): move model 0.360, rules 0.358.
- **Decision:** the rules stay, because ship-rule part (a) fails. Full report: `ml/gold/eval/EVAL_REPORT.md`. Per-message files are only in the git-ignored `ml/gold/data/silver/`.

## T8 phase B: hero phones and THE FLOOR HOLDS, 3D ladder retired (`phase-t8-hero`), 2026-12-08

- **Changed:**
  - The hero has the new tagline, the Hinglish line, the CTA "Start a deal" and three generic CSS phones. The phones show real S1–S7 screens: the ladder, the review of T1's synthetic chat screenshot and the playbook, all labelled "Sample data".
  - THE FLOOR HOLDS is a section of the page, with physics written for this site and a static layout for reduced motion and no JS.
  - The R3F ladder and its tests are removed.
- **Budgets, before → after:** `npm run test:budget`, 5 runs each, medians:
  - hero 3D JS: 239.8 KB → retired;
  - page JS: 1.8 KB → 2.1 KB gzip, budget 4 KB;
  - JS after the first interaction: 239.8 KB → 0, budget 0;
  - HTML + CSS: 18.2 KB → 9.7 KB;
  - everything before interaction: 235.2 KB → 268.7 KB, budget 300 KB (the three phone images);
  - LCP: 740 → 956 ms;
  - CLS: 0.001 → 0.003;
  - TBT before interaction: 69 → 7 ms;
  - TBT while scrolling through: 0 ms (new budget, 200 ms);
  - headless frames while scrolling: about 52 fps.
- **Found and fixed:**
  - Font-swap layout shifts (0.04 to 0.08) from the headline and the CTA row re-wrapping when the web fonts arrived.
  - The floor's frame-rate fallback collapsed the section's height, a shift of 0.78 when the guard tripped under load.
- **Open:**
  - `apps/site/e2e/csp.spec.ts` still waits for the 3D scene; it needs a contract change.
  - A separate PR will remove the unused 3D and React dependencies (`package-lock.json` is locked).

## PRs #35, #34, #31 and #36 merged, redeploy, 2026-12-08

- **Merged:** #35 split freeze (`b9c0587`), #34 T5 silver labels and evaluation (`3cd6ae8`), #31 T8 phase B (`a49f122`), #36 3D dependencies dropped (`7d7d9d4`). #36 was stacked on #31 and was retargeted to main before #31 merged. #33 was closed in favour of #35.
- **Deploy (main `7d7d9d4`):** the app and site were deployed with `wrangler pages deploy` and the Worker with `wrangler deploy` (version `41979b42`, upload 87.40 KiB, gzip 27.94 KiB).
- **Smoke:** `node scripts/smoke-deployed.mjs` against the three URLs. The first run lost two app checks to `net::ERR_CONNECTION_RESET`. The re-run passed 7/7, including the OCR worker reading "45000" under the live CSP.
- **Tests on main `7d7d9d4`:**
  - `npm test`: 1,328 passed, 1 failed, 1 skipped (app 117, site 28, worker 41, analyser 302, engine 94, explain 7, gold 65 + 1 failed + 1 skipped, planner 536, thread 48, tokens 90).
  - The failure is `frozen.test.ts`, because this checkout has no local copy of the private frozen split. The check is skipped in CI, which is green.
  - Boundary script: 6. `npm run test:hand`: 14.
