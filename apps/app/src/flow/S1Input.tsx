/**
 * S1 "Add the conversation": STAND-IN for T1's Input. Paste, or one file (screenshot, email, text
 * file). The text and the file stay in memory (App state) and are dropped by "Clear" and by
 * "Delete everything".
 */
import { useEffect, useId, useRef } from 'react';
import { MAX_TEXT } from '@molbhav/analyser/labels';
import { Button, Glass } from '../components/ui.tsx';
import { Choice } from '../screens/Setup.tsx';
import { flow } from './copy.ts';

const t = flow.input;

export type QuoteSent = 'yes' | 'no' | 'unknown';

export interface InputState {
  text: string;
  file: File | null;
  quoteSent: QuoteSent;
  emptyError: boolean;
}

export const emptyInput: InputState = {
  text: '',
  file: null,
  quoteSent: 'unknown',
  emptyError: false,
};

export function S1Input({
  state,
  set,
  onRead,
  onBack,
}: {
  state: InputState;
  set: (p: Partial<InputState>) => void;
  onRead: () => void;
  onBack: () => void;
}) {
  const h = useRef<HTMLHeadingElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => h.current?.focus(), []);
  const id = useId();
  const read = () => {
    if (state.text.trim() === '' && state.file === null) set({ emptyError: true });
    else onRead();
  };
  return (
    <section className="screen flow-input" aria-labelledby="s1-title">
      <header className="screen-head">
        <h2 id="s1-title" tabIndex={-1} ref={h}>
          {t.title}
        </h2>
        <p className="lede">{t.lede}</p>
      </header>
      <Glass>
        <div className={`field${state.emptyError ? ' field-error' : ''}`}>
          <label htmlFor={id}>{t.paste}</label>
          <p id={`${id}-hint`} className="hint">
            {t.pasteHint}
          </p>
          <div className="textarea-row" data-user-text="">
            <textarea
              id={id}
              name="conversation"
              rows={7}
              maxLength={MAX_TEXT * 4}
              autoComplete="off"
              spellCheck={false}
              value={state.text}
              aria-invalid={state.emptyError ? true : undefined}
              aria-describedby={`${id}-hint${state.emptyError ? ` ${id}-err` : ''}`}
              onChange={(ev) => set({ text: ev.target.value, emptyError: false })}
            />
          </div>
          {state.emptyError && (
            <p id={`${id}-err`} className="error" role="alert">
              <span className="error-icon" aria-hidden="true">
                !
              </span>
              {t.empty}
            </p>
          )}
        </div>
        <div className="field file-field">
          <label htmlFor={`${id}-file`}>{t.file}</label>
          <p id={`${id}-file-hint`} className="hint">
            {t.fileHint}
          </p>
          <input
            ref={fileRef}
            id={`${id}-file`}
            name="conversation-file"
            type="file"
            accept="image/*,.eml,message/rfc822,.txt,text/plain"
            aria-describedby={`${id}-file-hint`}
            onChange={(ev) => set({ file: ev.target.files?.[0] ?? null, emptyError: false })}
          />
          {state.file && (
            <div className="file-chosen">
              <p data-user-text="">{t.fileChosen(state.file.name)}</p>
              <Button
                variant="quiet"
                onClick={() => {
                  if (fileRef.current) fileRef.current.value = '';
                  set({ file: null });
                }}
              >
                {t.removeFile}
              </Button>
            </div>
          )}
        </div>
        <p className="privacy-note">
          <span className="lock" aria-hidden="true" />
          <span>
            <strong>{t.privacyStrong}</strong> {t.privacy}
          </span>
        </p>
        <Choice<QuoteSent>
          name="quote-sent"
          legend={t.quoteSent}
          value={state.quoteSent}
          options={t.quoteSentOptions}
          onChange={(v) => set({ quoteSent: v })}
        />
        <div className="actions">
          <Button variant="primary" onClick={read}>
            {t.read}
          </Button>
          <Button
            variant="quiet"
            onClick={() => {
              if (fileRef.current) fileRef.current.value = '';
              set({ ...emptyInput, quoteSent: state.quoteSent });
            }}
          >
            {t.clear}
          </Button>
          <Button onClick={onBack}>{flow.back}</Button>
        </div>
      </Glass>
    </section>
  );
}
