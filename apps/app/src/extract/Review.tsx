import { useId, useState } from 'react';
import { SENDER_SURE, type DetectedAmount, type Thread, type ThreadMessage } from '@molbhav/thread';
import { Labelled } from '../components/Labelled.tsx';
import { Button, Glass } from '../components/ui.tsx';
import { amountText, percent, segments, SOURCE_NAME } from './format.ts';
import {
  amountsConfirmed,
  confirmAmount,
  correctAmount,
  dropAmount,
  pendingAmounts,
  removeMessage,
  setSender,
  setText,
} from './review.ts';
import './extract.css';

/**
 * S3 "Check what was read". The extracted conversation as editable chat bubbles: the client
 * on the left, me on the right. Every amount is highlighted with how sure the reading is,
 * low-confidence OCR is underlined, and each bubble has a Client/Me toggle. The user confirms
 * or corrects every amount (USER DECISION); Continue stays off until `amountsConfirmed()`.
 * The thread lives in the parent's memory only.
 */
export function Review({
  thread,
  onChange,
  onContinue,
  onBack,
}: {
  thread: Thread;
  onChange: (t: Thread) => void;
  onContinue: (t: Thread) => void;
  onBack: () => void;
}) {
  const ready = amountsConfirmed(thread) && thread.messages.length > 0;
  const left = pendingAmounts(thread);
  const statusId = useId();
  return (
    <section className="screen extract-review" aria-labelledby="review-title">
      <header className="screen-head">
        <h2 id="review-title" tabIndex={-1}>
          Check what was read
        </h2>
        <p className="lede">
          Fix any words that were misread, set who sent each message, and confirm every amount.
          MolBhav uses only the amounts you confirm.
        </p>
      </header>

      {thread.messages.length === 0 ? (
        <Glass>
          <p>No messages were found. Go back and add a screenshot, an email or some text.</p>
        </Glass>
      ) : (
        <ol className="bubbles" aria-label="Messages">
          {thread.messages.map((m) => (
            <Bubble key={m.id} m={m} thread={thread} onChange={onChange} />
          ))}
        </ol>
      )}

      <div className="review-foot">
        <p id={statusId} className="note" role="status" data-rule="">
          {ready
            ? 'Every amount is confirmed.'
            : left === 1
              ? '1 amount left to confirm.'
              : `${left} amounts left to confirm.`}
        </p>
        <div className="actions">
          <Button
            variant="primary"
            disabled={!ready}
            aria-describedby={statusId}
            onClick={() => onContinue(thread)}
          >
            Continue
          </Button>
          <Button onClick={onBack}>Back</Button>
        </div>
      </div>
    </section>
  );
}

function Bubble({
  m,
  thread,
  onChange,
}: {
  m: ThreadMessage;
  thread: Thread;
  onChange: (t: Thread) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const textId = useId();
  const unsure = m.senderGuess.confidence < SENDER_SURE;
  const who = m.sender === 'me' ? 'Me' : 'Client';
  return (
    <li className={`bubble bubble-${m.sender}`} aria-labelledby={`${textId}-who`}>
      <div className="bubble-head">
        <span id={`${textId}-who`} className="bubble-who">
          {who}
          <span className="visually-hidden">: message from {SOURCE_NAME[m.source]}</span>
        </span>
        <div className="sender-toggle" role="group" aria-label="Who sent this?">
          {(['client', 'me'] as const).map((s) => (
            <button
              key={s}
              type="button"
              className="toggle"
              aria-pressed={m.sender === s}
              onClick={() => onChange(setSender(thread, m.id, s))}
            >
              {s === 'me' ? 'Me' : 'Client'}
            </button>
          ))}
        </div>
      </div>
      {unsure && (
        <p className="bubble-check" data-rule="">
          Not sure who sent this: pick Client or Me.
        </p>
      )}

      {editing === null ? (
        <p id={textId} className="bubble-text" data-user-text="">
          {segments(m.text, m.amounts, m.lowSpans).map((s, i) => {
            const body = s.low ? (
              <span className="ocr-low">
                {s.text}
                <span className="visually-hidden"> (unclear in the screenshot)</span>
              </span>
            ) : (
              s.text
            );
            return s.amount !== null ? (
              <mark
                key={i}
                className={`amt${m.amounts[s.amount]?.confirmed ? ' amt-ok' : ''}`}
              >
                {body}
              </mark>
            ) : (
              <span key={i}>{body}</span>
            );
          })}
        </p>
      ) : (
        <div className="field">
          <label htmlFor={`${textId}-edit`}>Correct the text</label>
          <div className="textarea-row" data-user-text="">
            <textarea
              id={`${textId}-edit`}
              rows={4}
              autoComplete="off"
              spellCheck={false}
              value={editing}
              onChange={(e) => setEditing(e.target.value)}
            />
          </div>
        </div>
      )}
      {m.lowSpans.length > 0 && editing === null && (
        <p className="bubble-warn" data-rule="">
          Underlined words were hard to read. Check them against your screenshot.
        </p>
      )}

      <div className="bubble-actions">
        {editing === null ? (
          <>
            <Button variant="quiet" onClick={() => setEditing(m.text)}>
              Edit text
            </Button>
            <Button variant="quiet" onClick={() => onChange(removeMessage(thread, m.id))}>
              Remove
            </Button>
          </>
        ) : (
          <>
            <Button
              onClick={() => {
                onChange(setText(thread, m.id, editing));
                setEditing(null);
              }}
            >
              Save text
            </Button>
            <Button variant="quiet" onClick={() => setEditing(null)}>
              Cancel
            </Button>
          </>
        )}
      </div>

      {m.amounts.length > 0 && (
        <ul className="amounts" aria-label="Amounts in this message">
          {m.amounts.map((a, i) => (
            <Amount
              key={`${a.start}-${i}`}
              a={a}
              onConfirm={() => onChange(confirmAmount(thread, m.id, i))}
              onCorrect={(typed) => {
                const t = correctAmount(thread, m.id, i, typed);
                if (t) onChange(t);
                return t !== null;
              }}
              onDrop={() => onChange(dropAmount(thread, m.id, i))}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function Amount({
  a,
  onConfirm,
  onCorrect,
  onDrop,
}: {
  a: DetectedAmount;
  onConfirm: () => void;
  onCorrect: (typed: string) => boolean;
  onDrop: () => void;
}) {
  const [changing, setChanging] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const id = useId();
  const shown = amountText(a);
  return (
    <li className={`amount${a.confirmed ? ' amount-ok' : ''}`}>
      {a.confirmed && shown ? (
        <Labelled label="USER DECISION" as="p" className="amount-value">
          <span>{shown}</span>
          <span className="amount-meta">Confirmed by you</span>
        </Labelled>
      ) : shown ? (
        <Labelled label="ESTIMATE" as="p" className="amount-value">
          <span>{shown}</span>
          <span className="amount-meta">Read with {percent(a.confidence)} confidence</span>
        </Labelled>
      ) : (
        <p className="amount-value" data-rule="">
          An amount here could not be read exactly. Type it, or mark it as not an amount.
        </p>
      )}
      {a.ocrLow && !a.confirmed && (
        <p className="bubble-warn" data-rule="">
          Some digits were unclear in the screenshot: check this amount.
        </p>
      )}
      {changing === null ? (
        <div className="bubble-actions">
          {!a.confirmed && shown && (
            <Button onClick={onConfirm} aria-label={`Confirm ${shown}`}>
              Confirm
            </Button>
          )}
          <Button
            variant="quiet"
            onClick={() => {
              setChanging('');
              setBad(false);
            }}
          >
            {a.confirmed ? 'Change' : 'Correct it'}
          </Button>
          {!a.confirmed && (
            <Button variant="quiet" onClick={onDrop}>
              Not an amount
            </Button>
          )}
        </div>
      ) : (
        <div className={`field${bad ? ' field-error' : ''}`}>
          <label htmlFor={id}>The right amount, in rupees</label>
          <div className="input-row" data-user-text="">
            <span className="field-prefix" aria-hidden="true">
              ₹
            </span>
            <input
              id={id}
              type="text"
              inputMode="text"
              autoComplete="off"
              value={changing}
              aria-invalid={bad ? true : undefined}
              aria-describedby={bad ? `${id}-err` : undefined}
              onChange={(e) => {
                setChanging(e.target.value);
                setBad(false);
              }}
            />
          </div>
          {bad && (
            <p id={`${id}-err`} className="error" role="alert" data-rule="">
              Type whole rupees, like 45000, 45k or 1.2L.
            </p>
          )}
          <div className="bubble-actions">
            <Button
              onClick={() => {
                if (onCorrect(changing)) setChanging(null);
                else setBad(true);
              }}
            >
              Save amount
            </Button>
            <Button variant="quiet" onClick={() => setChanging(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
