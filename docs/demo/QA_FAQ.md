# MolBhav: likely judge questions, honest answers

Every figure here comes from a test run or a measurement in this repository. The source is named next to it.

## The product

**What does it do, in one line?**
It works out the lowest price a freelancer can accept from their own costs, reads the client's chat on the phone, and plans a reply that never goes below that floor.

**Does it tell me the market rate?**
No. MolBhav never claims a market rate. The floor, target and opening are CALCULATIONs from your own inputs (docs/product/13_price_ladder_spec.md).

**Who is it for?**
Freelancers in India, aged 18 or over, who negotiate over WhatsApp, email or chat. English and Roman Hinglish are supported.

## How the numbers are computed

**Where does the floor come from?**
From your inputs: what you need to earn in a month (M), how many days or hours you can bill in a month (K), how long this job takes (e), a buffer for revisions (b) and direct costs (C):

- buffered effort E = e × (1 + b/100)
- floor = M × E / K + C, rounded **up** to ₹100 (₹10 for hourly)
- target = floor × (1 + margin); opening = target × (1 + room)

All arithmetic is exact (BigInt rationals, no floating point on money). The spec is docs/product/13_price_ladder_spec.md. 13 hand-verified examples, computed independently of the engine, must pass unchanged (`npm run test:hand`, 14 tests).

**Can a reply ever go below my floor?**
The code is built so it cannot. Prices are typed as `FloorSafe`/`SafePrice`, which only checked constructors can create. Property tests (fast-check, 1,000 runs each) assert that no price or limit in the playbook is below the floor, and that every prepared reply has floor ≤ limit ≤ the price it states (`packages/thread/test/properties.test.ts`).

**Can the AI invent a number?**
Not one that reaches you. Every draft, template or AI, goes through `checkDraft`, a fail-closed check: a draft may contain only the numbers that reply allows. The Worker and the app both run it. If the AI wording fails the check, the template is kept. The adversarial set (`npm run report:adversarial -w @molbhav/planner`) requires that 0 invented numbers pass.

**What do the labels mean?**
- FACT: something you or the client said.
- CALCULATION: computed from your inputs.
- ESTIMATE: a reading that may be wrong (OCR, the analyser).
- USER DECISION: something you chose.

Every number on screen carries one.

## ML versus rules

**Is there machine learning in it?**
There is an evaluated model, but the shipped app uses **rules**. The message analyser (what the client is doing, why, and their number) is rule-based and runs in a Web Worker on the phone.

**Why not ship the model?**
We trained TF-IDF + logistic regression and evaluated it once on a frozen test split (T5, `ml/gold/eval/EVAL_REPORT.md`):
- On the silver test set (n = 60), move macro-F1 was 0.769 for the model and 0.600 for the rules.
- The difference was +0.168, with a 95 % interval of [−0.002, +0.320].
- The ship rule required the lower bound to be above 0. It wasn't, so **the rules stayed**.

**How good are those labels?**
Be careful with these scores. Labels came from an LLM annotator in two passes; a human labelled only 32 messages. **The scores measure agreement with the LLM annotator, not accuracy on real-world messages.**
- Silver against human agreement was modest: kappa 0.363 for the move and 0.482 for the objection.
- On the 32 human-labelled messages, the model and the rules were level (move macro-F1 0.360 vs 0.358).

**Where is AI used, then?**
Only in the optional "Improve wording with AI" step, which rewords a reply. It runs on Cloudflare Workers AI (granite-4.0-h-micro). It is off unless you press it, and its output passes the same number check.

## OCR

**How well does it read screenshots?**
Measured **on 16 synthetic fixtures only**: invented chat screenshots, 8 chats at two resolutions (`npm run ocr:eval -w apps/app`, run on 2026-12-09):
- digit accuracy 202/212;
- exact amounts 36/40;
- message bubbles split correctly 44/44;
- senders 44/44.

The misses were all at 1× resolution. We have no measurement on real users' screenshots. That is why every amount must be confirmed or corrected on the review screen before anything is worked out.

**Does OCR use a cloud API?**
No. tesseract.js runs in a Web Worker on the device. Its engine and language data are served from the app's own origin and load only when a screenshot is added.

## Privacy

**Where does my client's chat go?**
Nowhere. It is read on the device and kept in memory only, never stored and never sent. An end-to-end test (`apps/app/e2e/privacy-derived.spec.ts`) checks the client text, and every phrase the analyser derives from it, against:
- every network request;
- IndexedDB;
- local and session storage;
- Cache Storage.

**Then what is sent for AI wording?**
Only a structured brief, and only after you press **Send this brief**:
- the kind of reply;
- a few fixed tags such as tone and language;
- that reply's confirmed numbers.

The brief is shown to you first, byte for byte. The Worker rejects any unknown key or free text, and the test asserts that the POST body equals the brief on screen and goes only to the API Worker's origin.

**Accounts? Tracking?**
No accounts, no analytics, no third-party scripts. A Content-Security-Policy allows exactly one other origin, the Worker. Deals and saved drafts stay in IndexedDB on the device, and **Settings and privacy** deletes everything.

## Limitations (say these before you're asked)

- OCR is measured on synthetic fixtures only; real screenshots will be messier.
- The analyser is rules, tuned on a small, mostly LLM-labelled set; it can misread a message, so every line can be changed by the user.
- The floor is only as good as your inputs; it is not legal or tax advice, and it excludes GST.
- Hinglish is Roman script; Devanagari screenshots need the optional Hindi OCR data.
- It is a solo student project in active development, with no user study yet.
