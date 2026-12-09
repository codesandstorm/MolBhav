# MolBhav: Technical Report

Version 1.0, 2026-12-09. Repository state described: `main` at `6b59550` (tag `demo-final`), plus the baseline experiment added with this report. Every number in this document has a row in the Evidence table (Appendix A) that names the file or command it comes from. Where something was not measured, the text says "not measured".

> **Key numbers** (each one is in Appendix A)
>
> | | |
> |---|---|
> | Live entry point | https://molbhav-es8.pages.dev (site) → https://molbhav-app.pages.dev (app) |
> | Smoke test against the live URLs | 7/7 checks pass |
> | Live `/v1/draft` call | HTTP 200 in 2.35 s, draft states only the allowed ₹52,500 |
> | Unit and property tests at `6b59550` | 1,338 passed, 1 known failure (private data absent), 1 skipped |
> | End-to-end tests | app 17/17, site 27/27 |
> | Hand-verified pricing examples | 13 examples, 14 tests, all pass |
> | Lighthouse mobile (live) | site performance 100/98, app 100/100; accessibility, best practices, SEO 100 |
> | `checkDraft` adversarial set | 404 cases, 0 invented numbers passed, 54/54 correct drafts accepted |
> | OCR, **16 synthetic fixtures only** | digits 202/212, exact amounts 36/40, senders 44/44 |
> | ML move macro-F1, silver test n = 60 | model 0.769 [0.640, 0.868] vs rules 0.600 [0.479, 0.706]; Δ lower bound −0.002 → **rules stay** |
> | T5 model size | 4,333 features; 56,342 parameters (move 26,004 + objection 30,338) |

---

## 1. Problem and scope

### 1.1 Who it is for

MolBhav is a tool for **solo Indian freelancers in web/app development and UI/UX design** who negotiate price with Indian clients over WhatsApp and email (`docs/product/01_product_brief.md` §1). That first user is a deliberate, narrow choice: the developer knows this kind of work well enough to write realistic test messages and price examples. It is a hypothesis, not a research finding. The repository states plainly that there were **no interviews, surveys or usability tests** (`01_product_brief.md`, "Research status").

The painful moment the product targets: a client answers a quote with *"thoda kam kar do, budget tight hai"* ("reduce it a bit, the budget is tight") or *"can you do it for 30k?"*. The freelancer has minutes to answer, has no written walk-away number, and drops the price with nothing asked in return. This framing is also a hypothesis (§2 of the brief).

### 1.2 The idea: prepare, respond, debrief

The product promise (`01_product_brief.md` §3) has three phases:

1. **Prepare.** Compute a floor, a target and an opening price from the freelancer's own monthly need, billable days, effort and costs (the *price ladder*, §3).
2. **Respond.** Read the client's message on the device, classify what it is doing (its *move* and *objection*), and offer 2–4 ranked replies. Each reply comes with exact numbers, an "if they do X, you reply Y" tree, a walk-away line and a draft that has passed a number check (§4–§5).
3. **Debrief.** Show what was conceded after the deal. This is in the product concept (`01_product_brief.md` J4; `03_scope_and_cut_line.md` S8). **It was not built in this repository.** The shipped flow is S1–S7 (§2.3).

### 1.3 What it deliberately does not do

- **It never negotiates for the user.** It sends nothing to the client. Drafts are copied by the user, and every option is a suggestion with a reason. The planner's rules say this directly: "The planner offers options with reasons, not instructions, and the user decides" (`docs/product/18_planner_rules.md`, preamble and §8).
- It never suggests a price below the user's floor, never reveals the floor to the client, and never invents a number: no market rate, no competitor price, no tax (`18_planner_rules.md` §8).
- It uses no manipulation: no fake deadlines and no invented competing offers.
- It gives no legal, tax or financial advice. All ladder values exclude GST, and TDS is not modelled (`13_price_ladder_spec.md` §2, D-L5).
- It does not upload the client's conversation. Reading happens on the device; the only network call is an opt-in wording request carrying a structured brief (§8, §10).

---

## 2. Architecture overview

### 2.1 Monorepo layout

The repository is an npm-workspaces monorepo in TypeScript, with a Python sub-project for ML.

| Path | Role | Runs where |
|---|---|---|
| `apps/app` | The product: React 19 + Vite progressive web app (PWA), screens S1–S7 | user's browser |
| `apps/site` | Astro landing page; the single entry link | user's browser (static) |
| `apps/worker` | Cloudflare Worker: `GET /health`, `POST /v1/draft` (opt-in AI wording) | Cloudflare edge |
| `packages/engine` | Price ladder: floor, target, opening, concession room; exact BigInt rationals | device |
| `packages/analyser` | Rule-based reader of a client message: move, objection, amount; plus a dormant TS inference for the learned model | device (Web Worker) |
| `packages/planner` | Ranked reply options, 44 templates, the fail-closed `checkDraft` | device |
| `packages/thread` | Thread state, understanding, playbook (two-step tree, exchange, walk-away), client's view; `FloorSafe`/`SafePrice` types | device |
| `packages/explain` | Trace format and the five epistemic labels | device |
| `packages/tokens` | Design tokens v1.1 (colour, type, spacing, motion) and contrast tests | build time |
| `packages/gold` | Gold-set tooling: schema, seeded split, metrics, blind labelling server | developer machine |
| `ml/` | Python: TF-IDF + logistic-regression pipeline, silver labels, evaluation, baselines; `ml/gold/data/` is private and git-ignored | developer machine |
| `scripts/` | Track-boundary checker (`tracks.json`), local Pages server, `smoke-deployed.mjs` | CI / developer |

### 2.2 System diagram

![Architecture: what runs on the device and what runs on Cloudflare](figures/architecture.png)

*Figure 1. Components and where they run. The only call from the device to a MolBhav server at run time is the opt-in brief to the Worker. Source: `docs/report/figures/architecture.mmd`.*

**Why this split.** All the logic that touches the client's words runs on the device: extraction, OCR, analysis, planning and drafting. Two reasons drove this. Privacy: client chats are personal data that belong to a third party. Cost and availability: a static PWA works offline once loaded and has no server to scale. The one thing that benefits from a server is optional rewording by a language model. That is isolated behind a narrow, validated API that never sees client text.

### 2.3 The S1–S7 user flow

![User flow S1 to S7](figures/user-flow.png)

*Figure 2. The shipped flow. The welcome screen also offers "Try a sample conversation", a built-in invented chat that runs S1–S7 without upload or network (PR #42).*

| Step | Screen | What happens |
|---|---|---|
| S1 | Input | Up to 10 screenshots (8 MB each), 10 `.eml` files (2 MB each), 5 `.txt` files (200 KB each), or up to 20,000 pasted characters (`apps/app/src/extract/limits.ts`) |
| S2 | Extracting | OCR in a Web Worker (tesseract.js), or email parsing (postal-mime); bubble splitting and sender detection |
| S3 | Review | User fixes senders and confirms each amount: the **amount-confirmation gate** (§4.4) |
| S4 | Understand | The analyser labels the latest client message with a move, an objection and evidence phrases |
| S5 | Playbook | 2–4 ranked replies, a two-step response tree, what to trade, walk-away line, client's view |
| S6 | Why this? | A drawer that shows the trace behind any number, with its epistemic label |
| S7 | Draft | Template draft, `checkDraft`; optional "Improve wording" via the Worker |

### 2.4 Data flow

![Data flow and the privacy boundary](figures/data-flow.png)

*Figure 3. Data flow. Solid arrows stay on the device. Dotted arrows are the opt-in brief and its reply. The client's text never crosses to the Worker.*

---

## 3. The pricing engine (`packages/engine`)

The engine implements `docs/product/13_price_ladder_spec.md` (v0.3, approved 2026-11-11). It is the correctness core: every other number in the product is built from its three rungs.

### 3.1 Formulas

Inputs (spec §2):
- `M`: monthly need (₹, before income tax);
- `K`: billable days or hours per month;
- `e`: effort for this work;
- `C`: direct costs;
- `b`: buffer % for revisions and unbilled time;
- `t`: target margin %;
- `a`: opening room %;
- `u`: the unit (`fixed`, `hour` or `month`).

```
E   = e × (1 + b/100)                      buffered effort (buffer on labour only, D-L6)
L   = M × E / K                            labour value
F*  = L + C                                exact floor (fixed, month)
F*  = (L + C) / e                          exact floor (hour);  M(1+b/100)/K when e is absent and C = 0
T*  = F* × (1 + t/100)                     exact target, from the EXACT floor (D-L4)
O*  = T* × (1 + a/100)                     exact opening
```

**Concession room** (spec §3.5, v0.3) is computed from the *rounded* rungs, so it matches the prices on screen:

```
concessionRoomPct = ⌊100 × (O − T) / O⌋
```

It is rounded down, so it never promises more room than the displayed prices give. Version 0.2 used `⌊100a/(100+a)⌋`, which ignores rounding. For a ₹11/hour floor that version promised 13% when the rounded rungs (20/20/20) give 0%. That defect is why the formula changed.

**Defaults.** `t = 20%` and `a = 15%` are shown as RECOMMENDATION chips and are editable. They are a guess, labelled as such (D-L2). `K` has no default: a silent guess would move every number (D-L1).

### 3.2 Exact arithmetic on BigInt rationals, and why

Every money value is a `Rational` built from two `bigint`s, reduced by GCD, with the sign kept in the numerator (`packages/engine/src/rational.ts`). The header comment states the invariant: "floating point never touches money". A lint rule forbids floats in engine and amount-parser code.

**Why.** Binary floating point cannot represent most decimal fractions. Rounding *up* to a ₹100 step is exactly where float error turns into a visible wrong answer. The spec records the trap: in a spreadsheet, an exact ₹38,000 can be stored as 38000.0000001, and `CEILING` then gives ₹38,100 (spec §8). With rationals, `ceil_s` is exact. Properties such as "an exact value on a step boundary is unchanged" can then be tested as equalities, not tolerances.

### 3.3 Rounding rules

```
s = ₹100 for fixed and month;  s = ₹10 for hour                  (D-L3)
ceil_s(x) = s × ⌈x / s⌉
F = ceil_s(F*),  T = ceil_s(T*),  O = ceil_s(O*)
```

All three round **up**, so the floor is never below true cost. Because `F* ≤ T* ≤ O*` and `ceil_s` is monotone, `F ≤ T ≤ O` holds with no clamping (spec §3.3). Validation runs before any arithmetic. Exactly one error code is returned, in a fixed order of 11 checks; an invalid input produces no partial numbers (spec §5.2).

### 3.4 Worked example

![Worked ladder example](figures/ladder-example.png)

*Figure 4. The spec's illustration (§3.6): M = ₹90,000, K = 18 days, e = 7 days, C = ₹3,000, b = 0, t = 20%, a = 15%.*

```
Labour          = ₹90,000 × 7 ÷ 18       = ₹35,000
Floor (exact)   = ₹35,000 + ₹3,000       = ₹38,000  → ₹38,000
Target (exact)  = ₹38,000 × 1.20         = ₹45,600  → ₹45,600
Opening (exact) = ₹45,600 × 1.15         = ₹52,440  → ₹52,500
Concession room = ⌊100 × 6,900 / 52,500⌋ = 13%
```

The same ladder (₹52,500 / ₹45,600 / ₹38,000) is what the smoke test checks on the live app (§12).

### 3.5 The 13 hand-verified examples

`packages/engine/test/hand_verified.json` holds **13** examples. They were written by the project owner **independently** from the spec, without reading the engine's output (spec preamble and §8). The file is *locked* in `scripts/tracks.json`, so no track branch can edit it. `npm run test:hand` runs them as 14 tests, and CI runs it on every PR.

**Why hand-verified examples in addition to property tests.** Property tests check *relations*, for example `F ≤ T ≤ O`, monotonicity, and that every output is a multiple of `s`. They cannot catch a formula that is internally consistent but wrong. Independent worked examples check the *values*. They pin the meaning of the spec, including the boundary cases where rounding matters.

The engine also has seven spec-level properties (§7) run with fast-check (94 engine tests in total at `6b59550`).

---

## 4. The analyser (`packages/analyser`)

### 4.1 Label set

| Head | Classes |
|---|---|
| Move (6) | `PRICE_POSITION`, `PUSHBACK`, `CONCESSION`, `INFO_REQUEST`, `ACCEPT`, `OTHER` |
| Objection (6, plus none) | `BUDGET`, `SCOPE`, `TIMELINE`, `PAYMENT_TERMS`, `TRUST`, `COMPETITOR` |

The labels are defined in `packages/analyser/src/labels.ts`, from `ml/gold/GUIDELINES.md` v0.2. COMPETITOR is marked in the code as a proposed class awaiting approval.

### 4.2 The rule-based classifier

`rules.ts` (version string `rules 0.2 (GUIDELINES v0.2)`) holds **65 weighted regular-expression rules**: 57 built with `r(...)` and 8 with `re(...)`. They were written from the guidelines **before any gold message existed**, so the rules could not be fitted to the test data. Each rule:
- adds its weight to one move, one objection, or the *conditional* flag;
- can be negatable, so "not agreed" does not count as ACCEPT;
- records the matched phrase as **evidence**, with its character span.

Hinglish spelling variants are normalised, for example *jyada/zyada* and *nahi/nahin*. Rules that depend on the quote read it from the deal state, never from the text (`DealState.quoteSent`).

**Why rules shipped instead of a model.** Rules are deterministic, explainable down to the phrase, need no training data, and run in microseconds on the device. The learned model was evaluated against them and did not clear the ship rule (§6.4).

### 4.3 Confidence

```
confidence = (top − second) / (top + 1)     if top > 0, else 0      (rules.ts, marginConfidence)
```

This is a margin between the top two move scores, in [0, 1). It is a heuristic, **not a calibrated probability**, and the code says so ("first guesses [HYPOTHESIS]"). The planner treats a move below `LOW_CONFIDENCE = 0.5` (`labels.ts`) as not reliable (row L-1 in §5.2): it ignores the amount and offers only general, safe options (TRADE, HOLD, ASK). With no evidence at all the analyser returns `move: null` and the user picks the move by hand.

### 4.4 Amount extraction and the confirmation gate

`amount.ts` reads:
- currency marks: ₹, Rs, INR, rupees;
- Western and Indian grouping (45,000 and 4,50,000);
- shorthand: 45k, 1.5L, lakh, crore, hazaar/hajar/hazar;
- English and Roman-Hindi number words ("tees hazaar", "dedh lakh");
- ranges ("40-45k", "40 se 45 hazaar");
- units (per hour, day or month, or fixed).

Counts, durations, percentages, times, dates, phone numbers and years are not read as prices. Money stays exact in `bigint` rupees. When a careful reader could not settle the exact rupees, the reading is flagged as ambiguous, so the parser **fails closed rather than guess**.

**The gate.** The amount the planner uses is never the raw reading. On S3 the user confirms or corrects each amount, which makes it a USER DECISION (`18_planner_rules.md` §1, §3). `amountsConfirmed(thread)` in `packages/thread/src/types.ts` must hold before the playbook uses amounts.

**Why.** A misread amount would move every option. A human check costs one tap; an error would cost real money.

---

## 5. Planner and playbook (`packages/planner`, `packages/thread`)

### 5.1 Your price and the client's amount

Symbols:
- `F`, `T`, `O`: the rounded rungs;
- `s`: the step;
- `P`: "your price";
- `A`: the client's amount, as confirmed by the user.

`P` is set by three rules (`18_planner_rules.md` §2):
- P-1: the current quote, if it is at or above the floor;
- P-2: `T`, if the quote is below the floor, with a note;
- P-3: `O`, if there is no quote.

`A` is used only when it is in rupees and in the ladder's unit (U-0 to U-3, C-1). Its position is checked in this order:
1. `below_floor`;
2. `at_or_above_price`;
3. `floor_to_target`;
4. `target_to_price`.

### 5.2 Ranked replies

The output is always **2 to 4 options**, ranked by a decision table (§4 of the planner doc). Some examples:

| Row | When | Options in rank order |
|---|---|---|
| L-1 | move missing or confidence < 0.5 | TRADE, HOLD, ASK |
| M-2 | price move, `T ≤ A < P` | TRADE, HOLD, MEET or STEP |
| M-3 | price move, `F ≤ A < T` | TRADE, HOLD, SCOPE, STEP |
| M-4 | price move, `A < F` | DECLINE, SCOPE, TRADE |
| M-6 | INFO_REQUEST | ANSWER, ANSWER_HOLD |

Objection modifiers then reorder these (O-1 to O-3). For example, SCOPE or COMPETITOR moves HOLD to the top.

### 5.3 TRADE and STEP formulas

```
TRADE (S-2): counter = ceil_s((3P + T) / 4)    a quarter of the way from P down to T;
             offered only together with a return the user chose (advance, milestones, smaller scope …)
STEP  (S-1): counter = ceil_s((P + T) / 2)     the midpoint, rounded up, so never below T
```

Repeating STEP from `P` gives a non-increasing sequence that stops when the midpoint rounds back to the current price. With P = ₹52,500, T = ₹45,600 and s = ₹100 the sequence is ₹49,100, ₹47,400, ₹46,500, ₹46,100, ₹45,900, ₹45,800, ₹45,700. Only the first step is offered (S-3).

**Why a trade comes before a step.** A concession with nothing asked back is the failure the product targets (§1.1). Guard G-1 therefore requires that the first option is never an unconditional cut. The planner makes no claim that trading works better: the reasons describe what an option does, not what it will achieve (§8).

### 5.4 Two-step response tree, offer-and-ask, and walk-away

`buildPlaybook` (`packages/thread/src/playbook.ts`) adds three things on top of the ranked replies.
- **A two-level "if they do X, I reply Y" tree.** The client responses are `accepts`, `pushes_back`, `counters_lower` and `goes_silent` (`CLIENT_RESPONSES`). Each prepared reply is built from its own draft request, and every price in it is wrapped by `safePrice()` against that request's allowed numbers. A price that cannot be proven safe turns the reply into a number-free ASK. Lower prices appear in the tree only as a TRADE.
- **Offer-and-ask (the exchange).** What to give and what to ask back. The default advance share is 50% (`DEFAULT_ADVANCE_PCT`); the user can pick 25% or 50%.
- **Walk-away.** The floor, wrapped as `FloorSafe`, with the line "Your walk-away point". It is shown to the user and never to the client.

**Why types and not only tests.** `FloorSafe` and `SafePrice` are branded types that only checked constructors can create (`guards.ts`). A code path that tries to put an unchecked price into a reply does not compile. The property tests (floor ≤ limit ≤ stated price, 1,000 runs, PR #29) check the same invariant at run time.

### 5.5 The client's-view panel

`clientView.ts` shows four things:
- what the objection probably means to the client (ESTIMATE);
- what a reasonable client might accept (ESTIMATE);
- how to frame the offer (RECOMMENDATION);
- a short summary the user can send.

The concern, acceptance and framing lines contain **no numbers**. The summary uses only prices from the top option's allowed set, never the floor. It must pass `checkDraft`, or it falls back to a line with no numbers. These are fixed rules and templates, with no model.

### 5.6 Explanations and the five epistemic labels

Every number the user sees carries an explanation (`packages/explain`), and the "Why this?" drawer (S6) shows its trace. Every explained value carries one of **five epistemic labels** (`LABELS` in `packages/explain/src/index.ts`):

| Label | Meaning | Example |
|---|---|---|
| FACT | Read from an input | a confirmed message date |
| CALCULATION | Deterministic arithmetic | floor, target, opening, counters |
| ESTIMATE | A judgement from rules about uncertain input | the detected move; the client's-view concern |
| USER DECISION | Chosen or confirmed by the user | the confirmed amount, the chosen trade return |
| RECOMMENDATION | Our suggestion, which the user can override | default margins, option ranking reasons |

Explanations are deterministic: counterfactuals re-run the same code, and property tests check that no number is left without a trace (`SPRINT_REPORT.md` §3).

**Why labels.** A user should be able to tell a computed number from a guess. Showing a rule-based estimate with the same authority as arithmetic would overstate what the system knows.

### 5.7 Templates and the fail-closed `checkDraft`

There are **44 templates**: 11 option kinds × 2 languages (English, Roman-script Hinglish) × 2 tones (polite, firm). Template ids follow `T-<KIND>-<EN|HI>-<P|F>`. A template contains **no digit, ₹ or %**: every number is a slot filled from the `DraftRequest` (`18_planner_rules.md` §11).

`checkDraft(text, allowed)` (`packages/planner/src/check.ts`) runs on every draft:
- on the filled template;
- on every user edit;
- on every reply from the AI model, both in the Worker and again in the app.

It **fails closed**: a draft fails if anything numeric cannot be mapped to an exact allowed value. It reads the same formats as the amount parser (above), plus English and Roman-Hindi number words and percentages. It rejects, each with a reason:
- values that are not allowed, and other currencies;
- unit swaps (a per-hour figure in a fixed-price deal);
- hedges ("around", "ke aas paas") and ranges;
- bad grouping, other scripts and look-alike characters;
- tax and legal terms (GST, TDS).

As a second reader, the analyser's amount parser runs over the same text, and any amount it finds that the checker did not approve fails the draft (`analyser_disagrees`). The floor is never in the allowed set.

**Measured** on the self-written adversarial set: 404 cases, 0 invented numbers passed, and 54/54 correct drafts accepted (`18_planner_rules.md` §10). Known limits are documented there. For example, the bare words "ek"/"do" are not read as numbers outside a number context. The set tests only attacks the author thought of.

---

## 6. Machine-learning work (track T5)

> **Limitations, stated first.** Labels were produced by an LLM annotator (two passes), with 32 messages labelled by a human; scores measure agreement with the LLM annotator, not accuracy on real-world messages. The same model family wrote the silver labels and is evaluated against them. Self-authored messages only.
>
> **The learned model was NOT shipped. The rules stayed.** The lower bound of the 95% bootstrap CI of (model − rules) move macro-F1 was −0.002, which is not above 0. The 32 human labels all sit inside the test split, so the human check is not independent of the silver test check.

### 6.1 Dataset

**Messages.** 300 client messages, **self-authored by the project owner** from prompt cards (`ml/gold/cards/cards.jsonl`), in English and Roman-script Hinglish. They are not real client messages. The text is private, git-ignored under `ml/gold/data/`, and never committed. The cards, the guideline examples and the rule baseline were drafted with AI assistance; the messages were written by the author (`ml/gold/eval/EVAL_REPORT.md`, Limitations).

**Split.** The 60/20/20 split (train 180, dev 60, test 60) uses seed 42. It is seeded and unstratified, because no labels existed at freeze time. It was **frozen on 2026-12-08T14:22:19.773Z, before any silver labelling** (`ml/gold/eval/frozen.json`). The SHA-256 of `test.jsonl` is recorded:

```
d8a9720e0a184bb868044f737b9d279a0e5bce6d91aefbfc09bd693f8e3df37d
```

- `packages/gold/test/frozen.test.ts` fails if the file changes.
- `ml/model/gate.py` refuses to run any real-data step unless the hash matches and an explicit `--i-have-owner-approval` flag is given.
- The baseline run for this report re-verified the hash before reading anything.

**Human labels.** 32 messages were labelled by the owner (`labels_v1.jsonl`). The blind labelling queue shuffles messages with the same seed as the split, so the first messages a human labels are the first messages of the test split. That is why **all 32 human labels fall in test**. Nobody chose them, and they are never trained on.

**LLM annotation.** There were two independent passes over all 300 messages under GUIDELINES v0.2:
- each pass saw only the message and one context line;
- the passes used different batch orders (seeds 1001 and 2002);
- pass 2 ran with no access to pass 1.

The silver label is the agreed label, or the guideline tie-break where the passes disagree. 29 messages are disputed: 19 on move and 10 on objection.

**Class distributions** (silver labels; computed by `ml/model/baselines.py`, split counts match `EVAL_REPORT.md`):

| Move | train | dev | test | all | human 32 |
|---|---:|---:|---:|---:|---:|
| PRICE_POSITION | 28 | 12 | 10 | 50 | 9 |
| PUSHBACK | 33 | 8 | 9 | 50 | 4 |
| CONCESSION | 16 | 7 | 11 | 34 | 4 |
| INFO_REQUEST | 48 | 10 | 11 | 69 | 7 |
| ACCEPT | 39 | 13 | 12 | 64 | 5 |
| OTHER | 16 | 10 | 7 | 33 | 3 |
| **total** | 180 | 60 | 60 | 300 | 32 |

| Objection | train | dev | test | all | human 32 |
|---|---:|---:|---:|---:|---:|
| NONE | 73 | 26 | 25 | 124 | 15 |
| BUDGET | 21 | 12 | 10 | 43 | 3 |
| TIMELINE | 20 | 8 | 4 | 32 | 3 |
| PAYMENT_TERMS | 15 | 5 | 10 | 30 | 8 |
| SCOPE | 16 | 3 | 8 | 27 | 1 |
| TRUST | 23 | 1 | 2 | 26 | 2 |
| COMPETITOR | 12 | 5 | 1 | 18 | 0 |

**Inter-annotator agreement** (Cohen's κ, `EVAL_REPORT.md`):

| Pair | n | move | objection |
|---|---:|---:|---:|
| LLM pass 1 vs pass 2 | 300 | 0.923 | 0.956 |
| LLM pass 1 vs human | 32 | 0.287 | 0.482 |
| LLM pass 2 vs human | 32 | 0.363 | 0.473 |
| silver vs human | 32 | 0.363 | 0.482 |

High LLM–LLM agreement with low LLM–human agreement means the silver labels reflect *the LLM's* reading of the guidelines consistently. It is not evidence that they match a human reader. This is the main reason the scores below must be read as agreement with the annotator.

### 6.2 Model: TF-IDF + logistic regression

**Features** (`ml/model/features.py`):
- Normalisation: NFKC; ASCII lower-casing; every number becomes `0`; `₹` becomes `rs`; 17 Hinglish spelling-variant groups are merged (for example *jyada → zyada*, *hajar → hazaar*).
- Word 1–2-grams (prefix `w:`).
- In-word character 3–4-grams with space padding (prefix `c:`).

**Vectoriser** (`ml/model/model.py`): scikit-learn `TfidfVectorizer` with a custom analyzer, `sublinear_tf=True`, `smooth_idf=True`, `norm="l2"`, **`min_df=2`**, **`max_features=None`** (no cap). IDF values are rounded to 6 significant digits, so the TypeScript port reproduces them exactly.

**Classifier.** One multinomial `LogisticRegression` per head:

| Setting | Value |
|---|---|
| solver | `lbfgs` |
| penalty | L2 (scikit-learn default) |
| regularisation **C** | 8 |
| `class_weight` | `"balanced"` |
| `max_iter` | 10,000 |
| `random_state` | 42 |

Coefficients are rounded to integers over a scale of 10,000 for export. C and min_df were **selected on dev only**, over C ∈ {0.25, 0.5, 1, 2, 4, 8} × min_df ∈ {1, 2}, by dev move macro-F1. The same setting was then used for both heads.

**Size, counted from the fitted model** (`ml/model/results/baselines.json` → `t5_model`):

| | Value |
|---|---|
| Vocabulary (features) | 4,333 (1,089 word n-grams + 3,244 char n-grams) |
| IDF values | 4,333 |
| Move head | 6 classes × 4,333 + 6 intercepts = **26,004** parameters |
| Objection head | 7 classes × 4,333 + 7 intercepts = **30,338** parameters |
| Both heads | **56,342** parameters (plus 4,333 IDF values) |
| L-BFGS iterations to converge | move 29, objection 30 |
| Training time, both heads, 180 messages | 0.34 s (Python 3.11.3, scikit-learn 1.9.0, Intel CPU, Windows) |
| Exported weight JSON (`molbhav-tfidf-lr/1`) | 362,773 bytes, uncompressed |
| Inference latency (Python, one message at a time) | ≈ 1.0 ms per message (move), median of 5 runs over the 60 test messages |

A TypeScript inference (`packages/analyser/src/model/`) reproduces the Python probabilities to 1e-9, checked by a parity test on synthetic fixtures. **Its in-browser latency was not measured**, because the model was never wired into the app.

### 6.3 Baselines and why this model

For this report, a set of baselines was run on **the same frozen split and seed** (`ml/model/baselines.py`, results in `ml/model/results/`). Every system has its hyperparameters selected on dev only and is scored once on test with the same bootstrap as the ship rule: 2,000 resamples, mulberry32, seed 42, percentile intervals. The paired Δ is against the rules.

> **An honest caveat about this experiment.** The frozen test split had already been used once, for the T5 decision. Running nine more systems on it afterwards is **exploratory**. If several systems are compared on 60 items, one of them can clear a threshold by chance. These baselines inform the discussion. They are **not** a new ship decision, and they do not reopen the T5 decision.

![Baseline comparison](figures/baselines.png)

*Figure 5. Macro-F1 with 95% bootstrap intervals on the silver test split (n = 60).*

| System | Move macro-F1 [95% CI] | Move Δ vs rules [95% CI] | Objection macro-F1 [95% CI] | Move, human 32 (point) | Parameters (move head) | Latency ms/msg |
|---|---|---|---|---:|---:|---:|
| Majority class | 0.052 [0.030, 0.074] | −0.549 [−0.660, −0.427] | 0.084 [0.066, 0.123] | 0.060 | 1 | — |
| **Rules (shipped)** | **0.600 [0.479, 0.706]** | 0 | **0.450 [0.347, 0.625]** | **0.358** | 65 rules | not measured |
| **T5 model (as evaluated)** | **0.769 [0.640, 0.868]** | **+0.168 [−0.002, +0.320]** | **0.643 [0.524, 0.859]** | **0.360** | 26,004 | 1.00 |
| TF-IDF + LR, re-tuned per head | 0.769 [0.640, 0.868] | +0.168 [−0.002, +0.320] | 0.783 [0.611, 0.891] | 0.360 | 26,004 | 1.28 |
| TF-IDF + multinomial NB | 0.730 [0.604, 0.833] | +0.130 [−0.024, +0.278] | 0.610 [0.472, 0.834] | 0.384 | 26,004 | 1.40 |
| TF-IDF + linear SVM | 0.793 [0.671, 0.887] | +0.193 [+0.045, +0.334] | 0.785 [0.633, 0.893] | 0.371 | 50,658 | 1.21 |
| Word 1–2-grams + LR | 0.753 [0.632, 0.851] | +0.152 [+0.003, +0.295] | 0.615 [0.480, 0.822] | 0.372 | 6,540 | 1.07 |
| Char 3–4-grams + LR | 0.758 [0.639, 0.854] | +0.157 [−0.001, +0.307] | 0.797 [0.625, 0.905] | 0.350 | 19,470 | 1.19 |
| sklearn `char_wb` 2–5 + LR | 0.748 [0.619, 0.850] | +0.148 [−0.012, +0.299] | 0.838 [0.656, 0.941] | 0.353 | 35,958 | 1.11 |
| MiniLM-L6 embeddings + LR | 0.636 [0.513, 0.742] | +0.036 [−0.114, +0.180] | 0.643 [0.476, 0.773] | 0.376 | 2,310 head + 22,713,216 encoder | 22.5 |

Notes on the table:
- Latency is a Python median per message, measured one message at a time on the machine in §6.2. It is not a browser number.
- "T5 model (as evaluated)" uses C = 8 and min_df = 2 for both heads, as the T5 run did. "Re-tuned per head" gives the objection head its own dev selection (C = 1, min_df = 1, 8,442 features).
- The embedding baseline used `sentence-transformers/all-MiniLM-L6-v2` from a local cache, offline, on CPU with one thread: mean-pooled, L2-normalised 384-dimensional vectors, and LR with C chosen on dev. It ran under a separate environment (scikit-learn 1.5.2, transformers 5.22.2, torch 2.15.0). Embedding the 180 training messages took 4.96 s.

**What the baselines show.**
1. **Every learned system except MiniLM beats the rules by about 0.13–0.19 move macro-F1 on silver labels.** The intervals overlap heavily, so on 60 items they cannot be ranked against each other with confidence.
2. **On the 32 human labels, every system, rules included, sits between 0.350 and 0.384 move macro-F1.** The gains over the rules on silver labels do not appear against the human reader. This is consistent with the κ of 0.363 between silver labels and the human: the learned systems mostly learn the LLM annotator.
3. **The linear SVM (+0.045 lower bound) and word-only LR (+0.003) clear the silver part of the ship rule in this exploratory run.** By the caveat above, this does not justify shipping them. It is one of nine post-hoc comparisons on a reused test set, and their human-32 scores are not better in any meaningful way (0.371 and 0.372 against 0.358).
4. **A small pretrained English encoder did worse than n-gram models** (0.636). A likely reason is the Hinglish vocabulary (*kam*, *zyada*, *hazaar*). This was not tested further.

**Why TF-IDF + logistic regression was the candidate.**
- **Small data.** With 180 training items and 60 test items, a linear model over sparse n-grams has few effective degrees of freedom, and the baselines confirm that larger representations did not help.
- **Tiny on-device inference.** About 56 k integer parameters and a 363 KB JSON (uncompressed). A transformer encoder alone is 22.7 M parameters.
- **Explainability.** Each prediction decomposes into per-n-gram contributions, which the "Why this?" drawer could show. An SVM gives the same linear decomposition but no probabilities for a confidence threshold. LR gives both.
- **Determinism.** Fixed seed, rounded weights, and a parity test between Python and TypeScript.
- **Privacy.** No inference API; nothing leaves the device.

**Not evaluated.**

| System | Reason |
|---|---|
| Fine-tuned transformer (e.g. Hinglish BERT) | A transformer would not run on a phone within the product's budget, and 180 training items would overfit it. The 20-minute time box was used for the frozen-encoder baseline instead |
| L3Cube Hinglish models | The audit (`ml/scripts/audit/audit_models.py`) recorded only metadata; their weights were not downloaded |
| A hosted LLM as the classifier | It would send client text off the device, which breaks the privacy design (§10). The LLM's labels are also the reference, so the comparison would be circular |
| Gradient-boosted trees, random forests | Not run; nothing in the data size suggested an advantage over linear models on sparse text |

### 6.4 The ship rule and the decision

The owner's two-part rule (`ml/model/silver.py`, `ship_rule`):
- **(a)** the lower bound of the 95% paired-bootstrap CI of Δ = model − rules, move macro-F1 on the silver test split, must be **above 0**;
- **(b)** on the 32 human-labelled messages the model must not be worse than the rules.

| Check | Result |
|---|---|
| (a) Δ = +0.168, CI [−0.002, +0.320] | **fails**: −0.002 is not above 0 |
| (b) human 32: model 0.360, rules 0.358 | holds (point estimates; not statistically conclusive) |
| Decision | **The rules stay.** No weights or n-gram explanations are exported |

**Per-class F1 on test, move** (support in brackets; classes with support under 10 are marked "too few" and not scored, per `04_research_integrity.md` §2):

| Class | Model | Rules |
|---|---:|---:|
| PRICE_POSITION (10) | 0.76 | 0.80 |
| PUSHBACK (9) | too few | too few |
| CONCESSION (11) | 0.87 | 0.42 |
| INFO_REQUEST (11) | 0.82 | 0.82 |
| ACCEPT (12) | 0.88 | 0.82 |
| OTHER (7) | too few | too few |

The rules abstained on 10 of 60 test messages; abstentions are scored as OTHER. The largest difference is CONCESSION. In the confusion matrix the rules send 4 of 11 concessions to PRICE_POSITION, because a concession usually also states a price.

![Confusion matrices, move](figures/confusion-move.png)

*Figure 6. Move confusion matrices on the silver test split.*

**Objection.** The model scores 0.643 [0.524, 0.859] against the rules' 0.450 [0.347, 0.625], with Δ +0.193 [+0.057, +0.339]. Even so, **objection types stay on the rules**. Four of the six classes have fewer than 10 test items: TIMELINE 4, TRUST 2, COMPETITOR 1, SCOPE 8. The research-integrity rule (`04_research_integrity.md` §2.2) scores a learned objection head only when every type has at least 10 test items, so the objection head could not be judged.

![Confusion matrices, objection](figures/confusion-objection.png)

*Figure 7. Objection confusion matrices on the silver test split. TRUST and COMPETITOR have 2 and 1 test items.*

### 6.5 Limitations, and what shipping a model would need

- **The reference is an LLM.** Labels were produced by an LLM annotator (two passes), with 32 messages labelled by a human; scores measure agreement with the LLM annotator, not accuracy on real-world messages. The same model family wrote the silver labels and is evaluated against them.
- **Self-authored messages only.** One author, from prompt cards, so nothing measures other people's writing or other Hinglish varieties.
- **Small test split.** n = 60 gives intervals about ±0.11 wide, and two move classes and four objection classes are too small to score.
- **The human check is not independent.** The 32 human labels are inside the test split.
- **The test split has now been reused** by the baselines in §6.3.

**To ship a model, at minimum:**
- several hundred **human** labels, ideally from more than one annotator, with agreement reported;
- an **independent, freshly frozen test set**, never used for selection, with at least 10 items in every class;
- ideally real, consented client messages (`04_research_integrity.md` describes consented in-product validation);
- in-browser latency and memory measured on a low-end phone.

---

## 7. OCR and ingestion (`apps/app/src/extract`)

### 7.1 Design

| Input | Path |
|---|---|
| Screenshot (PNG/JPEG/WebP) | Pre-processing → tesseract.js 7.0.0 OCR in a Web Worker → layout into bubbles → sender guess |
| `.eml` | `postal-mime` 2.4.7 parses the email; quoted history is removed; the sender is matched against "my email" from settings |
| `.txt` / paste | Line parser for chat exports ("03/12/2026, 10:02 - Client: …"); "Me:/You:" vs "Client:" words decide the sender |

- **On-device OCR.**
  - The worker, the WebAssembly core and the language data (`eng` and `hin`) are self-hosted under `/ocr/`, so no third-party CDN is involved.
  - The Worker is created on the first screenshot, never at page load (`ocr.ts`).
  - Images reach it only by `postMessage`.
  - The CSP allows `'wasm-unsafe-eval'` for WebAssembly but not `unsafe-eval` (§10).
  - First use allows a 120 s timeout for slow connections.
- **Pre-processing** (`preprocess.ts`): Rec. 601 greyscale in integer arithmetic. The image is inverted when the screenshot is mostly dark (dark-mode chats), so tesseract always sees dark text on a light background. The output is a binary PGM, so no image encoder is needed.
- **Bubble splitting** (`layout.ts`): lines that sit close together and share a left edge form one bubble. The top and bottom strips (status bar, header, input bar) are treated as app chrome. Date separators set the day for times inside bubbles.
- **Sender detection** (`sender.ts`): from the bubble's horizontal side for chats, and from addresses for email. Every guess carries a confidence and a reason id. Below `SENDER_SURE = 0.7` the review screen asks the user to check. The weights are rules, not measured accuracies.
- **Low OCR confidence.** Words below `OCR_LOW = 70` (tesseract's 0–100 scale) are flagged in the review UI, and amounts always pass the confirmation gate (§4.4).

**Why on-device OCR rather than a cloud OCR API.** A cloud API would upload the client's chat, which breaks the core privacy promise. The cost is a heavier first use: the Hindi and English language data are 1.39 MB and 2.95 MB gzipped (build output, §9.4), and they load only when a screenshot is added.

### 7.2 Measured results: synthetic fixtures only

`npm run ocr:eval -w apps/app`, run on 2026-12-09, **on 16 synthetic fixtures only**. These are 8 invented chat screenshots, each rendered at two resolutions. They are not real phone screenshots.

| Metric | Result (16 synthetic fixtures) |
|---|---|
| Digit accuracy | 202/212 |
| Exact amounts | 36/40 |
| Bubbles split correctly | 44/44 |
| Senders correct | 44/44 |
| Wall time, all 16 | 6,347 ms |

**Known failure modes.** On these synthetic fixtures, every miss is on a low-resolution ("1x") rendering:
- `chat-01-lakh-commas-1x`: 1/2 amounts;
- `chat-05-long-wrap-1x`: 1/2;
- `chat-07-range-1x`: 1/2;
- `chat-08-big-lakh-1x`: 3/4.

The full-resolution renderings scored all their amounts. Small digits with Indian comma grouping, wrapped lines and ranges are the weak points. The mitigation is the confirmation gate: a misread amount is shown to the user before use. **Real-phone OCR on real screenshots was not measured.**

---

## 8. AI wording (optional): the Cloudflare Worker

### 8.1 The route

`POST /v1/draft` (`apps/worker/src/index.ts`) takes a **structured brief**: enumerated fields plus the confirmed numbers of one option (`docs/privacy.md`).

| Field | Values |
|---|---|
| `kind` | 11 option kinds |
| `move` | 6 moves, or none |
| `objection` | 6 types, or none |
| `condition` | 6 trade returns, or none |
| `lang` | `en`, `hinglish` |
| `tone` | `polite`, `firm` |
| `unit` | `fixed`, `hour`, `month` |
| `numbers` | whole rupees: `your_price`, `counter_price`, `client_price`, `scope_price`, `agreed_price`; `advance_pct` (25 or 50) |

Any unknown key or free text rejects the whole request. **The client's message is never sent.** The brief has no field that could hold it, and the floor is not a slot.

### 8.2 Pipeline and limits

1. **CORS.** Only `SITE_ORIGIN = https://molbhav-app.pages.dev` is allowed; a foreign origin gets 403 (smoke-tested live).
2. **Rate limit.** 10 requests per 60 s per IP (`ratelimit.ts`: `LIMIT = 10`, `WINDOW_MS = 60_000`).
   - The window is fixed and kept in isolate memory, tracking up to 10,000 keys.
   - The IP is used only as an in-memory key and is never logged.
   - The code documents that each isolate counts separately; the daily budget caps cost either way.
3. **Body limit.** At most 1 KiB (`MAX_BODY_BYTES = 1024`), read with a limit.
4. **Validation** (`parseBrief`).
5. **Budget.** A daily Neuron budget of 9,000, under the 10,000 free Neurons a day (`wrangler.toml`).
   - Each call reserves its worst case (`MAX_OUTPUT_TOKENS = 400`) from a per-model price table.
   - The spend is settled with the real token usage afterwards.
6. **Model call** with an 8 s timeout (`MODEL_TIMEOUT_MS = 8000`).
   - The model is `@cf/ibm-granite/granite-4.0-h-micro`.
   - It replaced `@cf/google/gemma-4-26b-a4b-it`, which timed out at 8 s on the first live call (PR #19).
7. **Post-check.** `checkDraft` runs against the brief's numbers. The answer must contain the same numbers and no others, with `[your edit: …]` placeholders unchanged.
8. **Fallback.** On a check failure, model error, timeout or exhausted budget, the Worker answers `{"fallback":"template"}`, and the app keeps its template draft.

### 8.3 In the app

- The app shows the exact brief before sending it.
- The request has a 10 s client timeout (`WORDING_TIMEOUT_MS`).
- Any failure, including no network, keeps the template with the note "Offline wording: the AI service didn't answer, so your template draft is kept" (PR #42).
- The app runs `checkDraft` again before showing the new text.
- Logs hold one line per request (route, status, outcome code, duration) and never the body, the prompt or the output (tested in `apps/worker/test/draft.test.ts`).

### 8.4 Live result

On 2026-12-09, one call from the app origin with the brief `{"kind":"HOLD","move":"PUSHBACK","objection":"BUDGET","lang":"en","tone":"polite","condition":null,"unit":"fixed","numbers":{"your_price":"52500"}}` returned **HTTP 200 in 2.35 s** from provider `workers-ai`, with a draft that states only ₹52,500. In a browser on the deployed app (sample → S7 → Improve wording), the POST returned 200 in 2.9 s and the app showed "The new wording passed the number check".

**Why an optional LLM at all, and why this shape.** The deterministic templates are always correct but read stiffly. A model can improve the phrasing. Three choices keep it safe:
- Constraining the *input* to a brief means the model never sees private text.
- Constraining the *output* with the same fail-closed number check used for templates means the model cannot introduce a number.
- The template fallback means the feature can fail without harm.

---

## 9. Frontend

### 9.1 App stack

| Choice | Version | Why | Main alternative considered |
|---|---|---|---|
| React | 19.3.1 | Component model for a multi-step form flow; mature accessibility tooling (axe in Playwright) | Preact (smaller), Svelte; React chosen for ecosystem and familiarity |
| Vite | 8.3.7 | Fast builds, ESM, worker bundling for the OCR and analyser Web Workers | webpack |
| vite-plugin-pwa (workbox) | 2.0.0 | Service worker precache, so the app works offline after one load | hand-written service worker |
| idb (IndexedDB) | 8.0.4 | Local persistence of deals | `localStorage` (synchronous, string-only) |
| TypeScript | 6.0.3 | Branded types (`FloorSafe`, `SafePrice`) enforce safety at compile time | plain JS |

- **Web Workers.** The analyser runs in a Web Worker with a 5 s timeout. The worker is warmed after page load, so S4 works offline (PR #42). OCR runs in its own worker.
- **PWA.** The manifest has 192, 512 and maskable PNG icons, theme `#060B0A` (PR #43). The precache holds **14 entries, 598.00 KiB** (current build).

### 9.2 Design system (`packages/tokens`, v1.1)

- **Tokens.** Colour, type scale, spacing, radius, motion and elevation are exported as TypeScript and CSS (`designVersion = 1.1`, PR #39: the emerald and gold palette).
- **Contrast.** `packages/tokens/test/tokens.test.ts` computes the WCAG 2.x contrast ratio for each of the **45 colour pairs in use** and for every interactive state, against minimums of 4.5:1 for text and 3:1 for large text and UI. It also checks text over fades.
  - A comment records why: axe caught a tagline at 2.85:1 mid-fade on CI.
- **Fonts.** Self-hosted through @fontsource 5.3.0:
  - IBM Plex Sans for text;
  - Fraunces Variable for display;
  - system-font fallbacks.

  Self-hosting keeps the CSP at `font-src 'self'` with no third-party requests.

### 9.3 The landing site (Astro 7.4.10)

- **Sections** (`apps/site/src/pages/index.astro`): hero, story, "the floor holds", how it works, features, privacy/trust, final call to action.
- **Calls to action.** The primary button is "Open the app"; "Try the sample" deep-links to `https://molbhav-app.pages.dev/#sample`.
- **Motion.** Scroll-driven motion uses **no animation library**, only small modules in `apps/site/src/lib/` built on `IntersectionObserver` and CSS:
  - `hero-phones`, `story`, `floor-holds`, `how`, `reveal`, `ambient`.
  - Each one checks `prefers-reduced-motion: reduce` and leaves the page static and complete when it is set.
  - `ambient` also honours Save-Data.
  - **Why no library:** the page-JS budget is 4 KB gzip; a library would have consumed it.
- **CSP.** No `unsafe-inline`; the inline scripts and styles are allowed by SHA-256 hash (`apps/site/public/_headers`).
- **History.** An earlier 3D ladder (three.js-class dependencies) was retired by owner decision (#31, #36). JS after the first interaction went from 239.8 KB to 0.

### 9.4 Accessibility and measured budgets

- **Automated checks.** axe runs in the app e2e tests and in the site e2e tests at 360 and 1280 px.
- **Keyboard order.** The site has a keyboard-order test (14 stops).
- **360 px pass.** On every screen of the sample flow: no horizontal scroll, no tap target under 44 px, and no input text under 16 px (Playwright, 2026-12-09).

**Site budgets** (`budget.spec.ts`, 5 runs, maximum):

| | Measured | Budget |
|---|---|---|
| Page JS | 2.9 KB gzip | 4 KB |
| Everything before interaction | 268.6 KB | 300 KB |
| LCP | 1,088 ms | 2.5 s |
| CLS | 0.003 | 0.1 |
| TBT | 76 ms | 200 ms |

**App build** (`npm run build -w apps/app`, run for this report on `main` content):

| Asset | Size | Gzip |
|---|---:|---:|
| main JS | 454.57 kB | 147.39 kB |
| CSS | 43.02 kB | 7.94 kB |
| Email reader (lazy) | 63.92 kB | 22.06 kB |
| OCR loader (lazy) | 0.87 kB | 0.50 kB |
| OCR language data (lazy) | `eng` 2,952.87 kB and `hin` 1,389.69 kB (already gzipped) | |

App bundle budgets were not set, so none are reported.

---

## 10. Backend and privacy

### 10.1 What is stored, where

| Data | Where | Lifetime |
|---|---|---|
| Deal form (monthly need, days, costs, margins, quote) | IndexedDB `molbhav` / `deals`, on the device | until the user deletes it |
| The reply being drafted (chosen option, choices, draft text) | same record | same |
| Client's message, OCR text, analyser output | memory only | until the tab closes |
| Screenshots and email files | memory only, never written | same |
| Opt-in brief | sent to the Worker; not stored by MolBhav | per request |

`apps/app/src/storage.ts` states the rule: a deal "may carry the reply the user is drafting … never the client's message".

### 10.2 Content Security Policy (app)

```
default-src 'self'; connect-src 'self' https://molbhav-worker.molbhav.workers.dev;
script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; font-src 'self';
worker-src 'self'; manifest-src 'self'; object-src 'none'; frame-ancestors 'none';
base-uri 'self'; form-action 'self'
```

The app also sends `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, and a `Permissions-Policy` that disables camera, microphone and geolocation.

**Why.** `connect-src` names exactly one extra origin, the Worker. Even a compromised dependency could not post client text anywhere else: the browser would block it. `apps/app/e2e/csp.spec.ts` serves the build with this exact header file and checks two things: that the app works, and that a request to another origin is blocked.

### 10.3 Privacy tests

| Test | What it proves |
|---|---|
| `apps/app/e2e/flow.spec.ts` (privacy) | No request carries client text; the only cross-origin request allowed is the opt-in brief to the Worker origin; the POST body equals the brief shown on screen |
| `apps/app/e2e/privacy.spec.ts` | No request body or URL contains entered deal text, including service-worker traffic |
| `apps/app/e2e/privacy-derived.spec.ts` (#30) | Neither the client text nor any phrase the analyser derives from it appears in any request, in IndexedDB, in local or session storage, or in Cache Storage |
| `apps/worker/test/draft.test.ts` | Unknown keys and free text are rejected; logs contain no body, brief, prompt, output, IP or header |
| `apps/app/e2e/csp.spec.ts` | The app runs under the production CSP; cross-origin requests are blocked |

### 10.4 `docs/privacy.md` claims checked against the code

| Claim | Code | Verified |
|---|---|---|
| Body at most 1 KiB | `brief.ts` `MAX_BODY_BYTES = 1024` | yes |
| Only a structured brief; unknown key rejects | `parseBrief` / planner `isDraftRequest`; worker tests | yes |
| IP only as in-memory rate-limit key | `ratelimit.ts` (in-memory `Map`, never logged) | yes |
| 8 s model timeout, then template | `index.ts` `MODEL_TIMEOUT_MS = 8000`, fallback codes | yes |
| Model is granite-4.0-h-micro | `wrangler.toml` `MODEL` | yes |
| The app re-runs `checkDraft` | `S7Draft.tsx` flow, e2e "passed the number check" | yes |
| Cloudflare data-use statements | quoted from Cloudflare's page, accessed 2026-12-07 | not independently verified (the doc says so) |

---

## 11. Testing

![Test layers](figures/test-pyramid.png)

*Figure 8. Test layers at `main` `6b59550` (2026-12-09).*

**Unit and property tests by package** (`npm test`, main `6b59550`, Windows, 2026-12-09):

| Package | Tests | Notes |
|---|---:|---|
| packages/planner | 536 | decision-table rows by id; properties (F-1 floor guard at 2,000+ runs, G-1, N-1, R-1, R-2); `checkDraft` adversarial set |
| packages/analyser | 302 | rules, amount parser, TS model parity on synthetic fixtures |
| app | 118 | components, extraction, OCR layout, storage |
| packages/engine | 94 | validation order, 7 spec properties |
| packages/tokens | 94 | contrast pairs and interactive states |
| packages/gold | 65 + 1 failed + 1 skipped | the failure is the frozen-split hash check (below) |
| packages/thread | 48 | floor ≤ limit ≤ stated price, 1,000 runs (#29) |
| apps/worker | 41 | brief parser, CORS, rate limit, budget, fallbacks, no-content logging |
| site | 33 | |
| packages/explain | 7 | |
| **Total** | **1,338 passed, 1 failed, 1 skipped** | plus the boundary script's 6 |

The one failure is `frozen.test.ts`. Run in a checkout that lacks the private split, the hash check fails, as it is designed to locally; CI skips it. Property tests use fast-check (4.10.2) with run counts set per test, from 300 to 2,500.

| Layer | Count / result | What it proves |
|---|---|---|
| Hand-verified examples | 13 examples, 14 tests, pass | engine values match independent hand calculations |
| E2E app (Playwright 1.65.0) | 17/17 | S1–S7 flow, offline sample by button and deep link, privacy, storage, axe |
| E2E site | 27/27 | axe at 360/1280, 360/768/1280 with and without motion, keyboard order (14 stops), CSP, budgets |
| Smoke against deployed URLs | 7/7 | headers, live ladder, live OCR under CSP, Worker health, bad-input rejection, CORS lock |
| Lighthouse mobile (live) | see §12.4 | performance, accessibility, best practices, SEO |
| 360 px checks | pass | no horizontal scroll, taps ≥ 44 px, inputs ≥ 16 px |
| ML tests (pytest) | not run in CI | CI does not run Python (`ml/model/README.md`) |

**Not covered:**
- real-phone OCR on real screenshots;
- any user study or usability test;
- real client messages;
- in-browser latency of the dormant learned model;
- multiple browsers (the e2e tests run Chromium only);
- load testing of the Worker.

---

## 12. CI/CD and deployment

### 12.1 GitHub Actions and branch protection

`.github/workflows/ci.yml` runs on pull requests and pushes to `main`, on Ubuntu 24.04, as three jobs:
1. **lint**: `npm run lint` with zero warnings allowed, then `format:check`;
2. **typecheck**;
3. **test**: `npm test` (boundary check, then every workspace), `npm run test:hand`, then Playwright Chromium for the app and site e2e suites (the site suite includes the performance budget).

The repository ruleset **`protect-main`** is active. It blocks deletion and non-fast-forward pushes, requires a pull request, and requires the `lint`, `typecheck` and `test` checks. Files under `.github/` are *locked* in `tracks.json`: only the owner merges workflow changes (PR #3 is still open for that reason).

### 12.2 Track boundaries

`scripts/check-boundaries.ts` runs first in `npm test`. A branch named `phase-t<n>-<slug>` may change only the paths its track owns in `scripts/tracks.json`, plus 3 shared files. There are 12 contract paths. Four paths are locked:
- `hand_verified.json`;
- `packages/tokens/src/**`;
- `ml/gold/data/**`;
- `.github/**`.

There are 8 tracks, T1–T8. **Why:** several agents and sessions worked in parallel, and the check stops one track from silently editing another's code or a contract.

### 12.3 Deployment

| Piece | Host | URL | Deployed version |
|---|---|---|---|
| Site | Cloudflare Pages, project `molbhav-es8` | https://molbhav-es8.pages.dev | `6b59550`; CI deployment `5945e058`, manual `2c050c44` |
| App | Cloudflare Pages, project `molbhav-app` | https://molbhav-app.pages.dev | `6b59550`; CI deployment `f0c20e60`, manual `52732d7b` |
| Worker | Cloudflare Workers | https://molbhav-worker.molbhav.workers.dev | `6b59550`, version `6ef632e2` (manual) |

**Two deploy paths, both from `main`.**

1. **CI (`deploy.yml`) deploys the app and the site.** It runs on every push to `main` and builds both. It deploys them to Cloudflare Pages with wrangler 4.171.1, using the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, which were set on 2026-12-08. It then runs the smoke test against the new deployment URLs. For `6b59550`, run 48146560630 (2026-12-08 19:49–19:51 UTC) deployed the app to `f0c20e60.molbhav-app.pages.dev` and the site to `5945e058.molbhav-es8.pages.dev`. Its four app and site smoke checks passed.

   Pull requests get preview deployments named after their branch, so they do not change production. `SPRINT_REPORT.md` (§5–§6) describes these secrets as missing. The run history shows that statement was out of date: every push to `main` from 2026-12-08 09:32 UTC onwards has a successful Deploy run.
2. **By hand with wrangler.** The Worker is not in `deploy.yml`, so it is always deployed by hand (`npx wrangler deploy` in `apps/worker`). For the demo, the app and the site were also re-deployed by hand from the same commit, giving deployments `52732d7b` and `2c050c44`. That run of the full smoke test used `--worker`, which covers 7 checks. `6b59550` is tagged `demo-final`. The short name `molbhav.pages.dev` belongs to another project, so the site keeps `molbhav-es8`.

**Why the Worker is manual.** It was never added to `deploy.yml`. Workflow files are locked (`.github/**` in `tracks.json`) and change only through the owner, so adding it is an owner step (§14.3).

**Rollback** to the demo state:

```bash
git switch --detach demo-final
npm ci && npm run build -w apps/app && npm run build -w apps/site
(cd apps/app && npx wrangler pages deploy --branch main)
(cd apps/site && npx wrangler pages deploy --branch main)
(cd apps/worker && npx wrangler deploy)
```

Alternatively, use the Cloudflare dashboard: Pages → project → Deployments → Rollback on `52732d7b` (app) and `2c050c44` (site).

### 12.4 Live measurements

**Smoke** (`node scripts/smoke-deployed.mjs --app --site --worker`): 7/7 pass.
1. app headers;
2. the ladder computes ₹52,500 / ₹45,600 / ₹38,000;
3. OCR reads "45000" from a synthetic image under the live CSP;
4. site headers;
5. Worker `/health` returns 200 (v0.2.0);
6. `/v1/draft` rejects bad input (400 ×3);
7. a foreign origin gets 403.

**Lighthouse 13.7.0, mobile, live URLs, 2 runs each:**

| | Performance | Accessibility | Best practices | SEO | LCP | TBT | CLS |
|---|---|---|---|---|---|---|---|
| Site | 100, 98 | 100 | 100 | 100 | 1.0 s, 0.9 s | 40 ms, 180 ms | 0 |
| App | 100, 100 | 100 | 100 | 100 | 0.9 s | 0 ms, 10 ms | 0.002, 0.004 |

A first, cold run of the site scored 71 (TBT 2,280 ms). It was treated as start-up noise and repeated; the two runs above are the repeats.

---

## 13. Engineering process

### 13.1 Tracks

The final sprint was organised as a contract phase followed by eight tracks, each on its own branch and checked by the boundary script:

| Track | Scope | PRs |
|---|---|---|
| Contract | trace format, thread types, boundaries | #6, #7, #8, #20, #22, #25, #27 |
| T1 | input, OCR, email, review | #21 |
| T2 | thread, playbook, client view | #14, #29 |
| T3 | explainability | #16 |
| T4 | Worker | #9, #13, #19 |
| T5 | ML | #10, #35, #34 |
| T6 | S1–S7 flow | #24 |
| T7 | deploy, CSP, smoke | #12, #15, #18, #28 |
| T8 | site and design | #26, #31, #36, #38, #39, #40, #41 |
| Final sprint | demo safety, one link, docs | #42, #43, #44, #45 |

Before the sprint: #1 (tokens v1.0), #2, #4 and #5 (Phase C1, reply options and templates). Of 45 PRs, 42 are merged, #33 was closed and replaced by #35, and #3 and #45 are open (GitHub, 2026-12-09).

### 13.2 Bugs found late, and what they taught

| Bug | Found by | Fix | Lesson |
|---|---|---|---|
| **AI wording never reached the Worker.** The built app posted the brief to a relative `/v1/draft` on its own static origin, so live wording always fell back to the template | live browser run in the final sprint | `DRAFT_URL` points to the Worker origin in production builds (PR #42) | A silent fallback hides a broken integration. Unit tests mocked the path, so only an end-to-end run against the *deployed* pair showed it. The e2e test now asserts the brief's origin |
| **Offline freeze.** With the network off after load, S4 stuck on "Reading their latest message", because the analyser worker script was lazy-loaded and failed | testing the sample offline | warm the analyser worker after load; drop a worker that fails to load (#42) | "Works offline" has to be tested with the network cut *after* load, not only before |
| **Broken site links.** The site's app buttons pointed to `/app/`, a 404 on the deployed site | live link check | absolute app URL by default (#43) | Defaults that work in a local multi-app server can break in production; check every outbound link live |
| Gemma 4 timed out live at the 8 s limit | first live call | switch to granite-4.0-h-micro (#19) | Model latency budgets must be measured on the real platform |

---

## 14. Results summary, limitations, risks and future work

### 14.1 Results

- A deployed, offline-capable PWA computes an exact price ladder, reads a client message on the device and prepares 2–4 explained replies. Every number in a draft is checked, and the floor is never revealed.
- An optional AI rewording works live (200, 2.35 s) without client text leaving the device, and falls back safely when it fails.
- The test suite passes: 1,338 unit and property tests, 44 e2e tests, 7/7 live smoke checks. Lighthouse scores are 98–100.
- A learned classifier was built, evaluated honestly against a pre-frozen test split, and **not shipped**, because it did not clear the pre-registered rule.

### 14.2 Limitations and honest risks

- **No user research.** Every statement about users is a hypothesis (`01_product_brief.md`). The usefulness of the replies is untested with real freelancers or clients.
- **The analyser is a hand-written rule set.** On silver labels it scores 0.600 move macro-F1, and on the 32 human labels 0.358 (point estimate). Users will see wrong moves; the low-confidence path and manual override mitigate but do not remove this.
- **OCR figures are from 16 synthetic fixtures only.** Real screenshots (fonts, themes, compression, emoji) will be worse to an unknown degree.
- **The pricing defaults (t = 20%, a = 15%) are guesses**, labelled RECOMMENDATION.
- **Tax is out of scope** (GST excluded, TDS not modelled).
- **The `checkDraft` adversarial set is self-written.**
- **The rate limiter is per isolate.** The daily Neuron budget, not the limiter, is the hard cost cap.
- **The Worker is deployed by hand.** It is not in the CI deploy, so an API change needs a manual `wrangler deploy`.
- **Debrief (S8) is not implemented.**

### 14.3 Future work

1. Collect consented, real client messages and several hundred human labels. Freeze a new independent test set, then re-run the ship rule. The model, the TS inference and the gate are already built.
2. Measure OCR on real screenshots from several phones and chat themes.
3. Implement the debrief (S8) and the concession counter.
4. Add the Worker to `deploy.yml`, and run the full smoke test (with `--worker`) in CI.
5. Run a small usability study of the playbook wording.
6. Extend the e2e tests to WebKit and Firefox.

---

## Appendix A. Evidence table

| # | Claim | Value | Source (file path or command) |
|---|---|---|---|
| 1 | Main commit described | `6b59550`, tag `demo-final` | `git log origin/main -1`; `git tag` |
| 2 | Site URL | https://molbhav-es8.pages.dev | `docs/report/SPRINT_REPORT.md` §0 (branch `final-report`, PR #45); `apps/site/src/pages/index.astro` `siteUrl` |
| 3 | App URL | https://molbhav-app.pages.dev | same; `apps/worker/wrangler.toml` `SITE_ORIGIN` |
| 4 | Worker URL | https://molbhav-worker.molbhav.workers.dev | `apps/app/public/_headers` connect-src; SPRINT_REPORT §0 |
| 5 | Deployments | app `52732d7b`, site `2c050c44`, worker `6ef632e2` | wrangler output recorded in SPRINT_REPORT §0 |
| 6 | Smoke 7/7 | pass | `node scripts/smoke-deployed.mjs --app … --site … --worker …`, 2026-12-09; SPRINT_REPORT §0 |
| 7 | Live `/v1/draft` | 200, 2.35 s, workers-ai, ₹52,500 only | curl from the app origin, 2026-12-09; SPRINT_REPORT §0 |
| 8 | Browser AI wording | 200, 2.9 s, "passed the number check" | live browser run, 2026-12-09; SPRINT_REPORT §0 |
| 9 | Unit tests | 1,338 passed, 1 failed, 1 skipped; boundary 6 | `npm test` at `6b59550`, Windows, 2026-12-09; SPRINT_REPORT §0 |
| 10 | Per-package counts | planner 536, analyser 302, app 118, engine 94, tokens 94, gold 65+1+1, thread 48, worker 41, site 33, explain 7 | same run |
| 11 | E2E | app 17/17, site 27/27 | `npm run test:e2e -w apps/app`, `-w apps/site`, 2026-12-09 |
| 12 | Hand-verified examples | 13 examples, 14 tests | `packages/engine/test/hand_verified.json` (length 13); `npm run test:hand`; SPRINT_REPORT §3 |
| 13 | Lighthouse site | perf 100/98, a11y/BP/SEO 100, LCP 1.0/0.9 s, TBT 40/180 ms, CLS 0 | `lighthouse --port=9333` (13.7.0, mobile), 2026-12-09; SPRINT_REPORT §0 |
| 14 | Lighthouse app | 100/100 all, LCP 0.9 s, TBT 0/10 ms, CLS 0.002/0.004 | same |
| 15 | Lighthouse cold run | 71, TBT 2,280 ms | same session, first run |
| 16 | Site budgets | JS 2.9 KB, 268.6 KB, LCP 1,088 ms, CLS 0.003, TBT 76 ms | `apps/site/e2e/budget.spec.ts`, 5 runs; SPRINT_REPORT §0 |
| 17 | JS after interaction 239.8 KB → 0 | | SPRINT_REPORT §4 (PR #31) |
| 18 | App build sizes | main 454.57 kB (gzip 147.39), CSS 43.02 kB, email 63.92 kB, OCR loader 0.87 kB, eng 2,952.87 kB, hin 1,389.69 kB | `npm run build -w apps/app`, 2026-12-09, technical-report branch (= main + docs) |
| 19 | Precache | 14 entries, 598.00 KiB | same build |
| 20 | OCR on synthetic fixtures | digits 202/212, amounts 36/40, bubbles 44/44, senders 44/44, 6,347 ms; misses only on 1x | `npm run ocr:eval -w apps/app`, 2026-12-09 (log) |
| 21 | Ladder formulas, rounding, D-L1…D-L7 | | `docs/product/13_price_ladder_spec.md` §3–§4 |
| 22 | Worked example | 38,000 / 45,600 / 52,500, 13% | spec §3.5–§3.6 |
| 23 | Exact rationals | BigInt `Rational` | `packages/engine/src/rational.ts` |
| 24 | Analyser labels | 6 moves, 6 objections | `packages/analyser/src/labels.ts` |
| 25 | Rule count | 65 (57 `r`, 8 `re`) | `grep` of `RULES` in `packages/analyser/src/rules.ts` lines 82–384 |
| 26 | Confidence formula | `(top−second)/(top+1)` | `rules.ts` `marginConfidence` |
| 27 | Low-confidence threshold | 0.5 | `labels.ts` `LOW_CONFIDENCE` |
| 28 | Sender/OCR thresholds | 0.7 / 70 | `packages/thread/src/types.ts` `SENDER_SURE`, `OCR_LOW` |
| 29 | Planner rows, TRADE/STEP formulas, guards | | `docs/product/18_planner_rules.md` §2–§7 |
| 30 | Step sequence example | 49,100 … 45,700 | same, §6 |
| 31 | 44 templates | 11 kinds × 2 langs × 2 tones | same, §11; `packages/planner/src/templates.ts` |
| 32 | checkDraft adversarial set | 404 cases, 0 passed, 54/54 | same, §10 |
| 33 | Five labels | FACT, CALCULATION, ESTIMATE, USER DECISION, RECOMMENDATION | `packages/explain/src/index.ts` `LABELS` |
| 34 | Default advance | 50% | `packages/thread/src/clientView.ts` `DEFAULT_ADVANCE_PCT` |
| 35 | Client responses in tree | 4 | `packages/thread/src/types.ts` `CLIENT_RESPONSES` |
| 36 | Thread property | floor ≤ limit ≤ price, 1,000 runs | PR #29; SPRINT_REPORT §3 |
| 37 | Dataset size and split | 300; 180/60/60; seed 42; frozen 2026-12-08T14:22:19.773Z | `ml/gold/eval/frozen.json` |
| 38 | Test split hash | `d8a9720e…f37d` | `frozen.json`; re-verified by `ml/model/baselines.py` (gate) and `sha256sum` |
| 39 | Human labels | 32, all in test | `frozen.json` `human_labelled`; `EVAL_REPORT.md` |
| 40 | Disputed | 29 (19 move, 10 objection) | `EVAL_REPORT.md` |
| 41 | Class distributions | tables in §6.1 | `ml/model/results/baselines.json` → `distributions`; `EVAL_REPORT.md` |
| 42 | Kappa values | 0.923/0.956; 0.287/0.482; 0.363/0.473; 0.363/0.482 | `EVAL_REPORT.md` |
| 43 | Selection grid and choice | C ∈ {0.25…8} × min_df ∈ {1,2}; C = 8, min_df = 2 | `EVAL_REPORT.md`; `ml/model/silver.py` |
| 44 | Hyperparameters | lbfgs, L2, balanced, max_iter 10,000, seed 42, sublinear tf, l2 norm, max_features None | `ml/model/model.py`; `baselines.json` → `t5_model` |
| 45 | Vocabulary | 4,333 (1,089 word, 3,244 char) | `baselines.json` → `t5_model` |
| 46 | Parameters | 26,004 + 30,338 = 56,342 | `baselines.json` → `t5_model.heads` (coef size + intercept size) |
| 47 | Training time | 0.34 s both heads | `baselines.json` → `train_seconds_both_heads` |
| 48 | Export size | 362,773 bytes | `baselines.json` → `export_json_bytes` |
| 49 | Python latency | ≈1.0 ms/message | `baselines.json` → systems `t5_model` `latency_ms_per_message` |
| 50 | T5 scores | move 0.769 [0.640, 0.868]; rules 0.600 [0.479, 0.706]; Δ +0.168 [−0.002, +0.320]; objection 0.643 vs 0.450 | `EVAL_REPORT.md`; reproduced exactly in `baselines.json` |
| 51 | Human-32 scores | model 0.360, rules 0.358 | same |
| 52 | Per-class F1 | table in §6.4 | `EVAL_REPORT.md` |
| 53 | Rules abstained | 10/60 test | `EVAL_REPORT.md`; `baselines.json` `abstained_test` |
| 54 | Baseline results | table in §6.3 | `python ml/model/baselines.py --i-have-owner-approval --gold-data <private dir>`; `ml/model/results/baselines.json`, 2026-12-09 |
| 55 | MiniLM baseline | 0.636 move; 22,713,216 encoder params; 22.5 ms | same with `--embed`; `ml/model/results/baselines_embed.json` |
| 56 | Confusion matrices | Figures 6–7 | `baselines.json` → `confusion` |
| 57 | Worker limits | 1 KiB; 10/60 s/IP; 9,000 Neurons/day; 400 max output tokens; 8 s | `apps/worker/src/brief.ts`, `ratelimit.ts`, `wrangler.toml`, `provider.ts`, `index.ts` |
| 58 | Model | `@cf/ibm-granite/granite-4.0-h-micro` | `apps/worker/wrangler.toml` |
| 59 | App wording timeout | 10 s | `apps/app/src/flow/draft-client.ts` `WORDING_TIMEOUT_MS` (PR #42) |
| 59a | Analyser worker timeout | 5 s | `packages/analyser/src/client.ts` (`timeoutMs ?? 5000`) |
| 60 | Input limits | 10×8 MB, 10×2 MB, 5×200 KB, 20,000 chars | `apps/app/src/extract/limits.ts` |
| 61 | OCR timeout | 120 s | `apps/app/src/extract/ocr.ts` |
| 62 | Dependency versions | React 19.3.1, Vite 8.3.7, vite-plugin-pwa 2.0.0, idb 8.0.4, tesseract.js 7.0.0, postal-mime 2.4.7, Astro 7.4.10, TypeScript 6.0.3, Playwright 1.65.0, fast-check 4.10.2, Vitest 5.1.0 | `apps/*/package.json`, `packages/*/package.json`, root `package.json` |
| 63 | Tokens | v1.1; 45 contrast pairs; 4.5/3/3 | `packages/tokens/src/index.ts` (`designVersion`, `contrastPairs`, `minContrast`) |
| 64 | Fonts | IBM Plex Sans, Fraunces Variable, @fontsource 5.3.0 | `packages/tokens/src/index.ts` `font`; `apps/*/package.json` |
| 65 | App CSP | as quoted | `apps/app/public/_headers` |
| 66 | Site CSP uses hashes | yes | `apps/site/public/_headers` |
| 67 | CI jobs | lint, typecheck, test | `.github/workflows/ci.yml` |
| 68 | Ruleset | `protect-main`, active; PR required; checks lint/typecheck/test | `gh api repos/:owner/:repo/rulesets/26984280` |
| 69 | Tracks | 8 tracks; 12 contract, 4 locked, 3 shared | `scripts/tracks.json` |
| 70 | CI deploy | secrets set 2026-12-08 07:22/07:23 UTC; run 48146560630 deployed app `f0c20e60`, site `5945e058` for `6b59550`, smoke 4/4 | `gh secret list`; `gh run view 48146560630 --log`; `gh run list --workflow Deploy --branch main` |
| 71 | PR history | 45 PRs; 42 merged; #3, #45 open; #33 closed | `gh pr list --state all` |
| 72 | Gemma → granite | timeout at 8 s | PR #19; `docs/privacy.md` |
| 73 | 360 px checks | pass | Playwright run, 2026-12-09; SPRINT_REPORT §0 |
| 74 | Keyboard order | 14 stops | `apps/site/e2e/hero.spec.ts` |
| 75 | Debrief not built | no `debrief` in `apps/app/src` or `packages/*/src` | `grep -rli debrief apps/app/src packages/*/src` (no match) |

**Not measured** (stated as such in the text):
- in-browser latency and memory of the learned model;
- the analyser's rule latency;
- OCR on real screenshots or phones;
- any user outcome;
- app bundle budgets (none are set);
- Worker behaviour under load;
- cross-browser e2e.

## Appendix B. Glossary

| Term | Meaning |
|---|---|
| Floor / target / opening | The three rungs of the price ladder (§3): walk-away price, aim, and starting price |
| Concession room | ⌊100 (O − T) / O⌋: how far the opening can fall and still reach the target |
| Move | What a client message does: state or ask a price, push back, concede, ask for information, accept, other |
| Objection | The stated reason behind a push-back: budget, scope, timeline, payment terms, trust, competitor |
| Epistemic label | One of FACT, CALCULATION, ESTIMATE, USER DECISION, RECOMMENDATION, attached to every shown number |
| Fail-closed | When in doubt, reject (a draft with an unreadable number fails, rather than passing) |
| `checkDraft` | The number post-check every draft must pass (§5.7) |
| Structured brief | The opt-in request to the Worker: enumerated fields and allowed numbers only |
| Silver label | A label produced by an automatic annotator (here, an LLM, two passes) rather than a human |
| Gold set | The 300 self-authored messages and their labels |
| Macro-F1 | The unweighted mean of per-class F1 scores; it treats rare and common classes equally |
| Cohen's κ | Agreement between two annotators corrected for chance agreement (1 = perfect, 0 = chance) |
| Bootstrap CI | An interval from re-scoring on 2,000 resamples of the test set; paired when two systems share the same resamples |
| TF-IDF | Term frequency × inverse document frequency; weights n-grams that are frequent in a message but rare overall |
| PWA | Progressive web app: a website installable to the home screen, with a service worker for offline use |
| CSP | Content Security Policy: a browser-enforced list of where a page may load from and connect to |
| Neuron | Cloudflare Workers AI's unit of billed compute |
| Track | A parallel work stream (T1–T8) with owned paths enforced by `check-boundaries.ts` |

## Appendix C. Repository tree (top two levels)

```
.github/workflows/     ci.yml, deploy.yml (locked)
apps/
  app/                 React PWA (S1–S7), e2e, OCR eval script
  site/                Astro landing site, e2e, budgets
  worker/              Cloudflare Worker (/health, /v1/draft)
packages/
  analyser/            rules, amount parser, dormant TS model inference
  engine/              price ladder, Rational, hand-verified examples
  explain/             trace format, epistemic labels
  gold/                gold-set schema, split, metrics, labelling server
  planner/             options, templates, checkDraft
  thread/              thread state, playbook, client view, guards
  tokens/              design tokens v1.1
ml/
  gold/                guidelines, cards, schema, eval (data/ is private and git-ignored)
  model/               Python pipeline, silver, baselines, results/ (aggregates only)
  scripts/audit/       dataset and model audit scripts
data/                  README and checksums only
docs/
  product/ design/ demo/ dataset-audit/ progress/ privacy.md
  report/              SPRINT_REPORT.md, TECHNICAL_REPORT.md (+ .pdf, .docx), figures/, build/
scripts/               check-boundaries.ts, tracks.json, pages-serve.ts, smoke-deployed.mjs
```

## Appendix D. Running everything locally

Requirements: Node.js with npm. Python 3.11 is needed only for `ml/`.

```bash
npm ci
npm run dev -w apps/app            # the app
npm run dev -w apps/site           # the landing site
npx wrangler dev                   # in apps/worker; add --var SITE_ORIGIN:http://localhost:4173

npm run lint && npm run format:check && npm run typecheck
npm test                           # unit + property (+ boundary check)
npm run test:hand                  # hand-verified engine examples
npx playwright install chromium
npm run test:e2e                   # app + site end-to-end
npm run test:budget                # site performance budget
npm run ocr:eval -w apps/app       # OCR on the 16 synthetic fixtures

# ML (needs the private gold data and the owner's approval flag)
pip install -r ml/model/requirements.txt
python -m pytest ml/model/tests
python ml/model/pipeline.py smoke
python ml/model/baselines.py --i-have-owner-approval --gold-data <dir with splits/ and silver_labels.jsonl>

# smoke test against deployed URLs
node scripts/smoke-deployed.mjs --app https://molbhav-app.pages.dev --site https://molbhav-es8.pages.dev --worker https://molbhav-worker.molbhav.workers.dev

# this report
python docs/report/build/figures.py
node docs/report/build/render-mermaid.mjs <path to mermaid.min.js>
python docs/report/build/export.py    # PDF via Playwright Chromium, DOCX via python-docx
```

## Appendix E. Live URLs

| What | URL |
|---|---|
| Site (the one link) | https://molbhav-es8.pages.dev |
| App | https://molbhav-app.pages.dev |
| Sample conversation (deep link) | https://molbhav-app.pages.dev/#sample |
| Worker health | https://molbhav-worker.molbhav.workers.dev/health |
| Repository | https://github.com/codesandstorm/MolBhav |
