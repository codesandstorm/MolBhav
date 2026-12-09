# MolBhav: Technical Report

Version 1.1, 2026-12-09 (Part II, sections 15–22, added the same day). Repository state described: `main` at `6b59550` (tag `demo-final`), plus the baseline experiment added with this report. Every number in this document has a row in the Evidence table (Appendix A) that names the file or command it comes from. Where something was not measured, the text says "not measured".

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

**Size, counted from the fitted model** (`ml/results/baselines/baselines.json` → `t5_model`):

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

For this report, a set of baselines was run on **the same frozen split and seed** (`ml/model/baselines.py`, results in `ml/results/baselines/`). Every system has its hyperparameters selected on dev only and is scored once on test with the same bootstrap as the ship rule: 2,000 resamples, mulberry32, seed 42, percentile intervals. The paired Δ is against the rules.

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
| Site | Cloudflare Pages, project `molbhav` (served at `molbhav-es8.pages.dev`) | https://molbhav-es8.pages.dev | `6b59550`; CI deployment `5945e058`, manual `2c050c44` |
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

# Part II. Design rationale and component detail

Sections 15–22 were written from the code at the branch head. Every file path named here exists in the repository (checked by the script in §22.3). If a decision is not recorded in a document, the text says **"rationale inferred from the code"**, so no history is invented. A feature the code lacks is marked **not implemented**. A number that was not measured is marked **not measured**. Evidence rows 76 onward in Appendix A cover the facts in these sections.

## 15. Why this pipeline and these features

### 15.1 The full pipeline

![Full pipeline](figures/pipeline.png)

*Figure 9. Every step from input to final draft, labelled **on-device**, **deterministic** or **optional network** (`docs/report/figures/pipeline.mmd`). The network is reached in only two ways:*
- *the dashed "Improve wording" step, which runs only when the user presses "Send this brief";*
- *the first fetch of the OCR files from the app's own origin.*

**Code locations for each step:**
- **Input, extraction, review:** `apps/app/src/extract/`.
- **Understand:** `packages/thread/src/understand.ts` runs the rules in `packages/analyser/src/rules.ts`.
- **Ladder:** `packages/engine/src/ladder.ts`.
- **Playbook:** `packages/thread/src/playbook.ts` together with `packages/planner/src/plan.ts`.
- **Explanations:** `packages/explain`.
- **Template draft and check:** `packages/planner/src/draft.ts` and `check.ts`.
- **Optional wording:** `apps/app/src/flow/draft-client.ts`, which calls `apps/worker`.

The app has seven screens, S1–S7:

| Screen | What it does |
|---|---|
| S1 | Add conversation |
| S2 | Extract |
| S3 | Review |
| S4 | Understand |
| S5 | Playbook |
| S6 | Why this? |
| S7 | Draft and check |

### 15.2 Feature by feature

Each paragraph below covers the same four things:
1. the problem the feature solves;
2. why it sits where it does in S1–S7;
3. the alternative that was rejected;
4. the source.

**Input by screenshot, .eml, .txt or paste (S1).**
- **Problem:** freelancers bargain in WhatsApp, Instagram DMs and email, so the conversation already exists in one of these forms. Retyping it is slow and error-prone.
- **Placement:** input is the first step because everything after it works on a single list of messages (`ThreadMessage[]`, built by `apps/app/src/extract/build.ts`).
- **Rejected:**
  - reading the user's mailbox or WhatsApp through an API or login. That would need OAuth and server-side access to private messages, which contradicts the on-device promise in `docs/privacy.md`;
  - PDF and .docx. Only png/jpeg/webp images, .eml, .txt and paste are accepted (`apps/app/src/extract/limits.ts`).
- **Size limits** (`limits.ts`):

  | Input | Limit |
  |---|---|
  | Screenshots | 10 files × 8 MB |
  | Emails | 10 × 2 MB |
  | Text files | 5 × 200 KB |
  | Paste | 20,000 characters |

  The limits keep the OCR and parse time bounded on a phone. Rationale inferred from the code.

**On-device OCR (S2).**
- **Problem:** a screenshot has to become text without the image leaving the device.
- **Placement:** OCR runs only for images, in a separate Web Worker (`apps/app/src/ocr.worker.ts`). The page stays responsive, and the roughly 3 MB English model loads only when a screenshot is added.
- **Rejected:**
  - **Cloud OCR** (Google Vision, AWS Textract, Azure). The client's messages would go to a third party, which breaks the privacy claim.
  - **A CDN-hosted tesseract.** It would need a third-party origin in the CSP. Instead, the files are served from the app's own origin at `/ocr/` (`apps/app/scripts/ocr-assets.ts`).
- **Measured** (§16.4): synthetic fixtures only.

**The amount gate (S3).**
- **Problem:** a single misread digit (₹45,000 read as ₹46,000) corrupts every later number.
- **Placement:** before analysis. Nothing reaches S4 until every amount is confirmed (`amountsConfirmed()` in `apps/app/src/extract/review.ts`).
- **What the user sees:**
  - each amount carries a confidence, computed as parser certainty × OCR certainty (`apps/app/src/extract/amounts.ts`);
  - low-confidence spans are highlighted (`OCR_LOW = 70`).
- **Rejected:** auto-accepting high-confidence amounts. The code requires a confirmation for every amount regardless of confidence (rationale inferred from the code; the matching design rule is the USER DECISION label on every amount, `apps/app/test/extract/thread.test.ts` "the review gate").

**Understand (S4).**
- **Problem:** turn the client's latest message into a move and an objection that the planner can act on.
- **Method:** 65 deterministic rules (`packages/analyser/src/rules.ts`) run in a Web Worker (`apps/app/src/analyser.worker.ts`). The result is shown with its evidence and with "may be wrong: change anything that is". The user can correct it before the playbook uses it.
- **Rejected:** the learned TF-IDF model of §6. It was evaluated and not shipped, because the lower bound of its improvement over the rules was below zero (§6.4). An LLM classifier was also rejected: it would send the message off the device.

**The ladder.**
- **Problem:** the freelancer needs a walk-away floor, a target and an opening price computed from their own costs. The client's number should not be the anchor.
- **Placement:** the ladder is computed from the user's setup (costs, days or hours, margin), independently of the conversation. It feeds S5 (Figure 9).
- **Method:** exact BigInt rational arithmetic (`packages/engine/src/rational.ts`), so rounding is deterministic and can be verified against the 13 hand-checked examples.
- **Rejected:** floating-point arithmetic (§3.2).

**The playbook (S5).**
- **Problem:** "What do I say next?" This is the core question.
- **Method:** `buildPlaybook` (`packages/thread/src/playbook.ts`) combines the S4 result, the ladder and the thread state into:
  - two to four ranked replies (planner decision table, `docs/product/18_planner_rules.md`);
  - a response tree;
  - an offer-and-ask exchange;
  - a walk-away line;
  - the client's view.
- **Rejected:** a single "best reply". Several ranked options keep the decision with the user (the RECOMMENDATION label, not FACT).

**The response tree.**
- **Problem:** the freelancer should know before sending what they will say if the client then accepts, pushes back, goes quiet or makes a counter-offer.
- **Method:** four client responses (`CLIENT_RESPONSES` in `packages/thread/src/types.ts`), with ids `playbook.tree.<path>` (`treeId` in `playbook.ts`). The tree is two steps deep (§5.4).
- **Rejected:** a deeper tree. Rationale inferred from the code: every node is another reply that must pass the floor guard and `checkDraft`.

**Offer-and-ask.**
- **Problem:** a concession given for nothing teaches the client to push again.
- **Method:** `exchangeFor` (`playbook.ts`) pairs each price step with something asked in return. The condition depends on the objection: payment milestones, a smaller scope, or a larger advance (default 50%, `DEFAULT_ADVANCE_PCT` in `packages/thread/src/clientView.ts`).
- **Guard:** the first-ranked reply is never a price cut with nothing asked back. STEP and MEET options are flagged `unconditionalConcession`, and rule G-1 moves the first option without that flag to the top (`firstSafe` in `packages/planner/src/plan.ts`). TRADE options carry a condition, whose wording comes from `CONDITION_TEXT` in `packages/planner/src/templates.ts`.
- **Rejected:** leading with a discount that has no condition attached.

**Walk-away.**
- **Problem:** the user needs one line that marks where they stop, never below the floor.
- **Method:** `Playbook.walkAway` (`packages/thread/src/types.ts`) holds a floor-safe price, a line and an explanation id (`WALKAWAY_ID`). It is shown "for you only" on S5.
- **Rejected:** sending the floor to the client. The floor never appears in a client-facing template; the guard is the 1,000-run property in `packages/thread/test/properties.test.ts`.

**The client's-view panel.**
- **Problem:** a reply should be checked from the reader's side: what the client sees and which numbers they learn.
- **Method:** `clientView` (`packages/thread/src/clientView.ts`) produces a client-safe summary whose numbers come only from the allowed set (`summaryAllowed`).
- **Rejected:** an AI-written "what the client thinks" estimate. That would be a prediction labelled as fact. Rationale inferred from the code: the panel is built from the plan only.

**The Why drawer (S6).**
- **Problem:** every number and recommendation must be traceable, or the user cannot trust or correct it.
- **Method:** `apps/app/src/components/WhyDrawer.tsx` shows the trace from `packages/explain` and one of five labels: FACT, CALCULATION, ESTIMATE, USER DECISION or RECOMMENDATION.
- **Placement:** it opens from any number on S4–S7, rather than living on a separate screen.
- **Tested:** `apps/app/test/flow.test.tsx` ("every number and recommendation opens T3's Why drawer") and `apps/app/test/labels.test.tsx` ("no unlabelled number can render").

**Draft plus post-check (S7).**
- **Problem:** the reply text must be usable as it stands and must never state a wrong or private number.
- **Method:**
  - a template is chosen from 44 (`packages/planner/src/templates.ts`: 11 kinds × 2 languages × 2 tones), and only allowed numbers are filled in;
  - the user may edit it;
  - every version is re-checked by `checkDraft` (`packages/planner/src/check.ts`). The check fails closed on any number outside the allowed set, and it passed 0 of 404 adversarial cases (row 32).
- **Rejected:** free-text generation as the primary path. The template is always available offline, and the AI is optional.

**Improve wording (S7, optional).**
- **Problem:** templates read stiffly.
- **Method:** the user can send a brief to an LLM that rewords the template (§20).
- **Placement:** last, after a valid draft already exists, so a failure costs nothing.
- **Rejected:**
  - sending the conversation to the LLM;
  - an LLM that chooses the price.

  The brief carries only labels, the language, the tone and the approved numbers (`apps/worker/src/brief.ts`).

**The sample conversation.**
- **Problem:** a first-time visitor, a judge or a demo audience needs to see S1–S7 without supplying a real chat.
- **Method:** `apps/app/src/extract/sample.ts` holds an invented WhatsApp-style chat that ends with "₹30,000 … Another designer quoted less". It goes through the same text path as a paste, with no OCR and no network. It opens from a button on S1 or the `#sample` deep link.
- **Tested:** two e2e tests run it offline (§17.3).
- **Rejected:** a pre-rendered demo. It would not exercise the real code.

**PWA and offline use.**
- **Problem:** freelancers prepare replies on phones with patchy connections. A deal tool that needs the network also fails the privacy promise.
- **Method** (`vite-plugin-pwa` in `apps/app/vite.config.ts`):
  - precaches every JS, CSS and HTML file: 14 entries, 598.00 KiB (row 19);
  - `autoUpdate` registration;
  - OCR files are excluded from the precache and cached on first use (`CacheFirst`, cache `molbhav-ocr`, 20 entries).
- **Rejected:**
  - precaching OCR, which would add about 3 MB for English plus 1.4 MB for Hindi on every install (row 18);
  - a native app, for which no build exists.

## 16. Extraction: libraries and method

### 16.1 Libraries

| Library | Version | Licence | Purpose | Why chosen | Rejected |
|---|---|---|---|---|---|
| tesseract.js | 7.0.0 | Apache-2.0 | OCR engine and worker | Runs fully in the browser (WebAssembly). Self-hostable, so the CSP needs no CDN. Has Hindi data | Cloud OCR APIs (privacy); a CDN build (third-party origin) |
| tesseract.js-core | 7.0.0 | Apache-2.0 | WebAssembly core; only the three LSTM variants are shipped | `ocr-assets.ts` copies the relaxed-SIMD, SIMD and plain builds; tesseract.js picks one at run time | The legacy (non-LSTM) cores: the app always runs OEM 1 |
| @tesseract.js-data/eng, /hin | 1.0.0 | MIT | Language data (`best_int`) | Packaged on npm, so the build copies it without a download step | Fetching from tessdata on GitHub at run time |
| postal-mime | 2.4.7 | MIT-0 | Parsing .eml (MIME, encodings, HTML part) | Browser-native, no Node built-ins, no dependencies | Writing a MIME parser by hand; Node-only parsers such as mailparser |
| Own code | — | — | Pre-processing, layout, chat splitting, quote and signature stripping, sender guess, amounts | Domain-specific rules (WhatsApp formats, Indian amounts), testable on fixtures | — |

Versions and licences come from `package-lock.json` (rows 90–91).

### 16.2 The four ingestion paths, step by step

**Screenshot.**
1. Check type and size: png/jpeg/webp, at most 8 MB, up to 10 files (`limits.ts`).
2. `createImageBitmap` → `OffscreenCanvas`, inside the OCR worker (`ocr.worker.ts`).
3. Pre-processing (`apps/app/src/extract/preprocess.ts`):
   - Rec. 601 integer greyscale;
   - inverted when the mean brightness is below 128, so dark-mode screenshots read as dark-on-light;
   - output as a binary PGM.
4. Recognise with `createWorker(lang, 1 /* LSTM only */)`:
   - `lang` is `eng`, or `eng+hin` when the user ticks the Hindi box on S1 (`apps/app/src/extract/Input.tsx`);
   - assets come from `/ocr/` with `cacheMethod: 'none'`, so tesseract itself stores nothing in IndexedDB;
   - output is blocks with confidences (`toOcrPage`);
   - the timeout is 120 s (`OCR_TIMEOUT_MS`, `apps/app/src/extract/ocr.ts`);
   - on error the worker posts only the error name, never text.
5. Layout (`apps/app/src/extract/layout.ts`):
   - drop the top 8% and bottom 6% (app chrome);
   - line height = median line height; side tolerance = 6% of width;
   - lines centred within 8% of width and narrower than 60% become date or system lines;
   - group lines into bubbles by vertical closeness (< 1 line height) and shared alignment (left edge, or a right-aligned short last line);
   - a time-only line closes a bubble, and tick-mark noise after the time is tolerated (`TRAILING_TIME`);
   - dates are read as "12 March 2026", "March 12, 2026" or "12/03/2026".
6. Sender from the bubble side (`apps/app/src/extract/sender.ts` `fromBubbleSide`):
   - right side = me;
   - confidence = 0.5 + 0.45 × min(1, |offset| / 0.25).
7. Amounts (§16.3), then build (`build.ts`):
   - order by time when every group has a time;
   - de-duplicate overlapping screenshots, keeping the copy that has a time.
8. S3 review gate.

**.eml.**
1. Up to 10 files, each at most 2 MB.
2. `PostalMime.parse(…, { attachmentEncoding: 'arraybuffer' })` (`apps/app/src/extract/email.ts`). Attachments are ignored.
3. Body = the text part. Otherwise the HTML part goes through `htmlToText`:
   - script, style and head are removed;
   - blockquote becomes `>` lines;
   - br, p, div, li, tr and h become line breaks;
   - remaining tags are stripped;
   - entities are decoded, for example `&#8377;` → ₹.
4. Split the quoted history into earlier turns (`splitQuote`, up to `MAX_DEPTH = 6`). Two header styles are recognised (`apps/app/src/extract/text.ts`):
   - "On … wrote:" (`QUOTE_HEADER`);
   - Outlook "From:/Sent:" blocks.
5. Strip signatures (`stripSignature`):
   - the RFC 3676 "-- " separator;
   - mobile footers;
   - a sign-off plus up to 4 short lines.
6. Assign senders. The top message's sender comes from the From address (`fromEmailAddress`):

   | Match | Confidence |
   |---|---|
   | me | 0.98 |
   | client | 0.9 |
   | my name | 0.85 |
   | unknown | 0.6 |

   Quoted turns take their sender from the quote header (`fromQuoteHeader`):

   | Match | Confidence |
   |---|---|
   | me | 0.95 |
   | client | 0.85 |
   | my name | 0.8 |
   | unknown | 0.55 |

   A turn with no header gets 0.5.
7. Amounts, build, review.

**.txt.**
1. Up to 5 files, each at most 200 KB.
2. Split the chat (`splitChat` in `text.ts`), trying in order:
   1. WhatsApp iOS export lines `[12/03/24, 10:15:32 AM] Asha: …`;
   2. WhatsApp Android lines `12/03/2024, 10:15 am - Asha: …`. Dates are day-first, and a two-digit year means 20xx;
   3. speaker-name lines, when at least two lines start with a name and a colon;
   4. otherwise, blank lines separate messages.

   Lines starting with `>` are dropped.
3. Sender from the speaker name (`fromSpeakerName`):

   | Speaker | Confidence |
   |---|---|
   | Words meaning me (`me`, `you`, `i`, `main`, `mai`, `myself`, `freelancer`) | 0.9 |
   | Words meaning the client (`client`, `customer`, `them`, `they`, `buyer`) | 0.9 |
   | The user's own name | 0.95 |
   | Another name, when the user's name is set | 0.85 |
   | A single name | 0.75 |
   | Unknown | 0.5 |
4. Amounts, build, review.

**Paste.** Identical to .txt after the 20,000-character check. The sample conversation enters here.

**Everywhere:** in S3 the user can flip any sender (`userToggle`, confidence 1) and edit any text (`setText` re-reads the amounts). The gate opens only when every amount is confirmed.

### 16.3 Amount reading

`apps/app/src/extract/amounts.ts` uses the analyser's amount parser (`packages/analyser/src/amount.ts`). That parser covers ₹/Rs/INR, lakh/crore/k/L/hazaar, Indian and Western digit grouping, number words and ranges.

The confidence shown is parser certainty × OCR certainty.

**Parser certainty:**

| Case | Value |
|---|---|
| No rupee value | 0.3 |
| Strong parse | 0.97 |
| Other parse | 0.7 |
| Hedged amount | × 0.95 |

**Flag multipliers:**

| Flag | Multiplier |
|---|---|
| paise | 0.8 |
| bad grouping | 0.4 |
| not INR | 0.9 |
| approximate | 0.8 |
| inexact | 0.5 |
| bare small number | 0.5 |
| range order | 0.3 |
| competing amounts | 0.9 |

The values are listed in rows 80–81. They are hand-set, not fitted to data; rationale inferred from the code.

### 16.4 Measured results (synthetic only)

Run with `npm run ocr:eval -w apps/app` on **16 synthetic fixtures only**, on 2026-12-09 (row 20):

| Measure | Result |
|---|---|
| Digits | 202/212 |
| Exact amounts | 36/40 |
| Bubbles | 44/44 |
| Senders | 44/44 |
| Time | 6,347 ms |

All misses were on the 1× (low-resolution) fixtures.

**Not measured:**
- real screenshots;
- real phones;
- non-WhatsApp apps;
- Hindi (Devanagari) accuracy;
- .eml files from real mail clients beyond the fixtures in `apps/app/test/extract/`.

### 16.5 Known failure modes

Each item is from the code and the fixtures:
- **Low-resolution (1×) screenshots** lose digits: all 10 missed digits were at 1×.
- **Layout rules are WhatsApp-shaped.** They assume left/right bubbles and centred date lines. Apps with avatars, reactions or threaded replies are **not measured**.
- **Ambiguous separators.** "45.000" could be a European thousands separator or a decimal, and is flagged as bad grouping. Ranges such as "40–50k" are flagged so that the user picks a value.
- **Speaker names that are not the user's name**, with no name set, give 0.75 confidence at best. Every turn may need a manual flip.
- **Email** quoted more than 6 levels deep is kept as one message. Forwarded mail and inline replies without a header get sender confidence 0.5.
- **Hindi in Devanagari** is OCR'd only when the box is ticked, and is then passed on as text. The analyser's keywords are Roman-script Hinglish, so Devanagari words do not trigger rules (§21).

## 17. Every test, by name

### 17.1 Commands for each layer

| Layer | Command | Run for this report |
|---|---|---|
| Lint and formatting | `npm run lint`, `npm run format:check` | yes, 2026-12-09 |
| Types | `npm run typecheck` | yes, 2026-12-09 |
| Unit and property, all workspaces | `npm test`, which also runs `node scripts/check-boundaries.ts` and `node --test scripts/*.test.ts` | yes, per workspace with the JSON reporter, 2026-12-09 |
| Hand-verified examples | `npm run test:hand` | yes |
| App e2e | `npm run test:e2e -w apps/app` | listed with `--list` (17); full run 17/17 in row 11 |
| Site e2e | `npm run test:e2e -w apps/site` | listed with `--list` (27); full run 27/27 in row 11 |
| Site budget | `npm run test:budget` (5 repeats) | row 16 |
| Python | `python -m pytest ml/model/tests -q` | yes, 33 passed, 2026-12-09 |
| OCR evaluation | `npm run ocr:eval -w apps/app` | row 20 |
| Smoke against live URLs | `node scripts/smoke-deployed.mjs --app <url> --site <url> --worker <url>` | 7/7, row 6 |
| Lighthouse | `lighthouse <url> --port=9333` (13.7.0, mobile) | rows 13–15 |

CI (`.github/workflows/ci.yml`) runs:
- lint;
- format check;
- typecheck;
- `npm test`;
- `npm run test:hand`;
- both e2e suites.

**Not run in CI:**
- pytest;
- the OCR evaluation;
- Lighthouse;
- the full 7-check smoke test. `deploy.yml` (not `ci.yml`) runs its 4 app and site checks after each deploy.

### 17.2 Unit and property tests, file by file

The counts below come from `vitest run --reporter=json` in each workspace on 2026-12-09, at the branch head. The one-line description of each file is its suite (`describe`) names.

| File | Tests | Result | Suites (one line) |
|---|---:|---|---|
| `apps/app/test/extract/ocr.test.ts` | 3 | 3 passed | OCR on synthetic screenshots |
| `apps/app/test/extract/privacy.test.ts` | 18 | 18 passed | extraction privacy |
| `apps/app/test/extract/screens.test.tsx` | 5 | 5 passed | S3 review; S1 input |
| `apps/app/test/extract/sender-amounts.test.ts` | 17 | 17 passed | sender guess; amounts and confidence; input limits |
| `apps/app/test/extract/text.test.ts` | 17 | 17 passed | quote stripping; signatures; splitting pasted chats |
| `apps/app/test/extract/thread.test.ts` | 14 | 14 passed | email and text fixtures match their ground truth; thread building; screenshot layout; the review gate (USER DECISION on every amount) |
| `apps/app/test/flow.test.tsx` | 15 | 15 passed | S1–S3: T1’s input and review in the flow; S4 understand; S5 playbook and S6 why; S7 draft and check; stand-ins against the contract |
| `apps/app/test/labels.test.tsx` | 9 | 9 passed | no unlabelled number can render (S7) |
| `apps/app/test/lint-rules.test.ts` | 2 | 2 passed | lint guards |
| `apps/app/test/no-room.test.tsx` | 1 | 1 passed | (top level) |
| `apps/app/test/quote-track.test.ts` | 4 | 4 passed | quote track layout |
| `apps/app/test/review-checklist.test.ts` | 4 | 4 passed | 17 · C1 review checklist |
| `apps/app/test/storage.test.ts` | 2 | 2 passed | storage: delete everything is never blocked |
| `apps/app/test/why-css.test.ts` | 1 | 1 passed | (top level) |
| `apps/app/test/why.test.tsx` | 6 | 6 passed | WhyButton and WhyDrawer |
| `apps/site/test/example.test.ts` | 3 | 3 passed | showcase example deal; the floor-holds offers |
| `apps/site/test/floor-physics.test.ts` | 7 | 7 passed | floor physics |
| `apps/site/test/fps-guard.test.ts` | 5 | 5 passed | fps guard (08 §8.3: below 30 fps for 2 s → poster) |
| `apps/site/test/product-shot.test.ts` | 6 | 6 passed | the product shots match the app they claim to show |
| `apps/site/test/reveal.test.ts` | 1 | 1 passed | product shot rise |
| `apps/site/test/scroll-progress.test.ts` | 8 | 8 passed | progressFrom; piecewise; follow; watchProgress |
| `apps/site/test/story.test.ts` | 3 | 3 passed | story brightening |
| `apps/worker/test/draft.test.ts` | 35 | 35 passed | a draft; CORS; rate limit; budget; fallbacks; the server-side check fails closed; prompt injection; logs carry no content |
| `apps/worker/test/routes.test.ts` | 6 | 6 passed | routes; POST /v1/draft: input |
| `packages/analyser/test/amount.test.ts` | 135 | 135 passed | every card-generator format; currency marks, grouping, scales and number words; units; not prices (GUIDELINES §4 rule 2); whose number: price, reference or rejected (GUIDELINES §4 rule 1); fails closed: ambiguous rather than a guess; adversarial input; property: format a random integer, parse it back to the same integer |
| `packages/analyser/test/explain.test.ts` | 33 | 33 passed | explainAnalysis: properties; explainAnalysis: examples |
| `packages/analyser/test/model.test.ts` | 65 | 65 passed | the parity fixtures; normalisation matches ml/model/features.py; inference reproduces scikit-learn; the explanation (Why drawer data); loadModel refuses malformed weights; not wired in |
| `packages/analyser/test/rules.test.ts` | 64 | 64 passed | fixture rows; rule-decided parts; invariants; quote-aware rules use the deal state (GUIDELINES v0.2 J5, J7, §4) |
| `packages/analyser/test/worker.test.ts` | 5 | 5 passed | analyser worker |
| `packages/engine/test/explain.test.ts` | 30 | 30 passed | explainLadder: the 13 hand-verified inputs; explainLadder: properties on random valid inputs; explainLadder: the 13 §3.6 illustration; explainLadder: other shapes |
| `packages/engine/test/hand-verified.test.ts` | 14 | 14 passed | hand-verified examples (packages/engine/test/hand_verified.json) |
| `packages/engine/test/ladder.property.test.ts` | 17 | 17 passed | spec §7 property 1: floor ≤ target ≤ opening; spec §7 property 2: monotonicity; spec §7 property 3: positive, multiples of the step; spec §7 property 4: rounding is stable; spec §7 property 5: rounding bounds; spec §7 property 6: invalid input gives an error and no numbers; spec §7 property 7: label and trace; exactness beyond 2^53 (independent integer reference); spec 13 v0.3 §3.5: concession room from the displayed rungs |
| `packages/engine/test/units.test.ts` | 29 | 29 passed | spec illustration (13 §3.6); concession room (13 v0.3 §3.5); huge exponents are rejected fast (spec 13 §5.2 field errors); quote marker (13 §3.4); warnings (13 §5.3); formatting (13 §6); Rational; no floating point touches money (engine source scan) |
| `packages/engine/test/validation-order.test.ts` | 18 | 18 passed | validation order (spec §5.2) |
| `packages/explain/test/explain.test.ts` | 7 | 7 passed | explain: the shared trace format |
| `packages/gold/test/annotator.test.ts` | 6 | 6 passed | LLM second annotator (skeleton) |
| `packages/gold/test/cards.test.ts` | 10 | 10 passed | prompt cards (seed 42) |
| `packages/gold/test/frozen.test.ts` | 2 | 0 passed, 1 failed, 1 skipped | frozen test split |
| `packages/gold/test/gold-dir.test.ts` | 1 | 1 passed | ml/gold/ holds no fixture rows |
| `packages/gold/test/metrics.test.ts` | 20 | 20 passed | classification metrics (hand-computed); Wilson 95% interval (hand-computed); bootstrap; exact amount match (A4); κ per field |
| `packages/gold/test/schema.test.ts` | 11 | 11 passed | gold message schema; label schema; JSON Schema files match the validators |
| `packages/gold/test/split.test.ts` | 10 | 10 passed | stratified split and freeze; seeded (unstratified) split and freeze |
| `packages/gold/test/timing.test.ts` | 2 | 2 passed | timing summary |
| `packages/gold/test/tool-server.test.ts` | 5 | 5 passed | writing tool; blind labelling tool |
| `packages/planner/test/adversarial.test.ts` | 460 | 460 passed | A5 adversarial set (seed 42 + hand-written) |
| `packages/planner/test/draft.test.ts` | 9 | 9 passed | D3: the draft request has no free text; templates; drafts from random plans (2,500 runs) |
| `packages/planner/test/explain.test.ts` | 10 | 10 passed | explainPlan: properties; explainPlan: examples |
| `packages/planner/test/properties.test.ts` | 6 | 6 passed | planner properties (2,500 runs each) |
| `packages/planner/test/rules.test.ts` | 46 | 46 passed | decision table (18_planner_rules.md), one case per rule id |
| `packages/planner/test/steps.test.ts` | 5 | 5 passed | S-1 to S-3: concession steps (18 §6) |
| `packages/thread/test/contract.test.ts` | 7 | 7 passed | thread contract: the review gate; thread contract: no reply below the floor, no number outside AllowedNumbers |
| `packages/thread/test/merged.test.ts` | 2 | 2 passed | playbook set merged with the engine, planner and analyser sets (T3) |
| `packages/thread/test/playbook.test.ts` | 14 | 14 passed | buildPlaybook on the 13 §3.6 example; clientView |
| `packages/thread/test/properties.test.ts` | 8 | 8 passed | thread properties (1,000 runs each) |
| `packages/thread/test/state.test.ts` | 11 | 11 passed | threadState: offers; threadState: trend on hand-made threads; thread.state explanation |
| `packages/thread/test/understand.test.ts` | 6 | 6 passed | understand |
| `packages/tokens/test/tokens.test.ts` | 94 | 94 passed | contrast (WCAG AA) for every pair in use; contrast (WCAG AA) in every interactive state; text on glass stays readable over the brightest backdrop; tokens.css; design lock; no raw colours or px font sizes outside the tokens |

**Total: 1,354** Vitest tests in 57 files.
- The one failure is `packages/gold/test/frozen.test.ts`. The private split is absent from this checkout by design.
- The one skip is in the same file.

On top of these are the 6 boundary tests and 33 pytest tests, below.

**Property tests** (fast-check 4.10.2):

| File | What it checks |
|---|---|
| `packages/engine/test/ladder.property.test.ts` | spec §7 properties 1–7: floor ≤ target ≤ opening, monotonicity, positive multiples of the step, rounding |
| `packages/planner/test/properties.test.ts` | 2,500 runs per property |
| `packages/planner/test/draft.test.ts` | drafts from 2,500 random plans |
| `packages/thread/test/properties.test.ts` | 1,000 runs per property, including floor ≤ limit ≤ stated price |
| `packages/engine/test/explain.test.ts` and `packages/analyser/test/explain.test.ts` | properties on random valid inputs |

`packages/planner/test/adversarial.test.ts` holds the 460-test A5 adversarial set: seed-42 generated cases plus hand-written ones (rows 32 and 99).

### 17.3 The hand-verified examples and their 14 tests

`packages/engine/test/hand-verified.test.ts` reads `packages/engine/test/hand_verified.json`. Each of its 14 tests is one of these:
- `has at least 10 examples`;
- one test per example, named by its id.

All values below are ₹.

| Test | Input (unit, effort unit, effort, capacity K, monthly need M, costs C) | Expected |
|---|---|---|
| `has at least 10 examples` | — | 13 ≥ 10 |
| HV01 | fixed, day, 7, 18, 90,000, 3,000 | 38,000 / 45,600 / 52,500 |
| HV02 | fixed, day, 5, 20, 60,000, 0 | 16,500 / 19,800 / 22,800 |
| HV03 | fixed, hour, 30, 120, 60,000, 2,500 | 17,500 / 21,900 / 24,100 |
| HV04 | hour, hour, 40, 120, 60,000, 4,000 | 680 / 810 / 940 |
| HV05 | hour, hour, —, 120, 60,000, 0 | 580 / 690 / 800 |
| HV06 | month, day, 10, 20, 80,000, 5,000 | 45,000 / 54,000 / 62,100 |
| HV07 | fixed, day, 3, 22, 75,000, 1,200 | 12,000 / 12,000 / 12,000 (minimum fee) |
| HV08 | fixed, hour, 7, 100, 33,333, 0 | 2,400 / 2,800 / 3,300 |
| HV09 | fixed, day, 400, 20, 10,00,000, 0 | 2,00,00,000 / 2,40,00,000 / 2,76,00,000, warning `unusually_large` |
| HV10 | fixed, day, 2.5, 18, 90,000, 0 | 12,500 / 15,000 / 17,300 |
| HV11 | month, day, 25, 20, 90,000, 0 | error `e_exceeds_K` |
| HV12 | hour, hour, —, 120, 60,000, 4,000 | error `hour_costs_need_e` |
| HV13 | fixed, day, 7, 18, 90,000.5, 0 | error `not_whole_rupees` |

The expected values are floor / target / opening. Every case also uses buffer b = 0, target margin t = 20% and anchor a = 15%. The same 13 inputs are re-run by `packages/engine/test/explain.test.ts` ("the 13 hand-verified inputs") to check that every explanation reproduces its number.

### 17.4 End-to-end: app (`apps/app/e2e`, Playwright, Chromium)

| Spec | Test |
|---|---|
| `apps/app/e2e/a11y.spec.ts` | keyboard only: welcome → setup → ladder, with visible focus |
| `apps/app/e2e/a11y.spec.ts` | axe: no serious or critical violations on every Phase A screen |
| `apps/app/e2e/csp.spec.ts` | the served headers are the ones in public/_headers |
| `apps/app/e2e/csp.spec.ts` | setup, ladder, the conversation flow and delete-all work under the CSP |
| `apps/app/e2e/csp.spec.ts` | a fetch to another origin is blocked by the CSP |
| `apps/app/e2e/flow.spec.ts` | keyboard only: S1 → S7, with the Why drawer and focus kept in view |
| `apps/app/e2e/flow.spec.ts` | axe: every flow screen and state, no serious or critical issues |
| `apps/app/e2e/flow.spec.ts` | at 360 px: no sideways scroll, 44 px targets, no fades, on every flow screen |
| `apps/app/e2e/flow.spec.ts` | at 768 px: no sideways scroll, 44 px targets, no fades, on every flow screen |
| `apps/app/e2e/flow.spec.ts` | at 1280 px: no sideways scroll, 44 px targets, no fades, on every flow screen |
| `apps/app/e2e/flow.spec.ts` | privacy: no request carries the conversation; the opt-in sends exactly the shown brief |
| `apps/app/e2e/flow.spec.ts` | demo safety (button): the sample conversation runs S1 → S7 offline, wording falls back quietly |
| `apps/app/e2e/flow.spec.ts` | demo safety (deep link): the sample conversation runs S1 → S7 offline, wording falls back quietly |
| `apps/app/e2e/flow.spec.ts` | S1 says plainly that the chat is read on the device |
| `apps/app/e2e/privacy-derived.spec.ts` | nothing derived from the client text is stored or sent, except the opt-in brief |
| `apps/app/e2e/privacy.spec.ts` | no request body or URL contains entered deal text |
| `apps/app/e2e/privacy.spec.ts` | delete everything removes the stored deal |

**17 tests in 5 spec files** (`npx playwright test --list`, 2026-12-09).

`privacy-derived.spec.ts` fills the flow with marker text and checks two things:
- that nothing derived from it is stored in IndexedDB or localStorage;
- that nothing derived from it is sent in any request, except the brief the user chose to send.

The two "demo safety" tests are the offline sample tests. They:
- load the page;
- set the browser context offline;
- run S1 → S7;
- press "Send this brief";
- expect the template to stay and the "Offline wording" note to appear;
- assert that no OCR file and no foreign-origin request was fetched.

### 17.5 End-to-end: site (`apps/site/e2e`)

| Spec | Test |
|---|---|
| `apps/site/e2e/budget.spec.ts` | bytes on the wire: the page before interaction, and nothing more after it |
| `apps/site/e2e/budget.spec.ts` | lab vitals, throttled mobile: load, then scrolling through the hero and the floor |
| `apps/site/e2e/csp.spec.ts` | the served headers are the ones in public/_headers |
| `apps/site/e2e/csp.spec.ts` | the page and THE FLOOR HOLDS motion, scrolled through, work under the CSP |
| `apps/site/e2e/csp.spec.ts` | a fetch to another origin is blocked by the CSP |
| `apps/site/e2e/hero.spec.ts` | headline, Hinglish line, the call to action and every number work with JavaScript off |
| `apps/site/e2e/hero.spec.ts` | every number is labelled: engine outputs as CALCULATION, the offers as FACT, made up |
| `apps/site/e2e/hero.spec.ts` | no claim the register forbids, and the privacy claims match docs/privacy.md |
| `apps/site/e2e/hero.spec.ts` | nav lists only what exists: How it works, Privacy, Open the app |
| `apps/site/e2e/hero.spec.ts` | the full story is semantic HTML: one h1, the sections in the owner’s order |
| `apps/site/e2e/hero.spec.ts` | three real app screens, sized, labelled as sample data, alt text without numbers |
| `apps/site/e2e/hero.spec.ts` | parallax follows the scroll; the float pauses off screen; nothing is 3D |
| `apps/site/e2e/hero.spec.ts` | background: no video files, so the dust fallback; it starts after load, never under reduced motion |
| `apps/site/e2e/hero.spec.ts` | words brighten with the scroll by a colour step, all of them by the end |
| `apps/site/e2e/hero.spec.ts` | offers fall, stop at the floor in every frame, settle and dim; rungs light; scrolling back undoes it |
| `apps/site/e2e/hero.spec.ts` | reduced motion: the static composed layout, no motion anywhere, nothing hidden |
| `apps/site/e2e/hero.spec.ts` | without WebGL: everything works the same (nothing needs it) |
| `apps/site/e2e/hero.spec.ts` | one sticky phone: the step in the middle of the screen slides its screen in |
| `apps/site/e2e/hero.spec.ts` | four tiles, each with its own glow and an original line illustration |
| `apps/site/e2e/hero.spec.ts` | keyboard walk-through: skip link, nav, calls to action, all with visible focus |
| `apps/site/e2e/hero.spec.ts` | 360 px wide: no horizontal scroll, touch scrolling is not trapped |
| `apps/site/e2e/hero.spec.ts` | 768 and 1280 px, with and without motion: no horizontal scroll, every step screen in view |
| `apps/site/e2e/hero.spec.ts` | axe: no serious or critical violations at 360 px, at the top and with the floor settled |
| `apps/site/e2e/hero.spec.ts` | axe: no serious or critical violations at 1280 px, at the top and with the floor settled |
| `apps/site/e2e/hero.spec.ts` | every request is same-origin and read-only, and nothing 3D is requested |
| `apps/site/e2e/hero.spec.ts` | a rise only until scrolled to, never a fade, and none under reduced motion |
| `apps/site/e2e/hero.spec.ts` | title, favicon, touch icon and an Open Graph preview that the site serves |

**27 tests in 3 spec files** (`npx playwright test --list`, 2026-12-09).

### 17.6 Boundary-script tests (`scripts/check-boundaries.test.ts`, `node --test`)

| Test | What it checks |
|---|---|
| `globs: ** spans folders, * stays in one segment` | the glob matcher |
| `only phase-t1 … phase-t7 branches are tracks` | branch-name parsing |
| `a track may change its own files and the shared ones` | allowed changes |
| `a track may not change another track's files, contract files or locked files` | refused changes |
| `every owned path is listed in the contract doc` | `scripts/tracks.json` against the contract document |
| `the script exits 1 on a violation and 0 otherwise` | exit codes |

### 17.7 The 7 smoke checks (`scripts/smoke-deployed.mjs`)

| # | Check | What passes |
|---|---|---|
| 1 | `app headers` | the live page carries the headers in `apps/app/public/_headers`; hashed assets are immutable; the service worker is `no-cache` |
| 2 | `app ladder computes` | in real Chromium: fill the setup, see "Your price ladder"; no CSP violation; no foreign request except the Worker |
| 3 | `app OCR worker runs` | follow the lazy chunks to the OCR worker; it loads tesseract, its wasm and the English data under the live CSP and reads a synthetic image |
| 4 | `site headers` | the site's security headers |
| 5 | `worker /health` | 200 `{ok, version}` |
| 6 | `worker /v1/draft rejects bad input` | a deliberately invalid probe gets a 4xx |
| 7 | `worker CORS locked` | only the app origin is answered; never `*` and never a foreign origin |

The only bodies the script posts are invalid probes; no client text is sent. Checks 4–7 run only when `--site` and `--worker` are passed. `deploy.yml` passes `--app` and `--site`, so it runs 4 checks.

### 17.8 Lighthouse and the 360 px checks

**Lighthouse** 13.7.0, mobile preset, against the live URLs (rows 13–15):

| Target | Performance | Accessibility | Best practices | SEO |
|---|---|---|---|---|
| Site | 100 / 98 (two runs) | 100 | 100 | 100 |
| App | 100 / 100 | 100 | 100 | 100 |

A cold first run of the site scored 71. Lighthouse is run by hand; it is not in CI.

**360 px checks:**
- **App** (`apps/app/e2e/flow.spec.ts`, "at 360 px…", also at 768 and 1280): on every flow screen, no sideways scroll, 44 px targets and no fades.
- **Site** (`hero.spec.ts`, "360 px wide…"): no horizontal scroll, and touch scrolling is not trapped.

### 17.9 Python files

Python is used for the ML work only, because:
- scikit-learn has the reference TF-IDF and logistic-regression implementations, which the TypeScript inference reproduces;
- the bootstrap, Cohen's κ and the baselines are a few lines in numpy;
- the audit scripts read Parquet and CSV datasets.

Nothing in Python ships in the app or Worker: the model is exported to JSON and run by `packages/analyser/src/model`. Versions are pinned in `ml/model/requirements.txt`.

| File | Purpose | Inputs | Outputs | Command |
|---|---|---|---|---|
| `ml/model/pipeline.py` | T5 pipeline: train, evaluate against the rules, apply the ship rule, export | synthetic set (`smoke`); frozen gold splits (`real`, gated) | console report; parity fixtures; weights JSON only if the ship rule passes | `python ml/model/pipeline.py smoke` / `real --i-have-owner-approval` |
| `ml/model/silver.py` | combine the two LLM passes into silver labels; select on dev; evaluate once; decide | `silver/llm_pass1.jsonl`, `llm_pass2.jsonl`, splits (private) | silver labels and splits (private); aggregate report | `python ml/model/silver.py --i-have-owner-approval …` |
| `ml/model/baselines.py` | the baselines in §6.3 | private splits via `--gold-data` | `ml/results/baselines/baselines.json`, `baselines_embed.json` (aggregates only) | `python ml/model/baselines.py --i-have-owner-approval --gold-data <dir> [--embed]` |
| `ml/model/model.py` | TF-IDF + two logistic-regression heads; JSON export | rows | fitted model; export dict | imported |
| `ml/model/features.py` | normalisation and n-grams, mirrored by `packages/analyser/src/model/features.ts` | text | features | imported |
| `ml/model/metrics.py` | macro-F1, Wilson interval, bootstrap (mulberry32, seed 42), κ | labels | numbers | imported |
| `ml/model/data.py` | row loading; bridge to the TypeScript rules | synthetic or gold rows | rows; rule predictions | imported |
| `ml/model/gate.py` | hard gate: owner flag, frozen split, hash match | flag, `ml/gold/eval/frozen.json` | pass or refusal | imported |
| `ml/model/synthetic/generate.py` | the SYNTHETIC smoke set (about 60 rows) | seed | `ml/model/synthetic/messages.jsonl`, `labels_alt.jsonl` | `python ml/model/synthetic/generate.py` |
| `ml/model/tests/conftest.py` | pytest path setup | — | — | — |
| `ml/model/tests/test_features.py` | feature parity basics | synthetic | — | pytest |
| `ml/model/tests/test_gate.py` | the gate refuses without approval, freeze or hash (temporary files only) | — | — | pytest |
| `ml/model/tests/test_metrics.py` | metrics match hand values and `packages/gold/src/metrics.ts` | — | — | pytest |
| `ml/model/tests/test_pipeline.py` | training, export, rules bridge; no score written to a committed file under `ml/model/` | synthetic | — | pytest |
| `ml/model/tests/test_silver.py` | silver combination and the two-part ship rule | — | — | pytest |
| `ml/scripts/audit/download.py` | download the Tier 1–2 public datasets; never accepts licences | dataset names | `data/raw/<name>/` (git-ignored) | `.venv/Scripts/python -I ml/scripts/audit/download.py` |
| `ml/scripts/audit/audit_dialogues.py` | audit the dialogue datasets | `data/raw/` | `_out/dialogues_stats.json`; card numbers | same pattern |
| `ml/scripts/audit/audit_hinglish_extra.py` | profile two small synthetic Hinglish sets | `data/raw/` | `_out/hinglish_extra_stats.json` | same |
| `ml/scripts/audit/audit_models.py` | metadata audit of L3Cube Hinglish models (no weights) | Hugging Face API | console | same |
| `ml/scripts/audit/audit_tabular.py` | rate and salary sources | `data/raw/` | `_out/tabular_stats.json` | same |
| `ml/scripts/audit/build_catalogue.py` | the dataset catalogue | `_out/*.json` | `docs/dataset-audit/catalogue.csv` | same |
| `ml/scripts/audit/checksums.py` | sha256 of every raw file | `data/raw/` | `data/checksums.txt` | same |
| `ml/scripts/audit/common.py` | shared helpers | — | — | imported |
| `docs/report/build/figures.py` | this report's matplotlib figures | `ml/results/baselines/*.json` | `docs/report/figures/*.png` | `python docs/report/build/figures.py` |
| `docs/report/build/export.py` | this report: Markdown → HTML → PDF and DOCX | `TECHNICAL_REPORT.md` | `.pdf`, `.docx` | `python docs/report/build/export.py` |

**Fixed while writing this report:** `test_no_score_is_written_to_a_committed_text_file` failed after `baselines.py` wrote its results under ml/model/results (the folder no longer exists). The results were moved to `ml/results/baselines/`, outside the folder the test guards, and pytest now passes 33/33 (row 98).

### 17.10 Testing strategy and its gaps

The strategy is layered.
- **Bottom layer:** exact unit tests on the money code, with hand-computed values (engine) and one case per decision-table row (planner).
- **Above that:** property tests for invariants that must hold for any input (floor guard, monotonicity, no invented number).
- **Adversarial:** the set for `checkDraft`.
- **End-to-end:** e2e tests for privacy and accessibility, which only a browser can check.
- **Smoke:** smoke tests against the live deployment.

Privacy is tested from three sides:
- unit (`apps/app/test/extract/privacy.test.ts`, 18);
- e2e request inspection (`privacy.spec.ts`);
- the derived-data check (`privacy-derived.spec.ts`).

**Gaps:**
- no real-user, real-phone or real-screenshot testing;
- Chromium only;
- pytest is not in CI;
- no Worker load test;
- the Worker's real AI call is tested only through a fake provider in unit tests, plus the live smoke and manual runs;
- no visual-regression tests;
- `apps/app/test/flow.test.tsx` "every number and recommendation opens T3's Why drawer" times out at 5 s on slow machines. It passes with `--testTimeout=30000` and is green in CI.

## 18. Why Cloudflare

### 18.1 What the project needed

1. Static hosting for two sites, with custom headers (CSP) and immutable caching.
2. A small serverless function for the optional wording call, with no database.
3. An LLM callable from that function without a separate provider account or key.
4. A free tier with a hard stop rather than a bill.
5. Deploys from the command line and from GitHub Actions.

### 18.2 How Cloudflare meets them

- **Pages** serves `apps/app/dist` and `apps/site/dist`. Each folder has a `wrangler.toml` with `name`, `pages_build_output_dir = "./dist"` and nothing else (`apps/app/wrangler.toml`, `apps/site/wrangler.toml`). Headers come from `public/_headers` (§18.4).
- **Workers** runs `apps/worker` (`apps/worker/wrangler.toml`):

  | Setting | Value |
  |---|---|
  | `name` | `molbhav-worker` |
  | `workers_dev` | `true` |
  | `compatibility_date` | 2026-11-01 |
  | `SITE_ORIGIN` | the app URL |
  | `PROVIDER` | `workers-ai` |
  | `MODEL` | `@cf/ibm-granite/granite-4.0-h-micro` |
  | `DAILY_NEURON_BUDGET` | `"9000"` |
  | `[ai]` binding | `AI` |

- **Workers AI** is called through the `AI` binding (`apps/worker/src/provider.ts`), so there is no API key to store or leak. Usage is metered in Neurons. The free allocation is 10,000 Neurons a day, reset at 00:00 UTC (`apps/worker/src/budget.ts` header comment, read 2026-12-07).
- **Free-plan limits** (from Cloudflare's limits page, as returned by a web search on 2026-12-09):
  - 100,000 Worker requests a day;
  - 10 ms CPU per request; the Worker spends most of its time waiting on the model, which does not count as CPU;
  - beyond the free Neurons, the AI call fails instead of billing. The Worker answers with the template fallback (`budget.ts`).

### 18.3 Honest comparison

None of the alternatives below was deployed or measured. This is a comparison of documented features, not a benchmark.

| Option | Static + headers | Function | LLM without a separate key | Free tier stops rather than bills | Verdict |
|---|---|---|---|---|---|
| **Cloudflare (chosen)** | Pages, `_headers` | Workers | Workers AI binding | yes, on the free plan | meets all five needs |
| Vercel | yes (`vercel.json` headers) | Functions | no; needs a provider key (AI Gateway aside) | Hobby is for non-commercial use only, per Vercel's fair-use guidelines | workable for hosting; needs an LLM key |
| Netlify | yes (`_headers`) | Functions | no | the credit-based free plan pauses projects when credits run out | workable for hosting; needs an LLM key |
| Firebase / Google Cloud | Hosting, headers | Cloud Functions need the pay-as-you-go Blaze plan (billing account) | Vertex AI or the Gemini API with a key | Blaze bills; budget alerts are not caps | more setup and a billing account |
| AWS | S3 + CloudFront | Lambda | Bedrock (IAM, billing) | bills | heaviest setup for a hackathon-sized app |
| Gemini API key (on any host) | — | — | the key must live in a server secret | on the unpaid tier, Google may use prompts and responses to improve its products, and human reviewers may read them (Gemini API Additional Terms) | conflicts with the privacy stance, even though only a brief is sent |

**Why Gemini was not used.** The Worker has a `gemini` provider name, but it is a **stub, not implemented**: it always fails, so the template is used (`apps/worker/src/provider.ts`). The decision is documented only by the stub and by the choice of Workers AI in `wrangler.toml`. The terms row above is the inferred reason (rationale inferred from the code and the public terms). The same applies to `openai-compatible`, which is also a stub.

**Weaknesses of the chosen setup:**
- **The 9,000 of 10,000 Neuron budget is counted per isolate.** The counter lives in the Worker isolate's memory, keyed by UTC day (`budget.ts`). Each isolate and each Cloudflare location counts separately, and a restart resets it to zero, so the total can exceed 9,000. The 1,000-Neuron margin and Cloudflare's own stop at the free allocation are the real limit. A strict global counter would need a Durable Object, which is **not implemented**.
  - The worst-case reservation for the sample brief is 4.68 Neurons: 800 prompt characters, so 400 estimated input tokens, plus 400 maximum output tokens. That allows about 1,923 calls a day per isolate (row 87).
- **The rate limit is also in memory, per instance.** It allows 10 requests per 60 s per IP (`cf-connecting-ip`), with at most 10,000 keys (`apps/worker/src/ratelimit.ts`). The code supports an optional `RATE_LIMITER` binding, but `wrangler.toml` does not configure one, so only the per-isolate limiter is active.
- **Cold starts.** The first request to a cold isolate is slower. **Not measured.** The measured live call was 2.35 s end to end, model time included (row 7).
- **Model timeouts.** Gemma 4 26B timed out at 8 s on the first live call (row 72), which is why granite-4.0-h-micro is used. A smaller model rewrites less fluently. Wording quality is **not measured**.
- **Deploy steps.**
  - Pages projects had to be created once with `--force`, because wrangler 4.171 redirects Pages commands (`docs/product/16_deploy.md` §0).
  - wrangler refuses to run from the workspace root.
  - The Worker is deployed by hand.
- **Vendor lock-in.** The Worker uses the `AI` binding and the Workers runtime. The provider interface (`provider.ts`) keeps a swap possible, but the alternatives are stubs.

### 18.4 URLs, headers and CSP

| Piece | URL | Cloudflare project |
|---|---|---|
| App | https://molbhav-app.pages.dev | Pages `molbhav-app` |
| Site | https://molbhav-es8.pages.dev | Pages `molbhav` (the subdomain `molbhav` was taken, so Pages added `-es8`) |
| Worker | https://molbhav-worker.molbhav.workers.dev | Worker `molbhav-worker` |

**App headers** (`apps/app/public/_headers`):
- CSP `default-src 'self'`;
- `connect-src` allows only `'self'` and the Worker;
- `script-src 'self' 'wasm-unsafe-eval'`, needed for the OCR WebAssembly. It does not allow `eval`;
- no `'unsafe-inline'`;
- `object-src 'none'`, `frame-ancestors 'none'`;
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`;
- `Permissions-Policy` turns off camera, microphone and geolocation;
- `/assets/*` immutable for a year; the page, `sw.js`, `registerSW.js` and the manifest are `no-cache`.

**Site headers** (`apps/site/public/_headers`):
- the same, but `connect-src 'self'` only;
- three Astro inline blocks allowed by sha256 hash, never `'unsafe-inline'`;
- `/_astro/*` immutable.

Both CSPs are checked by `csp.spec.ts` in each app (§17.4–17.5).

### 18.5 Deploy steps and rollback

**The premise that "deploys are manual because CI secrets are not set" is not correct, and this report corrects it.**
- `.github/workflows/deploy.yml` deploys the app and the site on every push to `main`. It builds both, runs `wrangler pages deploy` with the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` (set 2026-12-08), then runs the smoke test (row 70).
- `SPRINT_REPORT.md` §5–§6 describes the secrets as missing. That text was out of date when written.
- What *is* manual is the **Worker**: `deploy.yml` does not deploy it, so it is deployed with `npx wrangler deploy` in `apps/worker`.
- For the demo, the app and site were also re-deployed by hand from the same commit (§12.3).

Steps are in §12.3 and `docs/product/16_deploy.md` §0.

Rollback has two routes:
- the commands in §12.3, which rebuild from tag `demo-final`;
- or Cloudflare dashboard → Pages → project → Deployments → Rollback.

The Worker has no rollback script. Rolling back means redeploying from the tag or using `wrangler rollback`, which was **not run**.

## 19. The Worker backend, file by file

| File | Role |
|---|---|
| `apps/worker/src/index.ts` | The router (`VERSION = '0.2.0'`, `MODEL_TIMEOUT_MS = 8000`). It also writes one log line per request: route, status, outcome code, ms. The log never includes the brief or the draft |
| `apps/worker/src/env.ts` | Types for the bindings and variables (`AI`, `SITE_ORIGIN`, `PROVIDER`, `MODEL`, `DAILY_NEURON_BUDGET`, optional `RATE_LIMITER`) |
| `apps/worker/src/brief.ts` | `MAX_BODY_BYTES = 1024` (a full brief is about 250 bytes). `parseBrief`: every field must be a known enum value. Number slots must be known names with digit strings matching `^[1-9][0-9]{0,11}$`. Then `isDraftRequest` applies. `toWire` is the inverse |
| `apps/worker/src/prompt.ts` | The fixed system prompt (quoted in §20) and the user message: `Language: <LANG>. Tone: <TONE>.` followed by `Draft:` and the template text. No conversation text exists to include |
| `apps/worker/src/provider.ts` | `workers-ai`: the `AI` binding, `max_tokens 400`, `temperature 0.3`. Reads `{response}` or OpenAI-style `choices`. `gemini` and `openai-compatible`: **stubs, not implemented** |
| `apps/worker/src/wording.ts` | `checkWording`, which fails if the output: is empty; is over 800 characters; contains `{` or `}`; fails `checkDraft`; has a different set of approved values from the template; or drops a `[your edit: …]` placeholder |
| `apps/worker/src/budget.ts` | The Neuron price table and the per-isolate daily budget (§18.3) |
| `apps/worker/src/ratelimit.ts` | 10 requests per 60 s per IP, in memory, plus the optional binding |
| `apps/worker/src/client.ts` | The app-side client (`requestDraft`): `credentials: 'omit'`. It maps every failure to a fallback reason and re-runs `checkDraft` on the device |

**Request order inside POST `/v1/draft`:**
1. origin;
2. rate limit;
3. content type;
4. body size;
5. JSON;
6. brief;
7. template;
8. provider and price;
9. budget reservation;
10. model call with an 8 s timeout;
11. wording check.

The cheap checks come first, so a bad request never costs a model call.

![Wording request sequence](figures/wording-sequence.png)

*Figure 10. The opt-in wording request (`docs/report/figures/wording-sequence.mmd`).*

**Every response, and what the app does with it** (Worker codes: `apps/worker/src/index.ts`; app handling: `apps/worker/src/client.ts`, `apps/app/src/flow/S7Draft.tsx`):

| Request | Status | Body | App result |
|---|---|---|---|
| GET `/health` | 200 | `{ok: true, version: "0.2.0"}` | not called by the app; used by the smoke test |
| `/health`, another method | 405 | `{error: "method_not_allowed"}` | — |
| `/v1/draft` from a foreign origin | 403 | `{error: "forbidden_origin"}` | fallback `http_403` → template kept, "Offline wording" note |
| OPTIONS `/v1/draft` | 204 | CORS preflight | — |
| POST, over the rate limit | 429, `retry-after: 60` | `{error: "rate_limited"}` | `http_429` → template kept |
| POST, wrong content type | 415 | `unsupported_media_type` | `http_415` → template kept |
| POST, body over 1 KiB | 413 | `too_large` | `http_413` → template kept |
| POST, not JSON | 400 | `invalid_json` | `http_400` → template kept |
| POST, invalid brief | 400 | `invalid_brief` | `http_400` → template kept |
| POST, no template for the brief | 200 | `{fallback: "template", reason: "no_template"}` | template kept |
| POST, unknown provider or unpriced model | 200 | `reason: "provider_unavailable"` | template kept |
| POST, daily budget used | 200 | `reason: "budget_exhausted"` | template kept |
| POST, model error | 200 | `reason: "model_error"` | template kept |
| POST, model over 8 s | 200 | `reason: "timeout"` | template kept |
| POST, wording fails the check | 200 | `reason: "check_failed"` | template kept |
| POST, success | 200 | `{draft, provider}` | device `checkDraft`. On pass, the text replaces the draft with "The new wording passed the number check." On fail, `device_check_failed`, and S7 shows the rejected state naming the offending numbers |
| `/v1/draft`, another method | 405 | `method_not_allowed` | — |
| Any other path | 404 | `not_found` | — |
| No answer within 10 s, or offline | — | — | `network` → template kept |

**Inaccurate copy.** Every non-success case except the device check shows the same note: "Offline wording: the AI service didn't answer, so your template draft is kept." When the Worker *did* answer, with a 4xx or a `fallback` reason, "didn't answer" is wrong. The user still keeps a valid template, so the safety property holds. Showing the reason is **not implemented** (`apps/app/src/flow/S7Draft.tsx`, `apps/app/src/flow/copy.ts`).

**Fallback model.** There is none. The only fallback is the device template, so a second model is **not implemented**.

## 20. "Improve wording", end to end

The live sample conversation, run on 2026-12-09 against https://molbhav-app.pages.dev/#sample (row 88), goes as follows.

1. **S4.** The analyser reads the client's last message ("Can you do the whole thing for ₹30,000? Another designer quoted less."):
   - move: names a price (PRICE_POSITION);
   - reason: another quote (COMPETITOR);
   - number: ₹30,000;
   - "Fairly sure (75%)".
2. **S5** offers, best first:
   - "Say no politely, keep the door open";
   - "Cut the scope to fit their budget";
   - "Trade: a smaller step, for something back".
3. **S7.** "Draft this reply" on the first option gives the template draft:
   > Thank you for the offer. I am not able to do this work at ₹30,000. If your budget changes, or you would like to look at a smaller scope, I would be glad to talk again.
4. **"Improve wording with AI (optional)".** The app shows the exact JSON it would send, labelled USER DECISION:
   ```json
   {"kind":"DECLINE","move":"PRICE_POSITION","objection":"COMPETITOR","lang":"en","tone":"polite","condition":null,"unit":"fixed","numbers":{"client_price":"30000"}}
   ```
   It contains no names and no message text. The only number is the one the user confirmed in S3.
5. **"Send this brief".** The app POSTs it to `https://molbhav-worker.molbhav.workers.dev/v1/draft` (`apps/app/src/flow/draft-client.ts`, `WORDING_TIMEOUT_MS = 10_000`, `credentials: 'omit'`).
6. **Worker.**
   - It runs the checks in §19.
   - It rebuilds the *same* template from the brief (`fillTemplate` from `packages/planner`), so the model sees only text the device could also produce.
   - It sends the system prompt below plus `Language: plain Indian English. Tone: warm and polite.` and the template.
7. **System prompt** (verbatim, `apps/worker/src/prompt.ts`):
   > You reword short replies that an Indian freelancer sends to a client about price. Rewrite the draft so it reads naturally. Keep its meaning and every commitment. Copy every amount, percentage and number exactly as written, including the ₹ sign and commas. Do not add any other number, amount, percentage, date, count or number word. Keep every part in square brackets exactly as written, brackets included. Do not mention tax, GST or anything legal. Do not add a greeting name or a signature. Answer with the reworded reply only: one short paragraph, no quotes, no notes.
8. **Checks on the output.** `checkWording` on the Worker, then `checkDraft` again on the device. Only text that passes both replaces the template.
9. **Results.**
   - Live: HTTP 200 in 2.35 s, stating only ₹52,500, for the HOLD brief used in the earlier live check (row 7).
   - In the browser: 200 in 2.9 s, "passed the number check" (row 8).
   - Wording quality, and how often `check_failed` happens in real use, are **not measured**.

**Hinglish.**
- When the user picks Hinglish on S7, `lang` is `hinglish`. The prompt then says "Hinglish written only in Roman (Latin) letters, never Devanagari", and the template is the Roman Hinglish one.
- Tone `firm` maps to "calm and firm".

## 21. Language handling

| Item | Status | Source |
|---|---|---|
| UI language (all screens) | English only. **UI language switching: not implemented** | `apps/app/src/copy.ts`, `apps/app/src/flow/copy.ts` (English strings) |
| Draft language picker on S7 | implemented: English or Hinglish (Roman script) | `copy.ts` `langs`; `flow/copy.ts` `langs` |
| Reply templates in Hinglish | implemented: 22 of the 44 are Roman-script Hinglish (`T-<kind>-HI-<P/F>`), with conditions per language | `packages/planner/src/templates.ts` (`LANGS = ['en','hinglish']`, `CONDITION_TEXT`) |
| Analyser on Hinglish input | implemented for Roman-script Hinglish keywords and spelling variants | `packages/analyser/src/rules.ts`, `labels.ts` (`LANGUAGES`) |
| Analyser on Devanagari input | **not implemented**: no Devanagari keywords in any rule | `rules.ts` |
| Explanations in Hinglish | text exists (`Bilingual`, `LANGS = ['en','hi']`), but **not reachable in the UI**: `WhyButton` defaults `lang` to `'en'`, and no caller passes another value | `packages/explain/src/index.ts`; `apps/app/src/components/WhyDrawer.tsx` |
| OCR of Devanagari | implemented, opt-in: `eng+hin` when the box is ticked. Accuracy **not measured** | `apps/app/src/ocr.worker.ts`; `Input.tsx` |
| AI wording language | implemented: follows `brief.lang` (en / hinglish, Roman only) | `apps/worker/src/prompt.ts` |
| Site | English (`lang="en-IN"`) plus one marked Hinglish line `lang="hi-Latn"` | `apps/site/src/pages/index.astro` |
| Other Indian languages | **not implemented** | — |
| Number formats | Indian grouping (₹1,00,000) and lakh/crore words in both input and output | `packages/analyser/src/amount.ts`; `packages/engine/src/format.ts` |

## 22. Libraries and tools

### 22.1 JavaScript and TypeScript

Versions and licences are read from `package-lock.json`. "Why" is rationale inferred from the code unless a document says otherwise.

| Name | Version | Licence | Purpose | Why |
|---|---|---|---|---|
| react, react-dom | 19.3.1 | MIT | App UI | Component model for S1–S7; the testing-library ecosystem |
| vite | 8.3.7 | MIT | App build and dev server | Fast builds; Web Worker and wasm support; the PWA plugin |
| @vitejs/plugin-react | 6.3.0 | MIT | JSX for Vite | — |
| vite-plugin-pwa | 2.0.0 | MIT | Service worker, manifest, precache | Offline use (§15.2) |
| workbox-build | 7.4.1 | MIT | Used by vite-plugin-pwa | — |
| idb | 8.0.4 | ISC | IndexedDB wrapper | Local deal storage and "delete everything" |
| tesseract.js / -core | 7.0.0 | Apache-2.0 | OCR | §16.1 |
| @tesseract.js-data/eng, hin | 1.0.0 | MIT | OCR language data | §16.1 |
| postal-mime | 2.4.7 | MIT-0 | .eml parsing | §16.1 |
| astro | 7.4.10 | MIT | Landing site | Static HTML with one island, so very little JS (row 16) |
| @astrojs/check | 0.9.12 | MIT | Site type check | — |
| @fontsource/ibm-plex-sans, @fontsource-variable/fraunces | 5.3.0 | OFL-1.1 | Self-hosted fonts | No font CDN under the CSP |
| typescript | 6.0.3 | Apache-2.0 | Types | — |
| vitest | 5.1.0 | MIT | Unit and property tests | Vite-native |
| fast-check | 4.10.2 | MIT | Property tests | §17.2 |
| @playwright/test | 1.65.0 | Apache-2.0 | e2e, smoke test, report PDF | — |
| @axe-core/playwright | 4.14.0 | MPL-2.0 | Accessibility checks in e2e | — |
| jsdom | 29.1.1 | MIT | DOM for unit tests | — |
| @testing-library/react | 16.3.3 | MIT | Component tests | — |
| fake-indexeddb | 6.2.8 | Apache-2.0 | Storage tests | — |
| eslint | 10.14.0 | MIT | Lint | — |
| typescript-eslint | 8.72.2 | MIT | Lint | — |
| eslint-plugin-react-hooks | 7.1.1 | MIT | Lint | — |
| prettier | 3.9.10 | MIT | Formatting | — |
| sharp | 0.35.5 | Apache-2.0 | In the lockfile, not a direct dependency of any workspace | — |
| wrangler | 4.171.1 | MIT OR Apache-2.0 (licence not read from the lockfile) | Cloudflare deploys | Run with `npx`; not in `package-lock.json`. Version from `docs/product/16_deploy.md` and `deploy.yml` |
| mermaid (report build only) | 11.17.2 | MIT (not read from a lockfile) | Rendering this report's diagrams | Installed outside the repository for the build; not a project dependency |

### 22.2 Python

| Name | Version | Licence | Purpose | Source |
|---|---|---|---|---|
| scikit-learn | 1.9.0 | BSD-3-Clause | TF-IDF, logistic regression, baselines | `ml/model/requirements.txt` |
| numpy | 2.4.4 | BSD-3-Clause (with bundled MIT, 0BSD, Zlib, CC0) | arrays, bootstrap | same |
| scipy | 1.17.1 | BSD-3-Clause | sparse matrices (used by scikit-learn) | same |
| pytest | 9.1.1 | MIT | Python tests | same |
| matplotlib | 3.11.1 | matplotlib licence (PSF-based) | report figures | installed; not pinned in a requirements file |
| Markdown | 3.10.2 | BSD-3-Clause | report HTML | installed; not pinned |
| python-docx | 1.2.0 | MIT | report DOCX | installed; not pinned |
| lxml | 6.1.3 | BSD-3-Clause | used by python-docx | installed |
| transformers | 5.22.2 | Apache-2.0 | MiniLM baseline only | main checkout `.venv`; not pinned |
| torch | 2.15.0 | Apache-2.0 AND BSD-3-Clause and others (the package's licence expression) | MiniLM baseline only | same |
| sentence-transformers/all-MiniLM-L6-v2 | (Hugging Face snapshot) | Apache-2.0 | embedding baseline | model card |

The report-build tools (matplotlib, Markdown, python-docx) are not in a requirements file. Pinning them is future work.

### 22.3 Self-check

`docs/report/build/selfcheck.py` checks three things:
- every repository path written in backticks or as a link in this report exists;
- every command in the command table (§17.1) is either marked as run or marked "not run";
- every Evidence row has a source.

Result at the time of writing (2026-12-09): 0 problems. It checked 210 repository paths, the 11 command rows and 105 evidence rows. Run it again with `python docs/report/build/selfcheck.py`.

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
| 41 | Class distributions | tables in §6.1 | `ml/results/baselines/baselines.json` → `distributions`; `EVAL_REPORT.md` |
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
| 54 | Baseline results | table in §6.3 | `python ml/model/baselines.py --i-have-owner-approval --gold-data <private dir>`; `ml/results/baselines/baselines.json`, 2026-12-09 |
| 55 | MiniLM baseline | 0.636 move; 22,713,216 encoder params; 22.5 ms | same with `--embed`; `ml/results/baselines/baselines_embed.json` |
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

| 76 | Pipeline steps and where they run | as Figure 9 | `docs/report/figures/pipeline.mmd`; §15.1 file list |
| 77 | Input types | png/jpeg/webp, .eml, .txt, paste, sample | `apps/app/src/extract/limits.ts`; `sample.ts` |
| 78 | Pre-processing | Rec. 601 grey; invert if mean < 128; PGM | `apps/app/src/extract/preprocess.ts` |
| 79 | Layout constants | chrome 8%/6%; tolerance 6% width; centred < 8% and < 60% | `apps/app/src/extract/layout.ts` |
| 80 | Parser certainty | 0.3 / 0.97 / 0.7; hedged × 0.95 | `apps/app/src/extract/amounts.ts` `parserCertainty` |
| 81 | Flag weights | paise 0.8, bad grouping 0.4, not INR 0.9, approximate 0.8, inexact 0.5, bare small 0.5, range order 0.3, competing 0.9 | same |
| 82 | Sender confidences | email 0.98/0.9/0.85/0.6; quote 0.95/0.85/0.8/0.55/0.5; speaker 0.95/0.9/0.85/0.75/0.5; bubble 0.5 + 0.45·s; toggle 1 | `apps/app/src/extract/email.ts`, `sender.ts` |
| 83 | Email quote depth | 6 | `email.ts` `MAX_DEPTH` |
| 84 | OCR configuration | OEM 1 (LSTM only), `eng` or `eng+hin`, assets at `/ocr/`, `cacheMethod: 'none'` | `apps/app/src/ocr.worker.ts`; `apps/app/scripts/ocr-assets.ts` |
| 85 | PWA | `autoUpdate`; precache `**/*.{js,css,html}` except `ocr/**`; OCR CacheFirst, 20 entries | `apps/app/vite.config.ts` |
| 86 | Worker rate limit | 10 per 60 s per IP, in memory, 10,000 keys; binding not configured | `apps/worker/src/ratelimit.ts`; `apps/worker/wrangler.toml` |
| 87 | Worst-case Neurons per call | 4.68 (800 chars → 400 tokens in, 400 out) → about 1,923 calls/day/isolate at 9,000 | `neurons(PRICES[granite], estimateInputTokens(800), 400)` in a throwaway Vitest run on the sample brief, 2026-12-09 |
| 88 | Sample brief and template | brief and text as in §20 | live run of https://molbhav-app.pages.dev/#sample with Playwright, 2026-12-09 |
| 89 | Response statuses | as in the §19 table | `apps/worker/src/index.ts`; `apps/worker/src/client.ts` |
| 90 | JS versions and licences | as in §22.1 | `package-lock.json` `packages[…].version/license`, 2026-12-09 |
| 91 | Python versions and licences | as in §22.2 | `importlib.metadata` on the build machine; `ml/model/requirements.txt` |
| 92 | Vitest inventory | 1,354 tests in 57 files; 1 failed (`frozen.test.ts`), 1 skipped | `vitest run --reporter=json` per workspace, 2026-12-09 |
| 93 | App e2e inventory | 17 tests in 5 specs | `npx playwright test --list` in `apps/app`, 2026-12-09 |
| 94 | Site e2e inventory | 27 tests in 3 specs | `npx playwright test --list` in `apps/site`, 2026-12-09 |
| 95 | Boundary tests | 6 | `scripts/check-boundaries.test.ts` |
| 96 | Smoke checks | 7 named checks; CI runs 4 | `scripts/smoke-deployed.mjs`; `.github/workflows/deploy.yml` |
| 97 | Hand-verified mapping | 13 cases + 1 count test | `packages/engine/test/hand_verified.json`; `hand-verified.test.ts` |
| 98 | pytest | 33 passed (after moving results to `ml/results/baselines/`) | `python -m pytest ml/model/tests -q`, 2026-12-09 |
| 99 | Adversarial test file | 460 tests | `packages/planner/test/adversarial.test.ts`, same Vitest run |
| 100 | Cloudflare free-plan limits | 100,000 requests/day; 10 ms CPU/request; 10,000 Neurons/day | Cloudflare Workers limits page via web search, 2026-12-09; `apps/worker/src/budget.ts` |
| 101 | Alternatives' terms | Vercel Hobby non-commercial; Netlify free credits pause; Firebase Functions need Blaze; Gemini unpaid tier may use content to improve products | vendor documentation via web search, 2026-12-09 (not deployed or measured) |
| 102 | Templates | 44; 22 Hinglish | `packages/planner/src/templates.ts` (`TEMPLATES.length`, run 2026-12-09) |
| 103 | Hinglish explanations unreachable | `WhyButton` defaults `lang` to `'en'` and forwards it; no caller passes `lang` | `apps/app/src/components/WhyButton.tsx`; `grep -rn "<WhyButton\|<WhyDrawer" apps/app/src` |
| 104 | Unpinned report tools | matplotlib, Markdown, python-docx | no requirements file under `docs/report/` |

**Not measured** (stated as such in the text):
- in-browser latency and memory of the learned model;
- the analyser's rule latency;
- OCR on real screenshots or phones;
- any user outcome;
- app bundle budgets (none are set);
- Worker behaviour under load;
- cross-browser e2e.
- Hindi (Devanagari) OCR accuracy;
- .eml parsing on mail beyond the repository fixtures;
- Worker cold-start latency;
- AI wording quality, and how often `check_failed` happens in real use;
- whether the per-isolate Neuron budget is exceeded in practice;
- every alternative host in §18.3 (compared on documentation only).

**Not implemented** (stated as such in Part II):
- UI language switching (the UI is English only);
- Hinglish in the Why drawer (the text exists but no caller passes `lang`);
- Devanagari keywords in the analyser, and Indian languages other than English and Roman Hinglish;
- the `gemini` and `openai-compatible` Worker providers (stubs that always fall back);
- a fallback model (the only fallback is the device template);
- a global Neuron counter (a Durable Object) and a configured `RATE_LIMITER` binding;
- Worker deploys in CI (`deploy.yml` deploys only the app and the site);
- showing the Worker's fallback reason in the app (every failure shows the "Offline wording" note);
- the debrief step (row 75).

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
