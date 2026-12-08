/** S2 "Reading the conversation": stage, OCR progress, cancel, and the error state. */
import { useEffect, useRef } from 'react';
import { Button, Glass } from '../components/ui.tsx';
import { flow } from './copy.ts';
import type { ExtractStage } from './seams.ts';

const t = flow.extract;
const ORDER: ExtractStage[] = ['reading', 'splitting', 'amounts'];

export type ExtractError = keyof typeof t.errors;

export interface ExtractView {
  stage: ExtractStage;
  /** OCR progress 0–1 for a screenshot; null when there is none to show */
  progress: number | null;
  error: ExtractError | null;
}

export function S2Extracting({
  view,
  screenshot,
  onCancel,
  onRetry,
}: {
  view: ExtractView;
  screenshot: boolean;
  onCancel: () => void;
  onRetry: () => void;
}) {
  const h = useRef<HTMLHeadingElement>(null);
  const err = useRef<HTMLParagraphElement>(null);
  useEffect(() => h.current?.focus(), []);
  useEffect(() => {
    if (view.error) err.current?.focus();
  }, [view.error]);
  const at = ORDER.indexOf(view.stage);
  return (
    <section
      className="screen flow-extract"
      aria-labelledby="s2-title"
      aria-busy={view.error === null}
    >
      <header className="screen-head">
        <h2 id="s2-title" tabIndex={-1} ref={h}>
          {t.title}
        </h2>
        <p className="lede">{t.lede}</p>
      </header>
      <Glass>
        {view.error === null ? (
          <>
            <ol className="extract-stages">
              {ORDER.map((s, i) => (
                <li
                  key={s}
                  className={`extract-stage extract-${i < at ? 'done' : i === at ? 'now' : 'todo'}`}
                  aria-current={i === at ? 'step' : undefined}
                >
                  <span className="extract-dot" aria-hidden="true" />
                  {t.stages[s]}
                </li>
              ))}
            </ol>
            <div
              className="extract-bar"
              role="progressbar"
              aria-label={screenshot ? t.ocr : t.stages[view.stage]}
              aria-valuemin={0}
              aria-valuemax={100}
              {...(view.progress === null
                ? {}
                : { 'aria-valuenow': Math.round(view.progress * 100) })}
            >
              <span
                className={`extract-fill${view.progress === null ? ' extract-indeterminate' : ''}`}
                style={
                  view.progress === null ? undefined : { transform: `scaleX(${view.progress})` }
                }
              />
            </div>
            <p className="note" role="status">
              {screenshot && view.stage === 'reading' ? t.ocr : t.stages[view.stage]}…
            </p>
            <div className="actions">
              <Button onClick={onCancel}>{t.cancel}</Button>
            </div>
          </>
        ) : (
          <>
            <p className="error extract-error" role="alert" tabIndex={-1} ref={err}>
              <span className="error-icon" aria-hidden="true">
                !
              </span>
              {t.errors[view.error]}
            </p>
            <div className="actions">
              <Button variant="primary" onClick={onRetry}>
                {t.retry}
              </Button>
            </div>
          </>
        )}
      </Glass>
    </section>
  );
}
