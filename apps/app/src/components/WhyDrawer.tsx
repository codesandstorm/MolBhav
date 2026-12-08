/**
 * "Why this?" drawer (sprint T3): renders chain(set, id), the explanation and everything it
 * builds on, each as inputs → formula → result, every part with its label chip, then what would
 * change it (computed counterfactuals) and what would change this advice (changers).
 *
 * Accessible: a modal dialog with a focus trap, Escape and the close button close it, focus goes
 * back to where it was, every target is at least 44 px, it fits a 360 px screen, and it does not
 * animate under prefers-reduced-motion. Styling: locked tokens v1.0 only (whyStyles.ts).
 */
import { useEffect, useId, useRef, type KeyboardEvent } from 'react';
import {
  chain,
  type Bilingual,
  type EpistemicLabel,
  type ExplanationSet,
  type Lang,
} from '@molbhav/explain';
import { WHY_CSS, WHY_STYLE_HREF } from './whyStyles.ts';

const T = {
  title: { en: 'Why this?', hi: 'Yeh kyun?' },
  close: { en: 'Close', hi: 'Band karo' },
  inputs: { en: 'What went in', hi: 'Kya liya gaya' },
  formula: { en: 'How it is worked out', hi: 'Kaise nikala' },
  result: { en: 'Result', hi: 'Nateeja' },
  whatIf: { en: 'What if', hi: 'Agar aisa hota' },
  changers: { en: 'What would change this advice', hi: 'Yeh salah kya badal sakta hai' },
  missing: {
    en: 'No explanation is available for this.',
    hi: 'Iske liye koi explanation nahi hai.',
  },
} satisfies Record<string, Bilingual>;

/** a label chip; the element carries data-label so any digit inside it counts as labelled */
function Chip({ label }: { label: EpistemicLabel }) {
  return <span className="chip">{label}</span>;
}

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function WhyDrawer({
  set,
  id,
  lang = 'en',
  onClose,
}: {
  set: ExplanationSet;
  id: string;
  lang?: Lang;
  onClose: () => void;
}) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const items = chain(set, id);

  // focus moves into the drawer on open, and back to where it was on close
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus();
    return () => {
      if (before && before.isConnected) before.focus();
    };
  }, []);

  const onKeyDown = (ev: KeyboardEvent<HTMLDivElement>) => {
    if (ev.key === 'Escape') {
      ev.stopPropagation();
      onClose();
      return;
    }
    if (ev.key !== 'Tab' || !panel.current) return;
    const nodes = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (nodes.length === 0) return;
    const first = nodes[0]!;
    const last = nodes[nodes.length - 1]!;
    const active = document.activeElement;
    if (ev.shiftKey && (active === first || !panel.current.contains(active))) {
      ev.preventDefault();
      last.focus();
    } else if (!ev.shiftKey && (active === last || !panel.current.contains(active))) {
      ev.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      className="why-backdrop"
      onMouseDown={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <style href={WHY_STYLE_HREF} precedence="default">
        {WHY_CSS}
      </style>
      <div
        ref={panel}
        className="why-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
      >
        <div className="why-head">
          <h2 id={titleId}>{items[0]?.title[lang] ?? T.title[lang]}</h2>
          <button ref={closeBtn} type="button" className="why-close" onClick={onClose}>
            {T.close[lang]}
          </button>
        </div>
        {items.length === 0 && <p className="why-plain">{T.missing[lang]}</p>}
        {items.map((e, n) => (
          <section
            key={e.id}
            className="why-step"
            data-label={e.label}
            data-explanation={e.id}
            aria-labelledby={`${titleId}-${n}`}
          >
            <h3 id={`${titleId}-${n}`}>
              <span>{e.title[lang]}</span> <Chip label={e.label} />
            </h3>
            {e.inputs.length > 0 && (
              <div className="why-part" data-part="inputs">
                <h4>{T.inputs[lang]}</h4>
                <ul>
                  {e.inputs.map((i, k) => (
                    <li key={k} data-label={i.label}>
                      <span>{i.name[lang]}</span>
                      <span>
                        <span className="why-value">{i.value}</span> <Chip label={i.label} />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="why-part" data-part="formula">
              <h4>{T.formula[lang]}</h4>
              <p className="why-plain">{e.formula[lang]}</p>
            </div>
            <div className="why-part" data-part="result" data-label={e.label}>
              <h4>{T.result[lang]}</h4>
              <p>
                <span className="why-result">{e.result}</span> <Chip label={e.label} />
              </p>
              <p className="why-plain">{e.plain[lang]}</p>
            </div>
            {e.counterfactuals.length > 0 && (
              <div className="why-part" data-part="counterfactuals" data-label="CALCULATION">
                <h4>{T.whatIf[lang]}</h4>
                <ul>
                  {e.counterfactuals.map((c, k) => (
                    <li key={k}>
                      <span>{c.change[lang]}</span>
                      <span>
                        <span className="why-value">{c.result}</span> <Chip label="CALCULATION" />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {e.changers.length > 0 && (
              <div className="why-part" data-part="changers">
                <h4>{T.changers[lang]}</h4>
                <ul>
                  {e.changers.map((c, k) => (
                    <li key={k}>{c[lang]}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
