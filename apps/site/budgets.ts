/**
 * Showcase performance budgets. Sources: docs/product/08_experience_and_brand.md §8.3
 * (the 300 KB, 2.5 s LCP and 30 fps rules). HTML + CSS and CLS were approved by the owner in
 * the Phase A2 revision; TBT applies to the window before the first interaction.
 * The 3D ladder was retired (owner decision, 2026-12-08; contract PR #25): its two budgets
 * (hero 3D JS 350 KB, 3D scene 1.5 MB) went with it. Every other value is unchanged.
 * Sizes are compressed bytes on the wire (gzip from scripts/serve.mjs).
 */
export const budgets = {
  /** 08 §8.3: initial page weight (HTML, CSS, fonts, JS, the images on load) */
  initialPage: 300 * 1024,
  /** approved (A2 revision): the HTML document plus its CSS */
  htmlAndCss: 50 * 1024,
  /**
   * T8: all of the page's JavaScript (the motion module). Measured 1.8 KB gzip at the
   * retirement of the 3D ladder; budget = that plus a stated margin of 2.2 KB for phase C.
   */
  pageJs: 4 * 1024,
  /**
   * Contract #25: JavaScript loaded after the first interaction. Measured 0 bytes (nothing is
   * loaded later), and the margin is 0: a later chunk needs a new budget decision.
   */
  jsAfterInteraction: 0,
  /** 08 §8.3: Largest Contentful Paint on the lab mobile profile */
  lcpMs: 2500,
  /** approved (A2 revision): Cumulative Layout Shift, at load and after scrolling through */
  cls: 0.1,
  /** A2: Total Blocking Time in the window before the first interaction */
  tbtMs: 200,
  /** T8: Total Blocking Time while scrolling through the hero and THE FLOOR HOLDS (same limit) */
  tbtScrollMs: 200,
} as const;

/** Lighthouse-like mobile lab profile, applied through the Chrome DevTools Protocol. */
export const mobileProfile = {
  viewport: { width: 360, height: 740 },
  rttMs: 150,
  downloadKbps: 1638.4,
  uploadKbps: 675,
  cpuSlowdown: 4,
} as const;
