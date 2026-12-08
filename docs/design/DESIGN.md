# MolBhav showcase: design (T8)

**Status:** approved and built, with the owner's decisions of 2026-12-09 below. The design study is in [REFERENCE_NOTES.md](REFERENCE_NOTES.md).

> **Owner decisions (2026-12-09).** Where these disagree with anything later in this file, they win.
>
> - **Palette:** the owner's values, landed as tokens v1.1 (PR #39; ratios in [15_design_language.md](../product/15_design_language.md) §4.1). Background `#060B0A`, surface `#0D1514`, raised `#141F1D`, border `#22302D`, text `#F3F1EA`, muted `#9FA8A3`. **Emerald `#2EE6A6` is the interactive colour** (buttons, links, focus). **Gold `#F2C46D` is money and the floor line only.** Red `#FF5C5C` is warning and walk-away only. The owner's border is decorative only (1.44:1); UI borders use the derived `#4E6F68` (3.58:1). §3 below is kept as the history of the proposal.
> - **Story reveal:** a large serif paragraph whose words brighten as you scroll. It is a **colour step** from muted (8.1:1) to text, never an opacity fade, so every word passes AA in every frame and the no-fade rule holds. Without JavaScript, under reduced motion or on focus, every word is bright.
> - **Feature tiles:** four tiles, each with its **own soft glow** (`--mb-glow-tile-*`, tokens v1.1) behind an original line illustration. The glows are low-alpha backgrounds, not neon, and never carry meaning; the tile's heading does.
> - **Hero background:** with no owner video, a slow dust canvas. It uses the **text colour** at low alpha, not gold, because gold means money.
> - **How it works:** four steps (add the chat, check the amounts, understand their offer, get your playbook), matching the app as it is today.
- It builds on [VISUAL_DIRECTION.md](VISUAL_DIRECTION.md). Where the two disagree, this file says so explicitly (§3 for the palette); everything else in VISUAL_DIRECTION stands.

Everything here is MolBhav's own: the copy, the metaphor, the palette, the illustrations, the app screens and the code. The "How MolBhav differs" checklist in REFERENCE_NOTES.md is binding. A section that fails it is redesigned, not shipped.

## 1. Idea and copy

**The metaphor:** a **gold floor line.** It is the lowest price the freelancer can accept, computed from their own costs and labelled as a CALCULATION. Offers fall toward it and stop. Above it, the target and opening rungs light up.

| Where          | Copy (ours)                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------- |
| Hero headline  | **Know your floor. Name your price.**                                                                               |
| Hinglish line  | _Apna rate, apni baat._                                                                                             |
| Floor section  | **Let the offers fall. Your floor holds.** Caption: "Nothing goes below your floor, and every number is explained." |
| Primary action | **Start a deal** (links to the app)                                                                                 |

Copy rules:

- English with short Hinglish accents.
- Sentence case with capitals.
- Only claims a test proves; no ratings, user counts or testimonials (claims register).
- Every number visible on the page carries its label chip (FACT, CALCULATION, ESTIMATE, USER DECISION or RECOMMENDATION).

## 2. Type

The faces are unchanged (locked tokens): **Fraunces** for display, **IBM Plex Sans** for everything else.

| Role                  | Face, weight                             | Size (360 → 1280)                         | Leading | Notes                                                                                                   |
| --------------------- | ---------------------------------------- | ----------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------- |
| Display (h1)          | Fraunces, about 600, soft optical serifs | `--mb-text-display` (about 2.4 → 4.5 rem) | 1.05    | Sentence case; "Name your price." in italic with a gold underline rule                                  |
| Section headline (h2) | Fraunces, about 560                      | about 1.75 → 2.75 rem                     | 1.1     | One headline of at most 8 words per section                                                             |
| Big numbers           | Fraunces, tabular figures                | about 1.5 → 2.25 rem                      | 1.0     | Always inside a labelled element                                                                        |
| Body                  | Plex Sans 400                            | 1 → 1.125 rem                             | 1.55    | Measure of 60–70 characters                                                                             |
| Label chip            | Plex Sans 600                            | 0.75 rem                                  | 1.2     | Uppercase, tracking 0.08 em, inside a pill, so it reads as a data label rather than a decorative kicker |
| Kicker                | Plex Sans 600                            | 0.8125 rem                                | 1.3     | Sentence case, normal tracking, preceded by a short gold rule (not spaced capitals)                     |

- **Weight contrast** comes from a medium-heavy serif against a regular sans, a deliberately softer jump than a heavy, high-contrast display cut (REFERENCE_NOTES §3).
- **Font swap:** line counts stay identical across the fallback and the web font (the `h1-line` nowrap and stacked actions below 30 rem stay as built; CLS budget 0.1).

## 3. Palette: emerald and gold (proposal, superseded)

> **Superseded** by the owner's palette (see the decisions at the top). Kept as a record of the proposal.

> **This needs the owner's decision.** The tokens in `packages/tokens/src` are **locked** and are not T8's to edit. Today they are the warm copper set that the live site uses.
>
> - **If the owner approves** the emerald/gold set below, it lands through a tokens contract PR (owner-instructed), and the site then switches by token name only.
> - **Until then** the site keeps the locked copper tokens.
>
> No owner hex codes were given in chat, so these values are T8's proposal.

| Role                                                              | Proposed token                                | Value                 |
| ----------------------------------------------------------------- | --------------------------------------------- | --------------------- |
| Page base                                                         | `--mb-color-bg`                               | `#06120E`             |
| Band (alternate sections)                                         | `--mb-color-bg-band`                          | `#0A1A15`             |
| Surface (cards, phone bezel)                                      | `--mb-color-surface`                          | `#0F241D`             |
| Raised surface                                                    | `--mb-color-surface-raised`                   | `#153128`             |
| Hairline border                                                   | `--mb-color-border`                           | `#24463B`             |
| Strong border (focus ring base, inputs)                           | `--mb-color-border-strong`                    | `#6F9284`             |
| Text                                                              | `--mb-color-text`                             | `#F5F0E4`             |
| Muted text                                                        | `--mb-color-text-muted`                       | `#A8BCB3`             |
| **Gold** (floor line, floor value, primary action, lit rung edge) | `--mb-color-accent`                           | `#E6B84A`             |
| Deep gold (pressed action, underline rule)                        | `--mb-color-accent-deep`                      | `#C99A2E`             |
| Text on gold                                                      | `--mb-color-text-on-accent`                   | `#17110A`             |
| Focus ring                                                        | `--mb-color-focus`                            | `#F3D27A`             |
| Emerald highlight (links, "kept" state)                           | new: `--mb-color-emerald`                     | `#5BD3A6`             |
| Chip background and text                                          | `--mb-color-chip-bg` / `--mb-color-chip-text` | `#173A2F` / `#E9DDB8` |

**Contrast measured** with the WCAG 2.x relative-luminance formula; AA needs 4.5:1 for text and 3:1 for UI parts:

| Pair                                  | Ratio                 | Needs | Pass |
| ------------------------------------- | --------------------- | ----- | ---- |
| Text on base / surface / raised       | 16.78 / 14.31 / 12.30 | 4.5   | yes  |
| Muted text on base / surface / raised | 9.55 / 8.14 / 7.00    | 4.5   | yes  |
| Gold on base / surface / raised       | 10.28 / 8.77 / 7.54   | 4.5   | yes  |
| Deep gold on base                     | 7.40                  | 4.5   | yes  |
| Text-on-gold on gold / on deep gold   | 10.10 / 7.27          | 4.5   | yes  |
| Emerald on base / surface             | 10.28 / 8.77          | 4.5   | yes  |
| Focus ring on base / surface          | 13.00 / 11.09         | 3     | yes  |
| Chip text on chip background          | 9.21                  | 4.5   | yes  |
| Strong border on base / surface       | 5.56 / 4.74           | 3     | yes  |

Colour rules:

- **Gold is scarce.** It marks exactly four things: the floor line, the floor value, the primary action and the lit rung edges. Nothing decorative uses it.
- **Emerald is the material.** It is used for surfaces, bands and the occasional link. It is never a glow and never a neon.
- Gold and emerald have **equal luminance** (both 10.28:1 on base). So no meaning relies on hue alone: every state also has a label, a shape or a position (chips, the line, the stacked cards).
- No per-section accent colours and no saturated product lighting (REFERENCE_NOTES, "How MolBhav differs").

## 4. Layout and rhythm

- **Mobile first** at 360 px, then 768 px and 1280 px. Content max width is 72 rem with side margins of 1.25 rem (360) to 2.5 rem (1280).
- **Section spacing** uses the locked space scale: about 4 rem between sections on mobile and 7 rem on desktop. That is generous, but not viewport-sized gaps.
- **Grid:**
  - one column below 48 rem;
  - from 48 rem, a **12-column grid**;
  - the hero and THE FLOOR HOLDS split 7/5 (text/visual); How it works splits 5/7 (captions/sticky phone).
- **Alignment:** text is left-aligned throughout; only the final call to action is centred (one exception, so it reads as an ending).

## 5. Sections

### 5.1 Hero

- **Left column:**
  - kicker;
  - the h1 on two lines: "Know your floor." then "Name your price.", the second in italic with a **gold underline rule** drawn under it;
  - the Hinglish line;
  - one sentence of promise;
  - **Start a deal** (filled gold) and "See how it works" (text link).
- **Right column:** three generic phones (VISUAL_DIRECTION §3.1) fanned at small angles: review left, ladder front, playbook right. Real app screens, captioned "Sample data".
- **Motion:** scroll parallax and a slow idle float, both as built.
- **Optional video slot** (empty until the owner supplies a video; nothing is added by T8):
  - **Where:** a single `<video>` layer **behind the phones only**, inside the right column, dimmed to about 35 % brightness under an emerald overlay. Never full-bleed behind the headline.
  - **Attributes:** `muted`, `loop`, `playsinline`, `preload="none"` and a `poster` image. The poster is a small static WebP (≤ 25 KB) that is part of the 300 KB initial budget.
  - **Never the LCP element.** The h1 stays the largest contentful paint: the video box is smaller than the headline block and starts playing only after `load`, through an IntersectionObserver.
  - **Turned off when** reduced motion is set, the connection is `saveData` or 2G, or the page is hidden. In all those cases only the poster shows.
  - **No text** is placed over the video. The phones keep their own contrast.
  - **Budgets:** the video bytes count against no initial budget only because it loads after `load`. If it ever moves earlier, it needs a new budget decision.

### 5.2 THE FLOOR HOLDS (signature)

- **Headline:** "Let the offers fall. Your floor holds." The caption stays as in §1.
- **Stage:**
  - a **gold floor line** labelled CALCULATION "Your floor ₹38,000";
  - above it, the target and opening rungs (CALCULATION);
  - three offer cards (FACT: ₹35,000, ₹30,000, ₹25,000, the example deal's client offers).
- **Motion** (as built in phase B):
  - the line draws in from the left;
  - the cards are released in turn by scroll and fall under our own physics (gravity, a small bounce, clamped at the line, never crossing it);
  - landed cards stack and step down to 75 % opacity (no fade transition);
  - the rungs light up with a gold edge (transform only);
  - scrolling back undoes all of it.
- **Under reduced motion:** a composed static layout with the cards resting on the line.
- **Illustration style:** flat cards with a hairline border, the label chip and the amount in Fraunces figures. No 3D objects, glass or particles.

### 5.3 How it works

- **Layout:** one **sticky phone** on the right. On the left, five numbered captions along a thin gold rule: upload a screenshot → confirm the amounts → playbook → why this number → a draft with a safety check.
- **Behaviour:**
  - The phone's screen changes as each caption crosses the middle of the viewport. The image swap is a short cross-dissolve on the **image only**; text never fades.
  - On mobile the phone is not sticky: each step shows its own cropped screen inline.
- **Icons:** each caption has one line icon on a 24 px grid with one stroke weight (as built).

### 5.4 Trust ("Private by default")

- **Layout:** a two-column **ledger** of 4 rows, each with a claim on the left and how it is kept on the right:
  - on-device reading;
  - no account;
  - a safety check that rejects invented numbers;
  - MolBhav never contacts your client.
- **Rows:** separated by hairline emerald rules, with a gold tick (an icon, not a number) for each row.
- **No** badges, ratings or counts.
- **Motion:** the section rises once on entry (the existing reveal), with no text animation.

### 5.5 Final call to action and footer

- **Final call to action:**
  - the **gold floor line returns**, drawn edge to edge, with the centred headline above it;
  - **Start a deal** sits on the line as a filled gold button, with one secondary text link.
  - The page ends on the same metaphor it opened with.
- **Footer:**
  - one row on the band colour, with a hairline gold rule on top;
  - the logo, How it works, Privacy, Try it;
  - the project and non-affiliation line from VISUAL_DIRECTION §3;
  - on mobile it wraps; no accordions.

## 6. Motion rules (summary)

These carry over from VISUAL_DIRECTION §4:

- Motion explains; it never decorates.
- One moving subject per screen.
- Transforms only, written through the CSSOM (the CSP has no `unsafe-inline`).
- **No opacity transitions on anything that holds text.**
- Scroll-driven sections are reversible.
- An fps guard (under 30 fps for 2 s) switches to the settled layout.
- Reduced motion gives the static composed layout everywhere.
- Durations: entrances 400–600 ms with ease-out; the idle float has a 6 s period; image cross-dissolves take 240 ms. The floor physics is driven by scroll, not by time.

## 7. Illustration and imagery

- **Real app screens** only, produced by `apps/site/scripts/product-shot.ts`, using T1's synthetic fixture for the client chat and marked "Sample data".
- Drawn elements are **flat and line-based**: rules, rungs, ticks and the floor line, built in CSS or inline SVG on our 24 px icon grid.
- No photoreal renders, environments, glass, metal, light beams or particles.

## 8. Accessibility

- **AA contrast:** every pair in §3 passes; no text sits on an image or on the video.
- **Structure:** one h1, headings in order, a skip link, a visible focus ring (`--mb-color-focus`) and touch targets of at least 44 px.
- **Numbers:** every number is in a labelled element; alt text has no digits.
- **Quality gates:** axe is clean at 360 and 1280, at the top and with the floor settled (existing tests).

## 9. Performance

The budgets in `apps/site/budgets.ts` are unchanged by this file:

- initial page ≤ 300 KB;
- HTML + CSS ≤ 50 KB;
- page JS ≤ 4 KB, with 0 JS after interaction;
- LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms.

Unlike the studied page, there is no video on load, no rendered scenes and no third-party scripts.

## 10. Open decisions for the owner

1. **Palette:** decided by the owner (tokens v1.1, PR #39).
2. **Video:** supply the background video and its poster when ready. It goes into the slot in §5.1.
3. **Hero and THE FLOOR HOLDS:** decided by the owner's T8 brief (2026-12-09) and built in the landing redesign.
