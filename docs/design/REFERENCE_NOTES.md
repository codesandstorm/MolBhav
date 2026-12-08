# Reference notes: a premium fintech landing page (design study)

**Status:** T8 phase 0, design study. Owner instruction, 2026-12-08.
**Studied:** the public home page of cred.club. It is the same page as their landing page; no other page was opened.
**How:** one visit as a normal visitor, at 1280 × 800 (desktop) and 360 × 740 (mobile, touch), using Playwright (Edge).

- I scrolled the page from top to bottom at about half a viewport per step.
- I took still frames for my own analysis only. They were kept outside the repository and deleted once these notes were written.
- I did not crawl, mirror or download anything. I did not read or save their HTML, CSS, scripts, images, video, fonts, SVGs or copy.
- The only other thing recorded was a count of requests by type (shown under Performance below).

**What this file is:**

- Abstract observations in my own words.
- No quotes of their copy, no colour values, no measurements taken from their code.
- Durations are estimates from frames about half a second apart, so treat them as rough.

The second half of this file, [How MolBhav differs](#how-molbhav-differs), is the part that binds our design. [DESIGN.md](DESIGN.md) builds on it.

---

## 1. Section order and the purpose of each

| #   | Section (my name for it)      | Purpose                                                                                                                                                                                                                                                                                                                                       |
| --- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Arrival hall**              | First impression. A full-bleed rendered architectural interior (a long dark hall lined with tall fins, with warm light at the edges) plays as a slow loop behind a very large centred serif headline and one small line of support text. Logo top left; a compact menu control top right. The message is exclusivity and calm.                |
| 2   | **Manifesto**                 | A spaced uppercase kicker above a long statement set as a large serif paragraph in a narrow column. The paragraph brightens a few words at a time as you scroll, from dim grey to full white. It sets the brand's values before any product appears.                                                                                          |
| 3   | **Single device reveal**      | One dark phone, front-on and centred, with only a brand mark on its screen. It rises and grows into view as you scroll, followed by a headline and a short paragraph under it. It introduces "there is an app" with no product detail yet.                                                                                                    |
| 4   | **Core feature**              | A left-aligned headline and short paragraph beside an abstract burst of thin, light-like strokes in one saturated accent. It names the main product benefit.                                                                                                                                                                                  |
| 5   | **Feature shelf**             | A headline, then a horizontal row of tall cards that runs past the right edge. Each card has a small icon with a spaced-caps label, a bold sans title of two or three short lines, an outlined call to action, and at the bottom a vivid product render lit by a saturated colour that differs per card. The other features are browsed here. |
| 6   | **Rewards (falling objects)** | A large centred serif headline with one short line under it, set against a scene of translucent, glassy spheres with small objects inside. They tumble down and gather around the text. The scene was much clearer at 360 px than in my desktop frames, where the text sat over black. It sells the rewards emotionally.                      |
| 7   | **Security**                  | A small shield/lock icon, a spaced-caps kicker, then a centred sans paragraph that brightens line by line as you scroll. It reassures about data.                                                                                                                                                                                             |
| 8   | **Social proof**              | A serif headline on the left and two large rating figures with small star rows and store labels on the right. It shows public approval.                                                                                                                                                                                                       |
| 9   | **Threshold closer**          | A tall, nearly closed doorway with intense white-gold light spilling through the gap, beside a very large stacked serif headline, a short paragraph and the download action. It is the final call, framed as being let in.                                                                                                                    |
| 10  | **FAQ**                       | One collapsed accordion row, centred.                                                                                                                                                                                                                                                                                                         |
| 11  | **Footer**                    | Logo, a small promotional card for another product, four or five link columns under spaced-caps headings, a strip of partner and certification badges with a one-line security claim, then legal text.                                                                                                                                        |

A persistent element appears on every desktop screen: a small bordered panel in the bottom-right corner with a scan code and a two-word download label. On mobile it is replaced by an outlined text button inside the hero and the closer, plus a top bar with the logo and two square icon buttons.

## 2. Visual hierarchy

- Each screen has one idea. Almost every section is a centred single column, with one dominant headline, one small paragraph and at most one image or scene. Sections 4, 5 and 8 are the only left-aligned or two-column ones.
- The headline always wins. The display serif is 5 to 7 times the body size, so the eye lands on it first, then on the imagery, then on the small text.
- Calls to action are quiet: thin outlined rectangles with spaced-caps labels and an arrow. They never use a filled colour block. The persistent scan panel does the selling.
- The imagery carries the colour. The type stays white or grey.

## 3. Type scale and weight contrast (approximate)

- **Display:** a heavy, high-contrast serif in lowercase (sentence fragments, no capitals). Leading is very tight (about 0.95–1.05) and tracking slightly tight.
  - Desktop headlines run at roughly 6–7 % of the viewport width (about 80–90 px at 1280).
  - On mobile they drop to roughly 9–10 % of the width (about 32–36 px at 360) and stack to three or four lines.
- **Statement text:** the manifesto paragraph uses the same serif at about a third of the display size, at a regular weight, with generous leading (about 1.5).
- **Body:** a geometric sans at about 13–15 px, light to regular weight, in muted grey, with short measures of about 45–60 characters.
- **Micro labels:** the same sans at about 11–12 px, uppercase, very wide tracking (about 0.15–0.25 em). Used for kickers, card labels, button labels and footer headings.
- **Weight contrast:** heavy serif against light sans. The jump in weight is as large as the jump in size, and that pairing is the main source of the "premium" feel.

## 4. Spacing and layout rhythm

- Sections are tall: most take one full viewport or more, and the scenes (hall, phone, falling objects, door) run longer than a viewport while they play.
- There is a lot of pure black between sections; the gaps are often 30–50 % of the viewport height.
- Content sits in a narrow centred column (about 50–60 % of the width on desktop). Only the feature shelf breaks the grid by bleeding off the right edge.
- Inside the shelf, the cards are about a third of the content width and as tall as a phone, separated by small gaps and outlined by hairline borders.
- On mobile the side margins are about 16–20 px. Sections keep their order and their centred composition; the gaps shrink but stay large.

## 5. How colour roles are used (roles only, no values)

- **Base:** close to pure black everywhere, with the occasional slightly lifted band (FAQ, social proof) to mark a change.
- **Primary text:** pure white for headlines; a mid grey for body and secondary text. A darker grey is used for the "not yet lit" words in the scroll-brightened paragraphs.
- **Warm light:** amber and gold, used only inside rendered scenes (the hall's edge lights, the door's spill) and never on type or controls. It means warmth, value and arrival.
- **Product accents:** saturated, electric hues (a magenta, a violet, a green, a teal), one per feature, used only as lighting in the product renders and in the light-stroke burst. They give each feature its own identity.
- **Lines:** hairline borders in a low-contrast grey on cards, buttons and the scan panel.
- **Rule:** colour lives in the imagery, and the interface itself stays monochrome.

## 6. Motion

| What moves                  | How (estimated)                                                                                                                                                                                                                       | Trigger                                                     |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Hall background             | A slow looping video: the edge lights breathe and drift over several seconds. Near-linear and calm.                                                                                                                                   | Time: it plays on load, with no scroll link.                |
| Manifesto and security text | Words or lines go from dim to bright. Each change is quick (about 0.2–0.4 s), but the progression follows scroll position.                                                                                                            | Scroll-scrubbed: scroll back and they dim again.            |
| Single phone                | It rises from below and grows slightly to its resting size as the section crosses the viewport. Smooth ease-out; nothing bounces.                                                                                                     | Scroll-linked.                                              |
| Feature shelf               | The row slides sideways; on touch it is a swipeable strip with the next card peeking in.                                                                                                                                              | User drag, or scroll on desktop.                            |
| Falling objects             | Translucent spheres fall from the top, tumble slightly and settle around the headline. The fall looks like pre-rendered footage with gentle easing and soft collisions, not live physics. It reads as a few seconds long, then holds. | It starts when the section enters the viewport; video-like. |
| Door closer                 | The light in the gap intensifies or the door eases wider as you approach. Slow.                                                                                                                                                       | Scroll-linked or on entry.                                  |
| Page chrome                 | No visible hover theatrics in the frames; buttons stay static.                                                                                                                                                                        |                                                             |

- **Choreography:** motion is never spread across many small items at once. Each section has one moving subject, and that is what makes it feel cinematic rather than busy.

## 7. Depth and tactility

- **Rendered, physically lit 3D** (the hall, the door, the glass spheres, the product renders) with rim light, volumetric glow and soft reflections. The depth comes from lighting, not from interface shadows.
- **Real materials:** glass, brushed metal, glossy phone bodies.
- **Interface surfaces stay flat:** a hairline border on black, no drop shadows, no rounded cards. The flat interface against the rich imagery heightens the contrast.
- **The single phone** is a straight-on, nearly flat render, without the dramatic perspective of the rendered scenes.

## 8. Performance tactics I could infer

- **Request counts by type** (nothing was saved):
  - At load: about 29 scripts, 29–33 images, 8 font files, 1 stylesheet and 5 media streams at desktop (14 on mobile).
  - While scrolling: a few more media streams and images.
  - So some heavy media loads lazily as sections approach, and more media starts eagerly on mobile.
- The scenes are video rather than live 3D, which keeps rendering cost predictable on phones.
- The page is clearly built for a premium experience rather than a small byte budget. **Our 300 KB budget rules this approach out**, which is a constraint that pushes us toward a different approach, not a copy.
- I could not confirm the use of poster frames or reduced-motion handling from a visit alone.

## 9. Mobile adaptations

- The headlines stack into three or four short lines and stay centred.
- The persistent scan panel disappears. An outlined download button sits inside the hero and the closer, and a slim top bar holds the logo plus two square icon buttons.
- The feature shelf becomes a single-card swipe strip with the next card peeking in.
- The falling-object scene becomes more prominent and frames the headline tightly.
- The footer link columns collapse into accordions.
- The section order is the same as on desktop. Nothing is removed; everything is simply narrower and taller.

---

## How MolBhav differs

Rules for every section below:

- **Nothing on the MolBhav page may be a recognisable reproduction of any section above.**
- **Copy:** our own lines only: "Know your floor. Name your price.", "Apna rate, apni baat.", "Let the offers fall. Your floor holds."
- **Assets:** our own illustrations, our own app screens, our own code.
- **Palette:** the owner's palette (tokens v1.1; see the owner decisions at the top of [DESIGN.md](DESIGN.md)).
- **Metaphor:** **the gold floor line and the offers that stop on it.** It is a working, explained calculation, not a mood.

### Whole page (global)

- [ ] **Metaphor:** the floor line, a horizontal gold rule that is a real number from the user's own costs. Theirs is architecture and arrival (hall, door) and luck (falling rewards).
- [ ] **Type:** Fraunces in **sentence case with capitals**, at a medium-heavy weight with **soft optical serifs**, against IBM Plex Sans at **regular weight**. No all-lowercase headlines and no ultra-heavy, high-contrast display cut.
- [ ] **Colour:**
  - A near-black base, **emerald** for what you can press, and **gold** reserved for money and the floor line.
  - Colour belongs to the interface and the data, not to rendered scenes.
  - No electric magenta or saturated neon. The four feature tiles each have a soft, low-alpha glow (owner decision, 2026-12-09); it never carries meaning.
- [ ] **Imagery:**
  - No photoreal 3D renders, glass or architecture.
  - Flat, line-based **illustration** (rungs, rules, ledger ticks) and **real app screenshots** marked "Sample data".
- [ ] **Labels:** every number carries a visible FACT / CALCULATION / ESTIMATE label. They have none; ours makes honesty part of the visual language.
- [ ] **Persistent chrome:** no floating scan-code panel and no sticky download box. One sticky top bar, with the navigation and "Start a deal".
- [ ] **Weight:** a page of at most 300 KB before interaction, no video on load, and CSS/DOM motion only. Theirs is video- and script-heavy.

### 1. Hero ("Know your floor. Name your price.")

|              | Theirs                                                | Ours                                                                                                                                              |
| ------------ | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Composition  | One centred headline over a full-bleed rendered scene | **Two columns from 768 px**: the headline, the Hinglish line and two actions on the left, **three fanned phones** on the right; stacked on mobile |
| Metaphor     | Walking into an exclusive hall                        | Your number, ready before the conversation starts                                                                                                 |
| Copy         | Theirs                                                | "Know your floor. Name your price." with "Apna rate, apni baat."                                                                                  |
| Palette      | Black, warm render light                              | Emerald base, gold underline on "Name your price."                                                                                                |
| Illustration | Photoreal 3D interior                                 | Real app screens in a plain generic phone frame; no environment                                                                                   |

Differences (at least 3):

1. Text and product share the first screen; our headline is not centred over a scene.
2. Three tilted phones with distinct real screens (review, ladder, playbook), drifting by parallax. They have no logo-only phone and no rising single device.
3. A bilingual line in Hinglish sits under the headline; they have no second-language line.
4. The optional owner video (a muted loop with a poster frame first, never the LCP element) sits **behind the phones, dimmed**, never as an architectural full-bleed hero. No video ships until the owner provides one.

### 2. THE FLOOR HOLDS ("Let the offers fall. Your floor holds.")

|                   | Theirs (falling objects)                    | Ours                                                                                                                   |
| ----------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| What falls        | Decorative glass spheres with prizes inside | **Labelled offer cards** (FACT chips, rupee amounts: ₹35,000 / ₹30,000 / ₹25,000)                                      |
| What they land on | Nothing; they pile around the text          | **A gold floor line** labelled CALCULATION "Your floor ₹38,000"                                                        |
| Engine            | Pre-rendered footage                        | **Live physics in our own code** (gravity, a small bounce, never crossing the line), scrubbed by scroll and reversible |
| Meaning           | Luck and reward                             | **Control:** no offer goes below your floor, and every number is explained                                             |

Differences (at least 3):

1. The falling items are text-bearing data cards on a flat surface, not glossy 3D objects.
2. A hard horizontal boundary that the motion **respects** is the whole point. Theirs has no boundary.
3. After landing, the cards **stack at 75 % opacity** with no fade, and the ladder rungs light up with a gold edge drawn in (transform only). There is no glow bloom.
4. Reduced motion gives a composed static layout, and scrolling back undoes the fall. Theirs plays once like footage.

### 3. How it works (three steps)

|              | Theirs (feature shelf)                                               | Ours                                                                                                                                           |
| ------------ | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Composition  | A horizontal strip of tall neon-lit cards that bleeds off the screen | **One sticky phone** whose real screen changes as **numbered captions** (1 → 5) scroll past along a thin gold rule (VISUAL_DIRECTION §3, §4.4) |
| Metaphor     | A catalogue of features                                              | One deal, step by step: upload a screenshot → confirm the amounts → playbook → why this number → a draft with a safety check                   |
| Illustration | A vivid product render per card                                      | **Real app screens** in our generic phone, plus a **line icon on a 24 px grid** per step                                                       |

Differences (at least 3):

1. A vertical sequence instead of a horizontal swipe; nothing bleeds off the edge and nothing scrolls sideways.
2. Steps are numbered and ordered. Theirs are parallel features with no order.
3. No per-item colour identity: one gold accent across all steps, with emerald surfaces.
4. Each step's action is a text link inside the flow, not an outlined spaced-caps button.

### 4. Trust and privacy ("Private by default")

|         | Theirs (security plus social proof)                                         | Ours                                                                                                                                                                               |
| ------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Content | A shield icon and a centred line-by-line reveal; ratings, star rows, badges | **Concrete statements of how it works** (VISUAL_DIRECTION §3): on-device reading, no account, a safety check that rejects invented numbers, and MolBhav never contacts your client |
| Proof   | Public ratings and member counts                                            | **No ratings, user counts or testimonials** (banned by the claims register); the proof is the mechanism, with a link to the privacy page                                           |
| Motion  | Scroll-scrubbed brightening of text                                         | **No text motion** (the no-fade rule); at most the section rises once on entry                                                                                                     |

Differences (at least 3):

1. A **two-column ledger layout** (claim on the left, "how we keep it" on the right) instead of a centred manifesto.
2. Our icon set: line icons, no shield emblem as a centrepiece.
3. No numbers presented as social proof; every number on the page is a labelled calculation or fact about the user's own deal.
4. No partner or certification badge strip.

### 5. Final call to action ("Start a deal")

|         | Theirs (threshold closer)                      | Ours                                                                                          |
| ------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Image   | A rendered doorway with light spilling through | **The floor line returns**, drawn edge to edge in gold, with the call to action resting on it |
| Message | You will be let in (exclusivity)               | You are ready (your number is known)                                                          |
| Action  | An outlined button plus the scan panel         | **One filled gold button**, "Start a deal", linking to the app; one quiet secondary link      |

Differences (at least 3):

1. No architecture and no light-through-a-gap image. The closer reuses **our** metaphor, so the page ends where the story began.
2. A filled primary action in our accent rather than an outlined spaced-caps button.
3. An open invitation tone (anyone with a quote to defend), not a members-only tone.

### 6. Footer

|         | Theirs                                                | Ours                                                                                                                                 |
| ------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Content | A product promo card, 4–5 link columns, badges, legal | **One row**: the logo, How it works, Privacy, Try it, then the project and non-affiliation line already fixed in VISUAL_DIRECTION §3 |
| Mobile  | Accordions                                            | A single wrapped row; no accordions (there are too few links to need them)                                                           |

Differences (at least 3):

1. Minimal: no promo card, no badge strip and no multi-column directory.
2. No accordions on mobile.
3. It carries the emerald surface with a hairline gold rule on top instead of a plain black field.

### Things we will deliberately NOT use (from the study)

- Any rendered architecture: halls, fins, doorways, light through a gap.
- Glass spheres, or any decorative falling objects that are not our labelled offers.
- Paragraphs that **fade** in word by word or line by line as you scroll. (The owner asked for one story paragraph that brightens; ours is a colour step between two AA colours, never an opacity fade, on our own copy, and every word is bright without JavaScript or under reduced motion.)
- All-lowercase heavy serif headlines.
- A persistent floating scan-code or download panel.
- Saturated neon product lighting. (Each feature tile's soft glow is an owner decision; the accent colour stays one emerald.)
- Rating figures, star rows or member counts.
- Spaced-caps outlined buttons as the main action style.
