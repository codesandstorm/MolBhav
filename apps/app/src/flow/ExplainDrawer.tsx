/**
 * S6 "Why this?": STAND-IN for T3's WhyDrawer (apps/app/src/components/Why*.tsx), replaced
 * when T3 lands on main. Renders an explanation from the shared trace format (@molbhav/explain):
 * result, plain words, formula, inputs, what it builds on (walked with chain()), counterfactuals
 * and what would change it, in English or Hinglish. Every value carries its epistemic label.
 */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { chain, type ExplanationSet, type Lang } from '@molbhav/explain';
import { Labelled } from '../components/Labelled.tsx';
import { Button } from '../components/ui.tsx';
import { Choice } from '../screens/Setup.tsx';
import { flow } from './copy.ts';

const t = flow.why;

type Open = (id: string, trigger: HTMLElement | null) => void;
const WhyContext = createContext<Open>(() => {});

/** the small "Why?" button next to a number or a recommendation */
export function WhyButton({ id, what }: { id: string; what: string }) {
  const open = useContext(WhyContext);
  return (
    <button
      type="button"
      className="btn btn-secondary why-btn"
      aria-haspopup="dialog"
      aria-label={t.openLabel(what)}
      data-why={id}
      onClick={(e) => open(id, e.currentTarget)}
    >
      {t.open}
    </button>
  );
}

export function WhyProvider({
  set,
  onOpenChange,
  children,
}: {
  set: ExplanationSet;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  const [stack, setStack] = useState<string[]>([]);
  const [lang, setLang] = useState<Lang>('en');
  const trigger = useRef<HTMLElement | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const isOpen = stack.length > 0;

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (isOpen && !d.open) {
      if (typeof d.showModal === 'function') d.showModal();
      else d.setAttribute('open', '');
    }
    if (!isOpen && d.open) {
      if (typeof d.close === 'function') d.close();
      else d.removeAttribute('open');
    }
    onOpenChange?.(isOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tell the parent on open/close only
  }, [isOpen]);
  useEffect(() => {
    if (isOpen) heading.current?.focus();
  }, [stack, isOpen]);

  const close = () => {
    setStack([]);
    const el = trigger.current;
    trigger.current = null;
    queueMicrotask(() => el?.focus());
  };

  const id = stack[stack.length - 1];
  const e = id === undefined ? undefined : set[id];
  const built = id === undefined ? [] : chain(set, id).slice(1);

  return (
    <WhyContext.Provider
      value={(next, el) => {
        trigger.current = el;
        setStack([next]);
      }}
    >
      {children}
      <dialog
        ref={dialog}
        className="why-drawer"
        aria-labelledby="why-title"
        onCancel={(ev) => {
          ev.preventDefault();
          close();
        }}
      >
        {isOpen && (
          <div className="why-body">
            <header className="why-head">
              <p className="eyebrow">{t.title}</p>
              <h2 id="why-title" tabIndex={-1} ref={heading}>
                {e ? e.title[lang] : t.title}
              </h2>
            </header>
            <Choice<Lang>
              name="why-lang"
              legend={t.lang}
              value={lang}
              options={t.langs}
              onChange={setLang}
            />
            {!e ? (
              <p className="note">{t.missing}</p>
            ) : (
              <>
                <section className="why-part">
                  <h3>{t.result}</h3>
                  <Labelled label={e.label} as="p" className="why-result">
                    <strong>{e.result}</strong>
                  </Labelled>
                </section>
                <section className="why-part">
                  <h3>{t.plain}</h3>
                  <Labelled label={e.label} as="p">
                    {e.plain[lang]}
                  </Labelled>
                </section>
                <section className="why-part">
                  <h3>{t.formula}</h3>
                  <Labelled label={e.label} as="p">
                    {e.formula[lang]}
                  </Labelled>
                </section>
                {e.inputs.length > 0 && (
                  <section className="why-part">
                    <h3>{t.inputs}</h3>
                    <ul className="why-list">
                      {e.inputs.map((i, n) => (
                        <li key={n}>
                          <Labelled label={i.label}>
                            {i.name[lang]}: <strong>{i.value}</strong>
                          </Labelled>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {built.length > 0 && (
                  <section className="why-part">
                    <h3>{t.because}</h3>
                    <ul className="why-list">
                      {built.map((b) => (
                        <li key={b.id}>
                          <button
                            type="button"
                            className="btn btn-quiet why-link"
                            onClick={() => setStack((s) => [...s, b.id])}
                          >
                            {b.title[lang]}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {e.counterfactuals.length > 0 && (
                  <section className="why-part">
                    <h3>{t.counterfactuals}</h3>
                    <ul className="why-list">
                      {e.counterfactuals.map((c, n) => (
                        <li key={n}>
                          <Labelled label="CALCULATION">
                            {c.change[lang]}: <strong>{c.result}</strong>
                          </Labelled>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {e.changers.length > 0 && (
                  <section className="why-part">
                    <h3>{t.changers}</h3>
                    <ul className="why-list" data-rule="">
                      {e.changers.map((c, n) => (
                        <li key={n}>{c[lang]}</li>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            )}
            <div className="actions">
              {stack.length > 1 && (
                <Button onClick={() => setStack((s) => s.slice(0, -1))}>{flow.back}</Button>
              )}
              <Button variant="primary" onClick={close}>
                {t.close}
              </Button>
            </div>
          </div>
        )}
      </dialog>
    </WhyContext.Provider>
  );
}
