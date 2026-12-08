/**
 * S4 "What they're saying": the latest client message in plain words, from the understanding
 * (T2's, a stand-in until it lands). The move and the reason are ESTIMATEs read by rules on the
 * device, each with a "Why?"; the user can override either (USER DECISION). The amount is the one
 * the user confirmed on the review screen (USER DECISION).
 */
import { useEffect, useId, useRef } from 'react';
import { formatINR } from '@molbhav/engine';
import type { Analysis } from '@molbhav/analyser';
import {
  LOW_CONFIDENCE,
  MOVES,
  OBJECTIONS,
  type Move,
  type Objection,
} from '@molbhav/analyser/labels';
import type { Understanding } from '@molbhav/thread';
import { copy } from '../copy.ts';
import { Labelled } from '../components/Labelled.tsx';
import { Button, Glass } from '../components/ui.tsx';
import { Choice } from '../screens/Setup.tsx';
import { flow } from './copy.ts';
import { WhyButton } from './ExplainDrawer.tsx';
import { EXPLAIN_ID, type ReadOverrides } from './seams.ts';

const t = flow.understand;
const moves = copy.reader.moves;
const objections = copy.reader.objections;
const pct = (x: number) => `${Math.round(x * 100)}%`;

export const sureWords = (u: Understanding) =>
  u.label === 'USER DECISION'
    ? t.sure.picked
    : u.confidence >= 0.6
      ? t.sure.high(pct(u.confidence))
      : u.confidence >= LOW_CONFIDENCE
        ? t.sure.mid(pct(u.confidence))
        : t.sure.low(pct(u.confidence));

/** the moves after "They": plural verbs ("They name a price…"), not the radio labels */
const theyDo: Record<keyof typeof moves, string> = {
  PRICE_POSITION: 'name a price or ask for one',
  PUSHBACK: 'push back on the price',
  CONCESSION: 'move towards you',
  INFO_REQUEST: 'ask for information',
  ACCEPT: 'agree',
  OTHER: 'say something else',
};

export const plainSummary = (u: Understanding): string => {
  const what = u.move === null ? 'We couldn’t tell what they are doing' : `They ${theyDo[u.move]}`;
  const why = u.objection === null ? '' : `, because of ${objections[u.objection].toLowerCase()}`;
  const amount = u.amount === null ? '' : `. Their number: ${formatINR(u.amount)}`;
  return `${what}${why}${amount}.`;
};

export function S4Understand({
  status,
  understanding: u,
  analysis,
  overrides,
  setOverrides,
  hasLadder,
  onNext,
  onSetup,
  onExample,
  onBack,
}: {
  status: 'reading' | 'done' | 'error';
  understanding: Understanding | null;
  analysis: Analysis | null;
  overrides: ReadOverrides;
  setOverrides: (o: Partial<ReadOverrides>) => void;
  hasLadder: boolean;
  onNext: () => void;
  onSetup: () => void;
  onExample: () => void;
  onBack: () => void;
}) {
  const h = useRef<HTMLHeadingElement>(null);
  useEffect(() => h.current?.focus(), []);
  const id = useId();
  const order = analysis
    ? [...MOVES].sort(
        (x, y) => analysis.scores[y] - analysis.scores[x] || MOVES.indexOf(x) - MOVES.indexOf(y),
      )
    : [...MOVES];
  const moveOptions = Object.fromEntries(order.map((m) => [m, moves[m]])) as Record<Move, string>;
  const objLabel = overrides.objection !== null ? 'USER DECISION' : 'ESTIMATE';
  return (
    <section className="screen flow-understand" aria-labelledby="s4-title">
      <header className="screen-head">
        <h2 id="s4-title" tabIndex={-1} ref={h}>
          {t.title}
        </h2>
        <p className="lede">{t.lede}</p>
      </header>
      {status === 'reading' || u === null ? (
        <Glass>
          <p className="note" role="status">
            {t.reading}
          </p>
        </Glass>
      ) : (
        <>
          {status === 'error' && (
            <p className="error" role="alert">
              {t.failed}
            </p>
          )}
          <Glass className="understand-card">
            <h3>{t.summary}</h3>
            <Labelled label={u.label} as="p" className="understand-summary">
              {plainSummary(u)}
            </Labelled>
            <dl className="understand-facts">
              <div className="understand-fact" data-understand="move">
                <dt>{t.move}</dt>
                <dd>
                  <Labelled label={u.label}>{u.move === null ? '—' : moves[u.move]}</Labelled>
                  <WhyButton id={EXPLAIN_ID.move} what={t.move} />
                </dd>
              </div>
              <div className="understand-fact" data-understand="objection">
                <dt>{t.objection}</dt>
                <dd>
                  <Labelled label={objLabel}>{objections[u.objection ?? 'NONE']}</Labelled>
                  <WhyButton id={EXPLAIN_ID.objection} what={t.objection} />
                </dd>
              </div>
              <div className="understand-fact" data-understand="amount">
                <dt>{t.amount}</dt>
                <dd>
                  {u.amount === null ? (
                    <span>{t.noAmount}</span>
                  ) : (
                    <>
                      <Labelled label="USER DECISION">{formatINR(u.amount)}</Labelled>
                      <WhyButton id={EXPLAIN_ID.amount} what={t.amount} />
                    </>
                  )}
                </dd>
              </div>
              <div className="understand-fact" data-understand="confidence">
                <dt>{t.confidence}</dt>
                <dd>
                  <Labelled label={u.label}>{sureWords(u)}</Labelled>
                </dd>
              </div>
            </dl>
            <p className="note">{copy.reader.notScored}</p>
          </Glass>
          <Glass className="understand-pick">
            <Choice<Move>
              name="move-pick"
              legend={t.pickMove}
              value={(overrides.move ?? '') as Move}
              options={moveOptions}
              onChange={(v) => setOverrides({ move: v })}
            />
            <div className="field reader-select">
              <label htmlFor={`${id}-objection`}>{t.pickObjection}</label>
              <div className="input-row">
                <select
                  id={`${id}-objection`}
                  value={overrides.objection ?? u.objection ?? 'NONE'}
                  onChange={(ev) =>
                    setOverrides({ objection: ev.target.value as Objection | 'NONE' })
                  }
                >
                  {[...OBJECTIONS, 'NONE' as const].map((o) => (
                    <option key={o} value={o}>
                      {objections[o]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </Glass>
          {hasLadder ? (
            <div className="actions">
              <Button variant="primary" onClick={onNext}>
                {t.next}
              </Button>
              <Button onClick={onBack}>{flow.back}</Button>
            </div>
          ) : (
            <Glass className="need-ladder">
              <p>{flow.needLadder.text}</p>
              <div className="actions">
                <Button variant="primary" onClick={onExample}>
                  {flow.needLadder.example}
                </Button>
                <Button onClick={onSetup}>{flow.needLadder.start}</Button>
                <Button variant="quiet" onClick={onBack}>
                  {flow.back}
                </Button>
              </div>
            </Glass>
          )}
        </>
      )}
    </section>
  );
}
