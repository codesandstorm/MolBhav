/**
 * S3 "Check what we found": STAND-IN for T1's Review. Each message with who sent it (the user can
 * switch it) and each amount found in it, which the user corrects or clears. "Confirm and
 * continue" marks the amounts confirmed (USER DECISION): the review gate (amountsConfirmed).
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { SENDER_SURE, type Sender, type Thread, type ThreadMessage } from '@molbhav/thread';
import { Button, Field, Glass } from '../components/ui.tsx';
import { Choice } from '../screens/Setup.tsx';
import { flow } from './copy.ts';

const t = flow.review;

/** Indian grouping for an amount the user can edit: 450000 → "4,50,000" */
export const grouped = (s: string) => {
  if (s.length <= 3) return s;
  const head = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${head},${s.slice(-3)}`;
};

/** "4,50,000" or "450000" → "450000"; "" → null (ignored); anything else → undefined (invalid) */
export const rupeesText = (s: string): string | null | undefined => {
  const c = s.replace(/[\s,₹]/g, '');
  if (c === '') return null;
  return /^\d+$/.test(c) && BigInt(c) > 0n ? BigInt(c).toString() : undefined;
};

export type AmountEdits = Record<string, string>;
export const amountKey = (m: ThreadMessage, i: number) => `${m.id}:${i}`;

/** the message text with each amount it found marked */
function Marked({ m }: { m: ThreadMessage }) {
  const parts: ReactNode[] = [];
  let at = 0;
  [...m.amounts]
    .sort((a, b) => a.start - b.start)
    .forEach((a, i) => {
      if (a.start < at) return;
      parts.push(m.text.slice(at, a.start));
      parts.push(<mark key={i}>{m.text.slice(a.start, a.end)}</mark>);
      at = a.end;
    });
  parts.push(m.text.slice(at));
  return (
    <p className="review-text" data-user-text="">
      {parts}
    </p>
  );
}

export function S3Review({
  thread,
  edits,
  setEdit,
  setSender,
  onConfirm,
  onBack,
}: {
  thread: Thread;
  edits: AmountEdits;
  setEdit: (key: string, v: string) => void;
  setSender: (id: string, s: Sender) => void;
  onConfirm: () => void;
  onBack: () => void;
}) {
  const h = useRef<HTMLHeadingElement>(null);
  useEffect(() => h.current?.focus(), []);
  const invalid = thread.messages.some((m) =>
    m.amounts.some(
      (a, i) => rupeesText(edits[amountKey(m, i)] ?? grouped(a.rupees ?? '')) === undefined,
    ),
  );
  const noClient = !thread.messages.some((m) => m.sender === 'client');
  return (
    <section className="screen flow-review" aria-labelledby="s3-title">
      <header className="screen-head">
        <h2 id="s3-title" tabIndex={-1} ref={h}>
          {t.title}
        </h2>
        <p className="lede">{t.lede}</p>
      </header>
      {thread.messages.length === 0 ? (
        <Glass>
          <p className="note">{t.empty}</p>
          <div className="actions">
            <Button variant="primary" onClick={onBack}>
              {flow.back}
            </Button>
          </div>
        </Glass>
      ) : (
        <>
          <ol className="review-list">
            {thread.messages.map((m, n) => (
              <Glass
                as="li"
                key={m.id}
                className={`review-msg review-${m.sender}`}
                aria-labelledby={`${m.id}-h`}
              >
                <h3 id={`${m.id}-h`} className="review-head" data-rule="">
                  {t.message} {n + 1}
                </h3>
                <Marked m={m} />
                <Choice<Sender>
                  name={`sender-${m.id}`}
                  legend={t.from}
                  value={m.sender}
                  options={t.senders}
                  onChange={(v) => setSender(m.id, v)}
                />
                {m.senderGuess.reason !== 'user_toggle' &&
                  m.senderGuess.confidence < SENDER_SURE && (
                    <p className="note review-check">{t.checkSender}</p>
                  )}
                {m.amounts.length === 0 ? (
                  <p className="note">{t.noAmounts}</p>
                ) : (
                  m.amounts.map((a, i) => {
                    const k = amountKey(m, i);
                    const v = edits[k] ?? grouped(a.rupees ?? '');
                    return (
                      <Field
                        key={k}
                        id="amount"
                        label={t.amount}
                        hint={t.amountHint}
                        prefix="₹"
                        inputMode="numeric"
                        value={v}
                        error={rupeesText(v) === undefined ? t.amountError : undefined}
                        claim={a.confirmed || edits[k] !== undefined ? 'USER DECISION' : 'ESTIMATE'}
                        onChange={(x) => setEdit(k, x)}
                      />
                    );
                  })
                )}
              </Glass>
            ))}
          </ol>
          {noClient && (
            <p className="warning" role="status">
              {t.noClient}
            </p>
          )}
          <div className="actions">
            <Button variant="primary" disabled={invalid || noClient} onClick={onConfirm}>
              {t.confirm}
            </Button>
            <Button onClick={onBack}>{flow.back}</Button>
          </div>
        </>
      )}
    </section>
  );
}
