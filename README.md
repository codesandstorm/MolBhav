# MolBhav

**Live: https://molbhav-es8.pages.dev**: one link. Its **Open the app** button opens the app, and **Try the sample** runs a built-in sample conversation end to end, offline, with no upload.

MolBhav helps freelancers in India prepare for a price negotiation. You add the client's chat (screenshots, emails or pasted text), and the app:

- reads it on your phone;
- works out your floor, target and opening from your own costs;
- explains what the client is doing;
- plans 2 to 4 replies that never go below your floor, each with a draft that passes a number check.

It does not give you a market rate. [EVIDENCE: docs/product/13_price_ladder_spec.md]

MolBhav is a solo student project in active development.

| Piece                               | URL                                                                           |
| ----------------------------------- | ----------------------------------------------------------------------------- |
| Site (the entry link)               | https://molbhav-es8.pages.dev                                                 |
| App (installable PWA)               | https://molbhav-app.pages.dev (sample: https://molbhav-app.pages.dev/#sample) |
| API Worker (opt-in AI wording only) | https://molbhav-worker.molbhav.workers.dev                                    |

For a demo, see the walkthrough in [docs/demo/DEMO_SCRIPT.md](docs/demo/DEMO_SCRIPT.md) and the judge Q&A in [docs/demo/QA_FAQ.md](docs/demo/QA_FAQ.md).

## Architecture

```
 phone / browser (everything below runs on the device)                     Cloudflare
 ┌──────────────────────────────────────────────────────────────────┐
 │ S1 add chat ─► S2 read: OCR (tesseract.js, Web Worker) · email    │
 │               · paste  ─► Thread                                  │
 │ S3 review: confirm every amount                                   │
 │ S4 understand: rule analyser (Web Worker)                         │
 │ S5 playbook: engine (floor/target/opening, exact BigInt) +        │
 │              planner (2–4 replies, floor-safe types)              │
 │ S6 "Why this?": explanation traces for every number               │
 │ S7 draft: templates + checkDraft (fail-closed number check) ──────┼─► Worker /v1/draft
 │ IndexedDB: your deals and drafts only, never the client's text    │   (opt-in brief only,
 └──────────────────────────────────────────────────────────────────┘    Workers AI, checked
                                                                          again, else template)
```

| Path                | What                                                                                                             |
| ------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `apps/app`          | Vite + React + TypeScript PWA: the S1–S7 flow. Offline after the first load (service worker).                    |
| `apps/site`         | Astro landing page: the single entry link. Static HTML with about 3 KB of JS.                                    |
| `apps/worker`       | Cloudflare Worker: `/v1/draft` (structured brief in, checked wording out), with a rate limit and a budget guard. |
| `packages/engine`   | Price ladder: exact BigInt rationals, no floating point on money.                                                |
| `packages/analyser` | Amount parser and rule analyser, run in a Web Worker.                                                            |
| `packages/thread`   | Thread state, understanding and the playbook, with `FloorSafe`/`SafePrice` types.                                |
| `packages/planner`  | Reply options, templates (English and Roman Hinglish) and `checkDraft`.                                          |
| `packages/explain`  | The explanation trace format behind "Why this?".                                                                 |
| `packages/tokens`   | Design tokens v1.1 (the owner's palette), checked for contrast in tests.                                         |
| `ml/`               | Dataset audit, silver-label pipeline and the model evaluation (the rules stayed).                                |

## Run

Requires Node 24.13.1 (see `.nvmrc`) and npm 11.

```bash
npm ci
npm run dev          # the app, at http://localhost:5173
npm run dev:site     # the site, at http://localhost:4321
```

## Test

```bash
npm run lint && npm run format:check && npm run typecheck
npm test             # unit and property tests across every package
npm run test:hand    # hand-verified ladder examples
npm run test:e2e     # Playwright: app (flow, offline sample, privacy, axe) then site (sections, budgets, CSP, axe)
```

Locally, `test:e2e` uses the installed Microsoft Edge. In CI it uses Playwright's Chromium.

## Deploy

By hand with wrangler, from main. See [docs/product/16_deploy.md](docs/product/16_deploy.md). After a deploy, run:

```bash
node scripts/smoke-deployed.mjs --app https://molbhav-app.pages.dev --site https://molbhav-es8.pages.dev --worker https://molbhav-worker.molbhav.workers.dev
```

The deployed demo commit is tagged `demo-final`.

## Writing and labelling the gold set (Windows)

The tools run only on your own computer, at `127.0.0.1`; nothing is sent anywhere. What you write is saved in `ml/gold/data/`, which git ignores [EVIDENCE: ml/gold/data/README.md]. Read `ml/gold/GUIDELINES.md` first (v0.2).

**Write the messages, one per prompt card**

1. Open **Windows Terminal** (or PowerShell).
2. Go to the project folder, for example `cd $HOME\Desktop\Mol-Bhav`.
3. First time only: `npm ci`.
4. Start the writing tool: `npm run gold:write`.
5. Open **http://127.0.0.1:4410/** in Edge or Chrome.
6. Read the card, write the client's message in your own words, pick the language, then **Save and next (Ctrl+Enter)**. Under the card you see the one line the labeller will see about the deal ("Freelancer's quote so far: ₹…" or "No quote sent yet"); keep the message consistent with it.
   - **Skip this card** leaves a card for later.
   - **Previous card** and **Next card** let you edit a saved message until it has been labelled.
   - The timer pauses while the tab is hidden.
7. To stop, close the tab and press **Ctrl+C** in the terminal. Running `npm run gold:write` again resumes where you stopped.

**Label them blind, after writing**

1. Run `npm run gold:label` and open **http://127.0.0.1:4411/**.
2. You see the message text and one line about the freelancer's quote, shuffled. You never see the card or the intended move.
3. Choose the move, the objection, **Conditional?** (shown only for CONCESSION), the amount fields and **Unsure**, then **Save and next**.
4. At least 14 days later, run the retest pass: `npm run gold:label -- --pass v2`. It only offers messages whose first label is 14 or more days old.

**Check your work at any time**

- `npm run gold:validate` checks every file against the schema.
- `npm run gold:timing` shows your measured minutes per message next to the planning assumptions (1.5 min to write, 0.6 min to label).

**Before you start, know this:**

- Do **not** run `npm run gold:split` until pass 1 is fully labelled. It freezes the test set and records its sha256 once, and refuses to run a second time.
- `npm run gold:annotate` (the LLM second annotator) stops with a message until a provider is chosen.
- If a port is busy, add `-- --port 4420` to the command.
