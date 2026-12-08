/**
 * "Why this?" button (sprint T3): opens the WhyDrawer for one explanation id. Focus returns to
 * this button when the drawer closes. Not wired into the screens here (T6 does that).
 */
import { useState } from 'react';
import type { ExplanationSet, Lang } from '@molbhav/explain';
import { WhyDrawer } from './WhyDrawer.tsx';
import { WHY_CSS, WHY_STYLE_HREF } from './whyStyles.ts';

export function WhyButton({
  set,
  id,
  lang = 'en',
  label,
}: {
  set: ExplanationSet;
  id: string;
  lang?: Lang;
  /** what the button explains, for screen readers, e.g. "your floor" */
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const text = lang === 'hi' ? 'Yeh kyun?' : 'Why this?';
  return (
    <>
      <style href={WHY_STYLE_HREF} precedence="default">
        {WHY_CSS}
      </style>
      <button
        type="button"
        className="why-btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={label ? `${text} ${label}` : undefined}
        onClick={() => setOpen(true)}
      >
        {text}
      </button>
      {open && <WhyDrawer set={set} id={id} lang={lang} onClose={() => setOpen(false)} />}
    </>
  );
}
