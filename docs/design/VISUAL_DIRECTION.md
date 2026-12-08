# MolBhav showcase: visual direction (T8)

Status: draft for the owner, phase A of track T8. Scope: the marketing site `apps/site` only.
The app (`apps/app`) stays calmer and faster than the site; its screens are phase D and need a
contract update first.

## 1. The idea in one line

**Know your floor. Name your price.** The page shows one thing happening, slowly and with weight:
offers come down, your floor holds, and the numbers above it light up. Everything else (type,
phones, sections) is there to make that one moment feel certain.

Hinglish echo under the tagline: _Apna rate, apni baat._ CTA: **Start a deal** (links to the app).

## 2. Principles

1. **One idea per screen.** Each section makes a single point, in one headline of at most
   eight words, with one supporting line. If a section needs a paragraph, it is two sections.
2. **Large, confident type on near-black.** Fraunces for display (the headline, the big
   numbers), IBM Plex Sans for everything else. The display size is `--mb-text-display`, the
   largest step of the locked scale; on 360 px the headline wraps to at most three lines.
3. **One strong accent.** The copper/peach accent family in the locked tokens
   (`--mb-color-accent`, `--mb-color-accent-deep`, `--mb-gradient-accent`, `--mb-glow`) is the
   only saturated colour. It marks exactly three things: the CTA, the floor line, and lit rungs.
   Nothing decorative uses it.
4. **The product is the hero.** Phone screens show real screenshots of the working app,
   produced by `apps/site/scripts/product-shot.ts` from the deployed app with the example deal.
   They are static images in `apps/site/public/product/`. No mocked screens, no invented
   numbers, no fake notifications.
5. **Every number is real.** Rupee values on the page come from `@molbhav/engine` at build time
   (`src/lib/example.ts`), as the current hero already does. If the example deal changes, the
   page changes with it. A unit test fails if the page shows a rupee value the engine did not
   compute.
6. **Motion explains; it never decorates.** Each animation shows a fact about the product (the
   floor holds; the phone moves from one step to the next). If a motion cannot be described as
   a fact, it is cut.
7. **Readable without motion.** The static layout is the design. Motion is a layer on top that
   can be removed without losing a word or a number (§5).
8. **Honest copy.** English with short Hinglish accents. Only claims that a test proves (§8).

## 3. Layout and sections

Mobile first at 360 px, then 768 px and 1280 px. A single column up to 64 rem; the hero and
THE FLOOR HOLDS go two-column above that.

| # | Section | What it shows | Motion (full) |
| - | ------- | ------------- | ------------- |
| 1 | **Hero** | Tagline, Hinglish echo, CTA. Three generic phones with real app screens: the price ladder, the review conversation, the playbook. | Phones drift with scroll parallax and a slow idle float (CSS 3D transforms). |
| 2 | **The floor holds** (signature) | Lowball offer cards (₹35,000, ₹30,000, ₹25,000) fall onto a glowing line, "Your floor ₹38,000". The target and opening rungs light up above it. Caption: "Nothing goes below your floor, and every number is explained." | Spring-driven fall, stop, stack and fade (§4.3). |
| 3 | **How it works** | One phone steps through: upload a screenshot → confirm amounts → playbook → "Why this number" → draft with safety check. | Screen cross-fades as captions scroll past (sticky phone). |
| 4 | **Trust** | On-device reading; no account; a safety check that rejects invented numbers; "MolBhav never contacts your client." | Reveal on enter only. |
| 5 | **Final CTA + footer** | "Start a deal" again. Footer: "Integrated Skill Project, Symbiosis University of Applied Sciences, Indore. Not affiliated with any lender or negotiation service." | None. |

The floor, target and opening values shown in section 2 are the example deal's rungs from the
engine: ₹38,000, ₹45,600 and ₹52,500 for the current example deal. The offer cards are the client's lowballs in the same example; they are inputs, not
outputs, and the page labels them as offers.

### 3.1 The phone

A generic, original phone drawn in CSS: a rounded rectangle (`--mb-radius-lg` scaled up), a thin
`--mb-color-border-strong` rim, a dark bezel, a small pill-shaped cut-out and no buttons, logo
or camera array. It does not reproduce any manufacturer's device outline, proportions or
details. The screen is an `<img>` with explicit `width` and `height` (no layout shift) and a
real alt text that says what the screen shows.

Depth comes from `transform: perspective() rotateX() rotateY()`, a soft `--mb-shadow-2` and one
`--mb-glow` edge on the front phone. No WebGL for phones.

## 4. Motion rules

### 4.1 General

- **Transforms and opacity only.** Animated properties are `transform` and `opacity`. Nothing
  animates `top`, `left`, `width`, `height`, `margin`, `filter` or `box-shadow` (a glow
  changes through the opacity of a pre-blurred layer).
- **Native scroll.** No scroll-jacking, no smooth-scroll library, no `preventDefault` on wheel
  or touch. Scroll position is read at most once per frame (`watchProgress` in
  `src/lib/scroll-progress.ts`), and the result is written as one custom property or one
  transform per element.
- **CSP-safe.** The site CSP has no `'unsafe-inline'`, so there are no `style="…"` attributes in
  the markup and no injected `<style>`. Motion writes through the CSSOM
  (`el.style.setProperty`, `el.style.transform`) or the Web Animations API, which the CSP
  allows.
- **Durations from the tokens.** `--mb-duration-*` and `--mb-ease-*`. The spring (§4.3) is
  the only easing that is not a token, and it settles within `--mb-duration-scene` (1,200 ms).
- **No flashing.** Nothing flashes more than three times a second, and no element changes
  luminance sharply. The floor's glow rises once and holds; it does not pulse.
- **Interruptible.** Scrolling back reverses scroll-linked motion; a spring that is mid-flight
  retargets from its current position and velocity rather than restarting.
- **Off-screen work stops.** Each animated section starts its loop when it enters the viewport
  (IntersectionObserver) and stops it when it leaves. Idle float uses CSS animations, paused
  off-screen with `animation-play-state`.
- **Frame-rate guard.** The existing `fps-guard` drops to the static layout if the frame rate
  stays under 30 fps for two seconds.

### 4.2 Hero

- Three phones at fixed composed positions: the price ladder in front, the review conversation
  and the playbook behind it to each side.
- Scroll parallax: phones move at different rates (0.92×, 1.0× and 1.08× of the scroll, through
  `translate3d`) and rotate by at most 6° over the hero's height.
- Idle float: a ±6 px vertical drift over 6 to 9 s per phone, out of phase. Pauses off-screen.
- The tagline and CTA do not move. The LCP element is the headline text, not a phone image.

### 4.3 The floor holds

The page scrolls normally through a tall section (about 220 vh on mobile) with a sticky stage
inside it. Scroll progress drives four beats:

1. **Ladder appears** (0 to 0.15): the floor line draws from left to right with its label,
   "Your floor ₹38,000"; the target and opening rungs sit above it, unlit.
2. **Offers fall** (0.15 to 0.6): each offer card is released at its own scroll point and falls
   from above the stage under a custom damped spring (stiffness ≈ 170, damping ≈ 14, mass 1),
   with a small random tilt fixed at build time, so the layout is the same for every visitor.
3. **The floor stops them** (on contact): a card's spring target is the floor line, not its own
   value's position. It hits the line, bounces a few pixels back up (the line absorbs most of
   its speed) and settles. Cards stack on the line, each a few pixels higher, then fade to about 40 % opacity.
   A card never crosses the line, in any frame: its position is clamped at the line, and a unit
   test checks this for every frame of the simulation.
4. **Rungs light** (0.6 to 0.85): the target, then the opening rung brighten (opacity of a glow
   layer) and show their values from the engine.

The spring is about 40 lines of our own code (semi-implicit Euler at a fixed 1/120 s step,
frame-rate independent). No animation library. If a library is ever proposed, its licence is
checked and reported to the coordinator first.

Caption, always visible and not animated: "Nothing goes below your floor, and every number is
explained."

### 4.4 How it works

One sticky phone, five static screenshots. As each step's caption crosses the middle of the
viewport, the phone cross-fades to that screen (opacity, 200 ms). Without motion, the five
steps are a plain list, each with its own screenshot.

## 5. Fallbacks

There is one static composed layout, written first. Motion is added only when all of these hold:

- `prefers-reduced-motion: no-preference`;
- JavaScript ran;
- for the existing 3D ladder, WebGL is available (§6.1).

| Situation | What the visitor sees |
| --------- | --------------------- |
| `prefers-reduced-motion: reduce` | The static layout. The phones are composed, not floating. The floor section shows its final state: three offer cards resting at the line, faded, with the rungs lit. No parallax, no float, no reveals. |
| WebGL unavailable or failing | The same static layout, plus the existing poster for the 3D stage. Nothing on the page needs WebGL to be understood. |
| No JavaScript | The static layout. Every section is visible (reveals only hide content once JS has marked the page `data-motion="on"`). |
| Low frame rate (fps-guard) | Switches to the static layout mid-session, without a jump: elements move to their final state. |

Everything that is drawn is also text: the offer amounts, the floor label and the rung values
are real text in the DOM, not pictures, and screen readers get them in a logical order.

## 6. Performance budgets

The budgets are in `apps/site/budgets.ts` (not T8's file) and are not loosened. Measured
baseline on main `cd3b488` (owner brief): hero 3D JS 239.7 KB gzip of 350 KB.

| Budget | Limit | T8 rule |
| ------ | ----- | ------- |
| HTML + CSS (gzip) | 50 KB | New CSS for the five sections stays under 12 KB gzip in total. |
| Everything before interaction | 300 KB | Hero phone images are AVIF/WebP, sized to the slot with `srcset`. The front phone loads eagerly; the other two use `loading="lazy"` and `decoding="async"`. |
| Hero 3D JS after first scroll | 350 KB | Unchanged unless the owner removes the 3D ladder (§6.1). |
| Scene total | 1.5 MB | Unchanged. |
| LCP, throttled mobile | 2.5 s | LCP stays the headline text. No web font blocks it (the fonts already use `font-display: swap`). |
| CLS | 0.1 | Every image and phone has a fixed aspect ratio. Motion is transform-only. |
| TBT before interaction | 200 ms | The motion JS for all sections is one small module, under 6 KB gzip, that loads with `type="module"` (deferred) and does no work until a section is near the viewport. |

Measured before and after each PR with `npm run test:budget`, under the shared e2e lock. The
motion spike's own numbers are in §10.

### 6.1 The existing 3D ladder

The current hero has an R3F ladder scene behind a poster (`[data-stage]`), and the existing
`budget.spec.ts` and `hero.spec.ts` depend on it. The brief puts CSS phones in the hero. T8's
proposal, for the owner and coordinator to decide before phase B:

- **Option 1 (default):** keep the 3D ladder, but move it below the hero, as the "How a ladder
  is built" story. It keeps its poster, its first-interaction loading and `[data-stage]`, so
  the budget tests still measure it. The hero becomes CSS-only.
- **Option 2:** retire the 3D ladder. That cuts about 240 KB of JS but needs a contract-update
  PR for `budget.spec.ts`, which T8 does not own.

## 7. Accessibility

- axe: no serious or critical violations, at 360 and 1280 px, with motion on and off.
- Colour: only token pairs, which already pass WCAG AA. Any new pair (for example muted text on
  a faded offer card) is computed and listed in the PR. A faded card is decorative once its
  amount is also in the caption list; it carries `aria-hidden`, and the amounts are read once,
  in order, from a visually hidden list.
- Focus: `--mb-color-focus` outline, 2 px, offset 3 px, on every interactive element, never
  removed. Focusing inside an animated section jumps it to its final state.
- Headings in order (one `h1`, then `h2` per section); landmarks `header`, `main`, `footer`.
- Touch targets at least 44 × 44 px. Body text at least 16 px at 360 px.
- No information carried by motion or colour alone.

## 8. Copy and claims

Claims allowed, each backed by a test in the repo:

- **On-device reading.** The extraction runs in the browser (T1); the app's CSP has no
  third-party `connect-src` for OCR.
- **No account.** The app has no sign-in route.
- **Safety check.** `checkDraft` rejects drafts with numbers that are not in the playbook (T4
  tests, fail-closed).
- **"MolBhav never contacts your client."** The app only drafts; nothing in the app or the
  Worker sends a message.

Not allowed: testimonials, user counts, accuracy figures we have not measured, "AI-powered"
superlatives, and any phrase from another brand (the word "creditworthy" included).

## 9. What is NOT copied

The owner's brief names the _craft_ of high-end fintech landing pages as inspiration: dark
canvas, big type, one accent, floating devices, scroll choreography, falling elements. These are
general techniques. T8 uses them and nothing else from any site:

- **No code, CSS, markup, images, illustrations, icons, fonts, copy, taglines or layouts are
  taken from any third-party site.** No third-party site is fetched, inspected or used as a
  visual reference while building.
- **Copy is our own.** The tagline, the Hinglish line and every caption were written for
  MolBhav. The word "creditworthy" and any phrase associated with another brand are banned.
- **The phone is generic.** A plain rounded rectangle of our own proportions, with no
  manufacturer's outline, camera layout, buttons, notch shape or logo.
- **Screens are ours.** Only screenshots of the MolBhav app, made by our own script.
- **The signature moment is ours.** Offers stopping at a floor line is the product's own idea
  (the engine's floor rung), not a recreation of another site's animation.
- **Colours and type come only from our locked tokens** and the two fonts already in the
  repo (IBM Plex Sans, Fraunces; both SIL Open Font License, bundled through Fontsource).
- **Libraries.** None added for motion. Any later proposal goes to the coordinator with its
  licence first.

## 10. Motion spike (phase A)

Branch `phase-t8-spike` (pushed, never merged): THE FLOOR HOLDS on a separate test page, with
its cost measured on the same throttled mobile profile as `budget.spec.ts` (360 × 740, 4× CPU,
150 ms RTT, 1.6 Mbps). Results are in `docs/progress/PROGRESS.md` and in the report to the
coordinator.

## 11. Open questions for the owner

1. The 3D ladder: Option 1 (move below the hero) or Option 2 (retire it, via a contract PR)?
   See §6.1.
2. The review-conversation screenshot needs a sample client message. It will be the fixture
   T1's tests already use, not new text. Is that acceptable?
3. Tokens: none needed for phase B. A stronger glow on the floor line can be built from
   `--mb-glow-color`. If that is not enough, T8 will propose tokens v1.1 to the coordinator.
