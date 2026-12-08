# MolBhav 48-hour sprint report (DRAFT)

Draft of 2026-12-08, updated after T5 (silver labels and model evaluation) and T8 phase B (hero and THE FLOOR HOLDS) merged. T8 phase C waits for the owner's approval. Every number here comes from a test run or a measurement named next to it.

## 1. Goal and outcome

**Goal.** A screenshot or email goes in; an explained negotiation playbook comes out, deployed.

**Outcome so far.**

| Piece | URL | State |
|---|---|---|
| App (PWA) | https://molbhav-app.pages.dev | live, S1–S7 flow |
| Site | https://molbhav-es8.pages.dev | live, new hero and THE FLOOR HOLDS (T8 phase B); later sections wait for approval |
| API Worker | https://molbhav-worker.molbhav.workers.dev | live, `/health` and `/v1/draft` |

All three were redeployed by hand with wrangler from main `7d7d9d4` on 2026-12-08. The smoke test (`scripts/smoke-deployed.mjs`) then passed all 7 checks against the three URLs; the first attempt lost two app checks to a connection reset (`net::ERR_CONNECTION_RESET`) and the re-run passed. That includes running the OCR worker on the live app under its CSP: it read "45000" from a synthetic image, with no CSP violation and no request to another origin.

## 2. What was built (tracks)

| Track | PR(s) | What it delivers |
|---|---|---|
| Contract | #6, #7, #8, #20, #22, #25, #27 | trace format (`@molbhav/explain`), thread and playbook types with `FloorSafe` and `SafePrice` brands, and per-track file ownership checked in CI |
| T1 input and extraction | #21 | S1 input (screenshots, `.eml`/`.txt`, paste); S2 on-device OCR (tesseract.js in a worker, self-hosted) and email parsing; S3 review with a confirm gate |
| T2 thread and playbook | #14, #29 | thread state, understanding, playbook (2–4 replies, a 4×4 tree, exchange, walk-away) and client view |
| T3 explainability | #16 | explanations for every engine, analyser and planner number; "Why this?" drawer |
| T4 Worker | #9, #13, #19 | `/v1/draft` on Workers AI (granite-4.0-h-micro), structured brief only, Neuron budget guard, rate limit, fail-closed check, template fallback |
| T5 ML | #10, #35, #34 | gated pipeline; split frozen before labelling; two-pass LLM silver labels; TF-IDF + logistic regression evaluated once on the frozen test split. Decision: the rules stay |
| T6 frontend flow | #24 | the S1–S7 flow on top of T1–T4 |
| T7 deploy | #15, #18, #28, and the owner's #12 | Pages and Worker deploys, CSP, smoke test |
| T8 site | #26, #31, #36 | visual direction; hero with three phones showing real S1–S7 screens, THE FLOOR HOLDS, 3D ladder and its dependencies removed |

## 3. Safety and privacy guarantees, and what proves them

| Guarantee | Proof |
|---|---|
| No reply below the floor; no number outside the allowed set | the types (`FloorSafe`, `SafePrice`, built only by checked constructors); thread properties at 1,000 runs each, including floor ≤ limit ≤ stated price (#29) |
| Every draft passes a fail-closed number check | planner and Worker tests; the Worker falls back to the template on a check failure, a model error, a timeout or an exhausted budget |
| Client text never leaves the device or gets stored, except the opt-in brief | app e2e: `flow.spec.ts` (privacy) and `privacy-derived.spec.ts` (#30). The second checks the client text and every phrase the analyser derives from it, against all requests, IndexedDB, local and session storage and Cache Storage |
| The opt-in sends only a structured brief | Worker parser rejects any unknown key or free text; e2e asserts that the POST body equals the brief shown on screen |
| Explanations are deterministic | counterfactuals re-run the same code; `validateSet` and `untraced` are empty in property tests |
| Adding explanations changed no number | `npm run test:hand`: the 13 hand-verified examples pass unchanged (14 tests) |

## 4. Measurements

**Tests** (main `7d7d9d4`, Windows, 2026-12-08):
- `npm test`: 1,328 passed, 1 failed, 1 skipped. By package: app 117, site 28, worker 41, analyser 302, engine 94, explain 7, gold 65 + 1 failed + 1 skipped, planner 536, thread 48, tokens 90.
  - The failure is `frozen.test.ts`: this checkout has no local copy of the private frozen split, so the hash check fails, as it is designed to locally. In CI that check is skipped; CI is green on the same commit.
  - Site went from 44 to 28 because the 3D ladder's tests went with it (#31). Thread gained the floor ≤ limit ≤ price property (#29).
- Boundary script: 6.
- `npm run test:hand`: 14.
- Baseline before the sprint (main `30c4d41`): 1,030 passed and 1 skipped.
- At main `25eda73`, before T5 and T8 merged: 1,340 passed and 1 skipped.

**App build** (`npm run build -w apps/app`):

| | Before (`30c4d41`) | Now (`89fb3dc` and later) |
|---|---|---|
| Main JS | 335.15 kB (gzip 107.09 kB) | 452.09 kB (gzip 146.35 kB) |
| CSS | 32.89 kB | 42.39 kB |
| Precache | 7 entries, 387.05 KiB | 10 entries, 594.22 KiB |

The email reader (63.9 kB), the OCR loader (0.87 kB) and the OCR worker (20.9 kB) load only when needed.

**Worker:**
- upload 87.40 KiB (gzip 27.94 KiB);
- one live call on granite: HTTP 200, a checked draft, 2.73 s round trip;
- the earlier Gemma 4 call timed out at the Worker's 8 s limit, which led to the switch to granite (#19).

**Site budgets** (`npm run test:budget`, 5 runs each, medians; before → after T8 phase B, #31):

| | Before | After | Budget |
|---|---:|---:|---:|
| Page JS (gzip) | 1.8 KB | 2.1 KB | 4 KB |
| Everything before interaction | 235.2 KB | 268.7 KB | 300 KB |
| JS after the first interaction | 239.8 KB | 0 | 0 |
| LCP | 740 ms | 956 ms | |
| CLS | 0.001 | 0.003 | |
| TBT before interaction | 69 ms | 7 ms | |
| TBT while scrolling | – | 0 ms | 200 ms |

Dropping the 3D dependencies (#36): `node_modules` 430.6 → 395.8 MB and the lock file 12.8 KB smaller, as measured on that PR.

**ML (T5, #34).** Labels were produced by an LLM annotator (two passes), with 32 messages labelled by a human; scores measure agreement with the LLM annotator, not accuracy on real-world messages. The same model family wrote the silver labels and is evaluated against them.

| | Value |
|---|---|
| Kappa, LLM pass 1 vs pass 2 (n = 300) | move 0.923, objection 0.956 |
| Kappa, silver vs human (n = 32) | move 0.363, objection 0.482 |
| Move macro-F1, silver test (n = 60) | model 0.769 [0.640, 0.868]; rules 0.600 [0.479, 0.706] |
| Δ model − rules | +0.168 [−0.002, +0.320] |
| Human 32, move macro-F1 (point estimates) | model 0.360, rules 0.358 |
| Ship rule | (a) fails, since the Δ lower bound is not above 0; (b) holds. The rules stay |

Full report: `ml/gold/eval/EVAL_REPORT.md`.

## 5. Deviations and decisions

- **Workers AI model:** granite instead of Gemma 4, after Gemma timed out live (#19).
- **The CSP** allows `'wasm-unsafe-eval'` (tesseract) and exactly one extra `connect-src`, the Worker. Plain `unsafe-eval` stays forbidden (#18).
- **The 3D ladder on the site** is retired by owner decision (#25, #27).
- **ML:** the owner could not label more than 32 messages, and authorised an LLM annotator (two passes) for the rest. The scores measure agreement with the LLM annotator, not accuracy on real-world messages. The learned model did not pass the ship rule, so the rule analyser stays.
- **#33** was closed and replaced by #35 (the same split freeze).
- **Deploys** were run by hand with wrangler while the Deploy workflow waited for its repository secrets.

## 6. Still open (at the time of this draft)

- T8 phase C (how it works, trust, CTA and footer): on hold until the owner approves the hero and THE FLOOR HOLDS.
- #3 (repository guard in CI) is open. It touches `.github/workflows`, so the owner merges it.
- The Deploy workflow on main: re-run once its secrets are set.
- Final: test counts, budgets and the merged-PR log at the end of the sprint.
