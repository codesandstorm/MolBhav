import { useId, useRef, useState, type DragEvent } from 'react';
import { Button, Glass } from '../components/ui.tsx';
import { extract, type ExtractResult, type ExtractStep } from './extract.ts';
import { checkFiles, checkPaste, LIMITS, type FileKind, type Rejection } from './limits.ts';
import type { Identity } from './sender.ts';
import { SOURCE_NAME } from './format.ts';
import './extract.css';

const ACCEPT =
  '.png,.jpg,.jpeg,.webp,.eml,.txt,image/png,image/jpeg,image/webp,message/rfc822,text/plain';

/**
 * S1 "Add the conversation": screenshots (drop or pick), .eml and .txt files, or pasted
 * text. Everything is read on this device (S2): OCR runs in a Worker that loads only when a
 * screenshot is read. Files and text stay in memory; nothing is stored or sent.
 */
export function Input({
  identity,
  onIdentity,
  onDone,
  onBack,
  onReading,
}: {
  identity: Identity;
  onIdentity?: (id: Identity) => void;
  onDone: (r: ExtractResult) => void;
  onBack?: () => void;
  /** told when reading (S2) starts and ends, for the flow's progress bar */
  onReading?: (reading: boolean) => void;
}) {
  const [files, setFiles] = useState<{ file: File; kind: FileKind }[]>([]);
  const [paste, setPaste] = useState('');
  const [hindi, setHindi] = useState(false);
  const [rejected, setRejected] = useState<Rejection[]>([]);
  const [step, setStep] = useState<ExtractStep | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const uid = useId();

  const add = (list: FileList | File[]) => {
    const counts: Partial<Record<FileKind, number>> = {};
    for (const f of files) counts[f.kind] = (counts[f.kind] ?? 0) + 1;
    const { accepted, rejected: r } = checkFiles([...list], counts);
    setFiles((fs) => [...fs, ...accepted]);
    setRejected(r);
  };

  const pasteError = checkPaste(paste);
  const hasEmail = files.some((f) => f.kind === 'email');
  const hasShot = files.some((f) => f.kind === 'screenshot');
  const empty = files.length === 0 && paste.trim() === '';

  const read = async () => {
    if (empty || pasteError) return;
    setBusy(true);
    onReading?.(true);
    setFailed(false);
    try {
      const r = await extract({ files, paste, identity, hindi }, setStep);
      onDone(r);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
      onReading?.(false);
      setStep(null);
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (e.dataTransfer.files.length) add(e.dataTransfer.files);
  };

  return (
    <section className="screen extract-input" aria-labelledby={`${uid}-title`}>
      <header className="screen-head">
        <h2 id={`${uid}-title`} tabIndex={-1}>
          Add the conversation
        </h2>
        <p className="lede">
          Add screenshots of the chat, the emails, or paste the messages. They are read on this
          device and never leave it.
        </p>
        <p className="privacy-line" data-rule="">
          <span className="lock" aria-hidden="true" />
          Your chat is read on this device only. It is never uploaded or stored.
        </p>
      </header>

      <Glass>
        <div
          className={`drop${over ? ' drop-over' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
        >
          <p>Drop screenshots, .eml or .txt files here, or</p>
          <Button onClick={() => picker.current?.click()}>Choose files</Button>
          <input
            ref={picker}
            id={`${uid}-files`}
            className="visually-hidden"
            type="file"
            multiple
            accept={ACCEPT}
            tabIndex={-1}
            aria-label="Choose files"
            onChange={(e) => {
              if (e.target.files) add(e.target.files);
              e.target.value = '';
            }}
          />
          <p className="hint" data-rule="">
            Up to {LIMITS.screenshots.count} screenshots (PNG, JPG or WebP), {LIMITS.emails.count}{' '}
            emails and {LIMITS.textFiles.count} text files.
          </p>
        </div>

        {rejected.length > 0 && (
          // the alert wraps the list: role="alert" on the <ul> itself would drop its list role
          <div role="alert">
            <ul className="rejections" data-rule="">
              {rejected.map((r, i) => (
                <li key={i} className="error">
                  {r.message}
                </li>
              ))}
            </ul>
          </div>
        )}

        {files.length > 0 && (
          <ul className="files" aria-label="Added files" data-user-text="">
            {files.map((f, i) => (
              <li key={`${f.file.name}-${i}`} className="file">
                <span className="chip">{SOURCE_NAME[f.kind]}</span>
                <span className="file-name">{f.file.name}</span>
                <Button
                  variant="quiet"
                  aria-label={`Remove ${f.file.name}`}
                  onClick={() => setFiles((fs) => fs.filter((_, j) => j !== i))}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}

        <div className={`field${pasteError ? ' field-error' : ''}`}>
          <label htmlFor={`${uid}-paste`}>Or paste the messages</label>
          <p id={`${uid}-paste-hint`} className="hint" data-rule="">
            Start each message on its own line, like “Client: …” and “Me: …”, or leave a blank line
            between messages.
          </p>
          <div className="textarea-row" data-user-text="">
            <textarea
              id={`${uid}-paste`}
              rows={6}
              autoComplete="off"
              spellCheck={false}
              value={paste}
              aria-invalid={pasteError ? true : undefined}
              aria-describedby={`${uid}-paste-hint${pasteError ? ` ${uid}-paste-err` : ''}`}
              onChange={(e) => setPaste(e.target.value)}
            />
          </div>
          {pasteError && (
            <p id={`${uid}-paste-err`} className="error" role="alert" data-rule="">
              {pasteError.message}
            </p>
          )}
        </div>

        {hasShot && (
          <label className="check">
            <input type="checkbox" checked={hindi} onChange={(e) => setHindi(e.target.checked)} />
            <span>The screenshots have Hindi (Devanagari) text: load Hindi reading too</span>
          </label>
        )}

        {hasEmail && (
          <div className="field">
            <label htmlFor={`${uid}-email`}>Your email address (optional)</label>
            <p className="hint" data-rule="">
              Used only on this device, to tell your emails from your client’s.
            </p>
            <div className="input-row" data-user-text="">
              <input
                id={`${uid}-email`}
                type="email"
                autoComplete="email"
                value={identity.myEmail ?? ''}
                onChange={(e) => onIdentity?.({ ...identity, myEmail: e.target.value })}
              />
            </div>
          </div>
        )}

        <div className="actions">
          <Button
            variant="primary"
            disabled={busy || empty || pasteError !== null}
            onClick={() => void read()}
          >
            Read messages
          </Button>
          {onBack && <Button onClick={onBack}>Back</Button>}
        </div>
        {busy && (
          <p className="note" role="status" data-rule="">
            {step?.kind === 'ocr'
              ? `Reading screenshot ${step.index} of ${step.of}…`
              : step?.kind === 'email'
                ? `Reading email ${step.index} of ${step.of}…`
                : 'Reading…'}
          </p>
        )}
        {failed && (
          <p className="error" role="alert" data-rule="">
            Something went wrong while reading. Try again, or paste the text instead.
          </p>
        )}
      </Glass>
    </section>
  );
}
