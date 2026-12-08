# Privacy: the opt-in "Improve wording with AI" call

MolBhav reads the client's message on your device. The message, pasted, OCR'd or emailed, is never logged, stored or sent. There is one optional network call: "Improve wording with AI". It is off until you use it, and the app shows you the exact brief before anything is sent. This page says what that call sends, what it never sends, and what Cloudflare says it does with the data.

## What the call sends

`POST /v1/draft` on the MolBhav Worker accepts only a structured brief (`apps/worker/src/brief.ts`). The planner's `isDraftRequest` checks it, and any other key, or any string outside the lists below, rejects the whole request:

| Field | Values |
|---|---|
| `kind` | the chosen option: `HOLD`, `TRADE`, `STEP`, `MEET`, `SCOPE`, `DECLINE`, `ASK`, `ANSWER`, `ANSWER_HOLD`, `CONFIRM`, `CLARIFY` |
| `move` | the detected move: `PRICE_POSITION`, `PUSHBACK`, `CONCESSION`, `INFO_REQUEST`, `ACCEPT`, `OTHER`, or none |
| `objection` | `BUDGET`, `SCOPE`, `TIMELINE`, `PAYMENT_TERMS`, `TRUST`, `COMPETITOR`, or none |
| `condition` | the condition of a trade: `ADVANCE`, `MILESTONES`, `SCOPE_REDUCE`, `TIMELINE`, `PORTFOLIO`, `REFERRAL`, or none |
| `lang` | `en` or `hinglish` |
| `tone` | `polite` or `firm` |
| `unit` | `fixed`, `hour` or `month` |
| `numbers` | the confirmed numbers of that option, as whole rupees: `your_price`, `counter_price`, `client_price`, `scope_price`, `agreed_price`, and `advance_pct` (25 or 50) |

The body is at most 1 KiB.

## What it never sends

- The client's message, or any part of it.
- Any free text: no names, notes or typed comments. The brief has no field that can hold one.
- Your floor. It is not one of the number slots, and a draft that mentions it fails the check.
- Your setup, your ladder inputs, or anything stored on the device.

The browser also sends what every web request carries: your IP address and standard request headers. The Worker uses the IP address only as an in-memory rate-limit key (`apps/worker/src/ratelimit.ts`). It does not log or store it.

## What the Worker does with it

1. It builds the reply from the planner's template draft for that brief: fixed text plus your confirmed numbers. It sends that draft, with fixed instructions, to the model (`apps/worker/src/prompt.ts`).
2. It checks the model's answer with `checkDraft` against the brief's numbers, and fails closed (`apps/worker/src/wording.ts`). The answer must contain the same numbers, no others, and the `[your edit: …]` placeholders unchanged. If the check fails, the model errors or times out (8 seconds), or the daily budget is spent, the Worker answers `{ "fallback": "template" }`. The app then shows its template draft.
3. The app runs `checkDraft` again before it shows any text.
4. Each request is logged as one line: the route, the status, an outcome code and the duration. The log never contains the body, the brief, the prompt, the model's answer, the IP address or any header (tested in `apps/worker/test/draft.test.ts`).

## The model provider: Cloudflare Workers AI

The default provider is Cloudflare Workers AI, reached through the Worker's `AI` binding. It needs no API key. The model is `@cf/ibm-granite/granite-4.0-h-micro`; its model page marks it "Zero data retention" (checked 2026-12-08). It replaced `@cf/google/gemma-4-26b-a4b-it`, which did not answer within the Worker's 8 s limit on the first live call. The Worker has interfaces for other providers, but they are not implemented and are not used.

The passages below are quoted from Cloudflare's Workers AI data usage page, <https://developers.cloudflare.com/workers-ai/platform/data-usage/>. The page metadata says it was last modified on 2026-10-16. It was accessed on 2026-12-07.

What counts as customer content:

> "Your inputs (for example, text prompts, images, and audio), outputs (for example, generated text, images, and translations), embeddings, and any training or adaptation data you provide are **Customer Content**"

Training:

> "No training: Cloudflare does not use Customer Content processed by Workers AI to train AI models."

> "Cloudflare does not create or train the third-party AI models made available through Workers AI."

Retention:

> "Workers AI processes Customer Content only for as long as needed to provide the service."

> "For standard inference requests that do not invoke a stateful feature, Cloudflare does not retain inputs or outputs after they are no longer needed to process the request and deliver the response, subject to the limited exceptions below."

> "Cloudflare may retain operational metadata needed to operate, secure, support, and bill for Workers AI."

The page says this metadata "may include account and model identifiers, timestamps, request and response sizes, token or neuron counts, latency, request source, and normalized status or error codes", and that it "does not include Customer Content".

The page names cases where content may be stored, including when you "enable logging or caching in AI Gateway or write Customer Content to application logs". MolBhav does neither: the Worker does not use AI Gateway, and its logs carry no content.

That is all MolBhav claims about Cloudflare. The page gives no fixed retention period. MolBhav has not checked Cloudflare's practice beyond what the page says.
