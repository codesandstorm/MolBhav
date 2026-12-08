/**
 * Styles for the "Why this?" button and drawer. Only the locked design tokens v1.0
 * (`--mb-*` from @molbhav/tokens; dark only), IBM Plex Sans for text and Fraunces for titles.
 * Kept here, not in styles.css, so the drawer stays inside the T3 track's files; React 19
 * hoists and de-duplicates the <style> by its href.
 */
export const WHY_STYLE_HREF = 'molbhav-why';

export const WHY_CSS = `
.why-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--mb-space-2);
  min-block-size: 44px;
  min-inline-size: 44px;
  padding: 0 var(--mb-space-4);
  border: 1px solid var(--mb-color-border-strong);
  border-radius: var(--mb-radius-pill);
  background: transparent;
  color: var(--mb-color-text);
  font: var(--mb-weight-strong) var(--mb-text-sm) / var(--mb-leading-snug) var(--mb-font-text);
  cursor: pointer;
  transition: background var(--mb-duration-fast) var(--mb-ease-standard);
}
.why-btn:hover { background: var(--mb-color-surface-raised); }
.why-btn:focus-visible, .why-drawer :focus-visible {
  outline: 3px solid var(--mb-color-focus);
  outline-offset: 3px;
}
.why-backdrop {
  position: fixed;
  inset: 0;
  z-index: var(--mb-z-overlay);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgb(15 13 14 / 0.72);
}
.why-drawer {
  box-sizing: border-box;
  inline-size: 100%;
  max-inline-size: 40rem;
  max-block-size: 88vh;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: var(--mb-space-5) var(--mb-space-4) var(--mb-space-6);
  border: 1px solid var(--mb-glass-border);
  border-block-end: 0;
  border-radius: var(--mb-radius-lg) var(--mb-radius-lg) 0 0;
  background: var(--mb-glass-fill-strong);
  box-shadow: var(--mb-shadow-2);
  color: var(--mb-color-text);
  font-family: var(--mb-font-text);
  font-size: var(--mb-text-md);
  line-height: var(--mb-leading-body);
  animation: why-in var(--mb-duration-base) var(--mb-ease-settle);
}
/* it moves, never fades: a fade puts text below 4.5:1 (15_design_language.md) */
@keyframes why-in { from { transform: translateY(var(--mb-space-5)); } }
@media (prefers-reduced-motion: reduce) {
  .why-drawer { animation: none; }
  .why-btn { transition: none; }
}
.why-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--mb-space-3);
  margin-block-end: var(--mb-space-4);
}
.why-head h2 {
  margin: 0;
  font-family: var(--mb-font-display);
  font-size: var(--mb-text-xl);
  line-height: var(--mb-leading-tight);
}
.why-close {
  flex: none;
  min-block-size: 44px;
  min-inline-size: 44px;
  border: 1px solid var(--mb-color-border);
  border-radius: var(--mb-radius-pill);
  background: var(--mb-color-surface);
  color: var(--mb-color-text);
  font: inherit;
  cursor: pointer;
}
.why-step {
  margin: 0 0 var(--mb-space-4);
  padding: var(--mb-space-4);
  border: 1px solid var(--mb-color-border);
  border-radius: var(--mb-radius-md);
  background: var(--mb-color-surface-sunken);
}
.why-step h3 {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--mb-space-2);
  margin: 0 0 var(--mb-space-3);
  font-family: var(--mb-font-display);
  font-size: var(--mb-text-lg);
  line-height: var(--mb-leading-snug);
}
.why-part {
  margin: 0 0 var(--mb-space-3);
}
.why-part > h4 {
  margin: 0 0 var(--mb-space-1);
  color: var(--mb-color-text-muted);
  font-size: var(--mb-text-xs);
  font-weight: var(--mb-weight-strong);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}
.why-part ul { margin: 0; padding: 0; list-style: none; }
.why-part li {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--mb-space-1) var(--mb-space-3);
  padding-block: var(--mb-space-1);
  border-block-end: 1px solid var(--mb-color-border);
  overflow-wrap: anywhere;
}
.why-part li:last-child { border-block-end: 0; }
.why-value { font-weight: var(--mb-weight-strong); }
.why-result {
  font-size: var(--mb-text-lg);
  font-weight: var(--mb-weight-strong);
  color: var(--mb-color-accent);
}
.why-plain { margin: 0; color: var(--mb-color-text-muted); }
.why-drawer .chip {
  display: inline-block;
  padding: 0.0625rem var(--mb-space-2);
  border-radius: var(--mb-radius-pill);
  background: var(--mb-color-chip-bg);
  color: var(--mb-color-chip-text);
  font-size: var(--mb-text-xs);
  font-weight: var(--mb-weight-strong);
  letter-spacing: 0.05em;
  white-space: nowrap;
}
`;
