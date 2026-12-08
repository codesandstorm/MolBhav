import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { computeLadder, type LadderOk } from '@molbhav/engine';
import type { Analysis } from '@molbhav/analyser';
import {
  allowedFor,
  draftRequest,
  type AllowedNumbers,
  type DraftRequest,
  type OptionKind,
  type PlanOption,
} from '@molbhav/planner';
import type { Thread } from '@molbhav/thread';
import { copy } from './copy.ts';
import { emptyForm, errorField, exampleForm, toLadderInput, type DealForm } from './form.ts';
import { Setup } from './screens/Setup.tsx';
import { Ladder } from './screens/Ladder.tsx';
import { Evidence, Settings, Welcome } from './screens/Other.tsx';
import { TopBar } from './components/ui.tsx';
import { claimsFor } from './claims.ts';
import { analyseMessage } from './analyser.ts';
import {
  deleteEverything,
  getDeal,
  listDeals,
  newId,
  saveDeal,
  type StoredDeal,
} from './storage.ts';
import {
  allowedForPlan,
  emptyPrefs,
  ladderKey,
  templateText,
  withChoices,
  type ReplyPrefs,
  type StoredReply,
} from './reply.ts';
import { flow } from './flow/copy.ts';
import { Stepper, type Step } from './flow/Stepper.tsx';
import { WhyProvider } from './flow/ExplainDrawer.tsx';
import { Input } from './extract/Input.tsx';
import type { ExtractResult } from './extract/extract.ts';
import { readSample, wantsSample } from './extract/sample.ts';
import { Review } from './extract/Review.tsx';
import type { Identity } from './extract/sender.ts';
import { S4Understand } from './flow/S4Understand.tsx';
import { S5Playbook } from './flow/S5Playbook.tsx';
import { Draft, type DraftChoices } from './flow/S7Draft.tsx';
import {
  buildPlaybook,
  latestClientMessage,
  quoteSentBefore,
  threadState,
  understand,
  understandingExplanations,
  type ReadOverrides,
} from './flow/seams.ts';

type Screen =
  | 'welcome'
  | 'setup'
  | 'ladder'
  | 'evidence'
  | 'settings'
  | 'input'
  | 'review'
  | 'understand'
  | 'playbook'
  | 'draft';

/** where each flow screen sits in S1–S7 (S6 is the "Why this?" drawer) */
const STEP: Partial<Record<Screen, Step>> = {
  input: 1,
  review: 3,
  understand: 4,
  playbook: 5,
  draft: 7,
};

/** S7 in memory: the option's numbers (base), the user's choices and their draft */
interface DraftSession {
  kind: OptionKind | null;
  /** the request the option produced; null when the user writes their own reply */
  base: DraftRequest | null;
  /** the numbers a reply the user writes may use */
  ownAllowed: AllowedNumbers;
  choices: DraftChoices;
  text: string;
  edited: boolean;
  stale: boolean;
  from: 'playbook' | 'ladder';
}

const requestOf = (s: DraftSession): DraftRequest | null =>
  s.base === null ? null : withChoices(s.base, s.choices);

const noOverrides: ReadOverrides = { move: null, objection: null };

export function App() {
  const [screen, setScreen] = useState<Screen>('welcome');
  const [form, setForm] = useState<DealForm>(emptyForm);
  const [deal, setDeal] = useState<StoredDeal | null>(null);
  const [result, setResult] = useState<LadderOk | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [deals, setDeals] = useState<StoredDeal[]>([]);
  // The conversation and everything read from it live in memory only, never in storage.
  const [identity, setIdentity] = useState<Identity>({});
  const [inputFrom, setInputFrom] = useState<Screen>('welcome');
  /** S2: T1's Input is reading the conversation on this device */
  const [reading, setReading] = useState(false);
  const [thread, setThread] = useState<Thread | null>(null);
  const [read, setRead] = useState<{
    status: 'reading' | 'done' | 'error';
    analysis: Analysis | null;
  }>({ status: 'reading', analysis: null });
  const [overrides, setOverridesState] = useState<ReadOverrides>(noOverrides);
  const [afterSetup, setAfterSetup] = useState<Screen>('ladder');
  const [whyOpen, setWhyOpen] = useState(false);
  const [prefs, setPrefsState] = useState<ReplyPrefs>(emptyPrefs);
  const [draft, setDraft] = useState<DraftSession | null>(null);
  /** the built-in sample conversation is on screen (labelled as sample data throughout) */
  const [sample, setSample] = useState(false);
  const setPrefs = (p: Partial<ReplyPrefs>) => setPrefsState((x) => ({ ...x, ...p }));
  const setOverrides = (o: Partial<ReadOverrides>) => setOverridesState((x) => ({ ...x, ...o }));

  const refresh = useCallback(() => {
    listDeals()
      .then(setDeals)
      .catch(() => setDeals([]));
  }, []);
  useEffect(refresh, [refresh]);

  const calculate = async (f: DealForm, id: string | null, next: Screen = 'ladder') => {
    setForm(f);
    const r = computeLadder(toLadderInput(f));
    const errs: Record<string, string> = {};
    if (!r.ok) {
      const { field, text } = errorField(r.error, f);
      errs[field] = text;
      setErrors(errs);
      setResult(null);
      setScreen('setup');
      return;
    }
    if (r.quote && 'error' in r.quote) errs.Q = 'Check your quote';
    // a draft in progress, and the smaller effort typed for it, belong to this ladder only
    if (!(result !== null && ladderKey(result) === ladderKey(r))) {
      setDraft(null);
      setPrefs({ reducedEffort: null });
    }
    setErrors(errs);
    setResult(r);
    // move on now: storage below is slow at times, and must not pull the user back later
    setAfterSetup('ladder');
    setScreen(next);
    const now = Date.now();
    const old = id === null ? undefined : await getDeal(id).catch(() => undefined);
    // a saved reply belongs to the ladder it was drafted from: dropped when that changes
    const reply = old?.reply?.ladderKey === ladderKey(r) ? old.reply : undefined;
    const d: StoredDeal = {
      id: id ?? newId(),
      createdAt: old?.createdAt ?? now,
      updatedAt: now,
      form: f,
      ...(reply ? { reply } : {}),
    };
    setDeal(d);
    try {
      await saveDeal(d);
    } catch {
      /* storage unavailable: the ladder still works, nothing is lost but persistence */
    }
    refresh();
  };

  // ---------------------------------------------------------------- S1–S3

  const openInput = (from: Screen) => {
    setSample(false);
    setInputFrom(from);
    setScreen('input');
  };

  // T1's Input stays mounted while it reads; leaving it (Back) cancels: a late result is dropped
  const onInputScreen = useRef(false);
  useEffect(() => {
    onInputScreen.current = screen === 'input';
  }, [screen]);
  // T1's S1 and S3 do not move focus themselves: take it to the new screen's heading, as S4–S7 do
  useEffect(() => {
    if (screen === 'input' || screen === 'review')
      document.querySelector<HTMLElement>('main .screen h2')?.focus();
  }, [screen]);
  // the sample: an invented chat read by the paste path (no upload, OCR or network) and the
  // example deal's ladder, straight to S3 so the whole flow S1–S7 can be shown offline
  const showSample = (r: ExtractResult) => {
    setThread(r.thread);
    setSample(true);
    setInputFrom('welcome');
    void calculate(exampleForm, null, 'review');
  };
  const startSample = () => void readSample().then(showSample);
  useEffect(() => {
    if (!wantsSample()) return;
    history.replaceState(null, '', location.pathname);
    void readSample().then(showSample);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on the deep link
  }, []);

  const onRead = (r: ExtractResult) => {
    if (!onInputScreen.current) return;
    setThread(r.thread);
    setScreen('review');
  };

  const confirmReview = (confirmed: Thread) => {
    setThread(confirmed);
    setOverridesState(noOverrides);
    setDraft(null);
    setRead({ status: 'reading', analysis: null });
    setScreen('understand');
    const latest = latestClientMessage(confirmed);
    if (!latest) {
      setRead({ status: 'error', analysis: null });
      return;
    }
    // the message goes to the analyser Worker on this device, never over the network
    analyseMessage(latest.text, { quoteSent: quoteSentBefore(confirmed, latest.id) })
      .then((analysis) => setRead({ status: 'done', analysis }))
      .catch(() => setRead({ status: 'error', analysis: null }));
  };

  // ---------------------------------------------------------------- S4–S5

  const understanding = useMemo(
    () =>
      thread && read.status !== 'reading' ? understand(thread, read.analysis, overrides) : null,
    [thread, read, overrides],
  );
  const understandingSet = useMemo(
    () =>
      understanding
        ? understandingExplanations(
            understanding,
            read.analysis,
            overrides.objection !== null,
            thread ? quoteSentBefore(thread, understanding.messageId) : null,
          )
        : {},
    [understanding, read.analysis, overrides.objection, thread],
  );
  const built = useMemo(() => {
    if (!result || !thread || !understanding) return null;
    return buildPlaybook({
      ladder: result,
      ladderChoices: { tSuggested: !form.tEdited, aSuggested: !form.aEdited },
      thread,
      state: threadState(thread),
      understanding,
      understandingSet,
    });
  }, [result, form, thread, understanding, understandingSet]);
  const whySet = built?.playbook.explanations ?? understandingSet;

  // S7: save the reply with the deal on every change (IndexedDB, this device only). The reply
  // is the user's own text and enumerated choices: the client's message is never in it.
  useEffect(() => {
    if (!draft || !deal || !result) return;
    const request = requestOf(draft);
    const reply: StoredReply = {
      ladderKey: ladderKey(result),
      request,
      allowed: request ? allowedFor(request) : draft.ownAllowed,
      prefs,
      text: draft.text,
      edited: draft.edited,
      savedAt: Date.now(),
    };
    const d = { ...deal, reply, updatedAt: reply.savedAt };
    saveDeal(d)
      .then(() => setDeal(d))
      .catch(() => {
        /* storage unavailable: the draft stays on screen */
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- save when the draft changes
  }, [draft]);

  const choicesFor = (kind: OptionKind | null, condition: DraftChoices['condition']) => ({
    lang: draft?.choices.lang ?? 'en',
    tone: draft?.choices.tone ?? 'polite',
    condition: kind === 'TRADE' ? condition : null,
    advancePct: prefs.advancePct,
  });

  const startDraft = (o: PlanOption) => {
    if (!understanding || !result) return;
    const choices = choicesFor(o.kind, o.condition);
    const base = draftRequest(
      o,
      {
        move: understanding.move,
        objection: understanding.objection,
        lang: choices.lang,
        tone: choices.tone,
        unit: result.unit,
      },
      prefs.advancePct,
    );
    setDraft({
      kind: o.kind,
      base,
      ownAllowed: { prices: [], percents: [] },
      choices,
      text: templateText(withChoices(base, choices)),
      edited: false,
      stale: false,
      from: 'playbook',
    });
    setScreen('draft');
  };

  const startOwn = () => {
    if (!built) return;
    setDraft({
      kind: null,
      base: null,
      ownAllowed: allowedForPlan(built.playbook.plan, prefs),
      choices: choicesFor(null, null),
      text: '',
      edited: true,
      stale: false,
      from: 'playbook',
    });
    setScreen('draft');
  };

  const openSaved = () => {
    const r = deal?.reply;
    if (!r) return;
    setPrefsState(r.prefs);
    setDraft({
      kind: r.request?.kind ?? null,
      base: r.request,
      ownAllowed: r.allowed,
      choices: {
        lang: r.request?.lang ?? 'en',
        tone: r.request?.tone ?? 'polite',
        condition: r.request?.condition ?? null,
        advancePct: r.request?.numbers.advance_pct === 25n ? 25n : r.prefs.advancePct,
      },
      text: r.text,
      edited: r.edited,
      stale: false,
      from: 'ladder',
    });
    setScreen('draft');
  };

  const setChoices = (c: Partial<DraftChoices>) => {
    if (!draft) return;
    const choices = { ...draft.choices, ...c };
    if (draft.kind === 'TRADE')
      setPrefs({ condition: choices.condition, advancePct: choices.advancePct });
    const next = { ...draft, choices };
    const request = requestOf(next);
    if (draft.edited || request === null) setDraft({ ...next, stale: request !== null });
    else setDraft({ ...next, text: templateText(request) });
  };

  const rebuild = () => {
    if (!draft) return;
    const request = requestOf(draft);
    if (request) setDraft({ ...draft, text: templateText(request), edited: false, stale: false });
  };

  const draftAllowed = useMemo(() => {
    if (!draft) return null;
    const r = requestOf(draft);
    return r ? allowedFor(r) : draft.ownAllowed;
  }, [draft]);

  const savedReply =
    deal?.reply && result && deal.reply.ladderKey === ladderKey(result) ? deal.reply : null;

  const startSetup = (after: Screen = 'ladder') => {
    setSample(false);
    setForm(emptyForm);
    setDeal(null);
    setErrors({});
    setAfterSetup(after);
    setScreen('setup');
  };

  const step = screen === 'input' && reading ? 2 : STEP[screen];
  const backFromDraft =
    draft?.from === 'playbook' && built ? 'playbook' : result ? 'ladder' : 'welcome';

  return (
    <WhyProvider set={whySet} onOpenChange={setWhyOpen}>
      <TopBar
        onHome={() => setScreen('welcome')}
        onSettings={() => setScreen('settings')}
        settingsLabel={copy.nav.settings}
        current={screen === 'settings' ? 'settings' : 'other'}
      />
      <main className="main" data-screen={screen}>
        {step !== undefined && <Stepper current={whyOpen ? 6 : step} />}
        {sample && step !== undefined && step > 1 && (
          <p className="note sample-note" data-sample="" data-rule="">
            {copy.sample.banner}
          </p>
        )}
        {screen === 'welcome' && (
          <Welcome
            deals={deals}
            onStart={() => startSetup()}
            onExample={() => void calculate(exampleForm, null)}
            onSample={startSample}
            onOpen={(d) => void calculate(d.form, d.id)}
            onReader={() => openInput('welcome')}
          />
        )}
        {screen === 'setup' && (
          <Setup
            key={JSON.stringify(errors) + (deal?.id ?? '')}
            initial={form}
            errors={errors}
            onSubmit={(f) => void calculate(f, deal?.id ?? null, afterSetup)}
          />
        )}
        {screen === 'ladder' && result && (
          <Ladder
            result={result}
            isExample={form.name === exampleForm.name}
            onEdit={() => setScreen('setup')}
            onEvidence={() => setScreen('evidence')}
            onReader={() => openInput('ladder')}
            saved={savedReply ? (savedReply.request?.kind ?? null) : undefined}
            onSaved={openSaved}
          />
        )}
        {screen === 'evidence' && result && (
          <Evidence claims={claimsFor(form, result)} onClose={() => setScreen('ladder')} />
        )}
        {screen === 'input' && (
          <Input
            identity={identity}
            onIdentity={setIdentity}
            onReading={setReading}
            onDone={onRead}
            onBack={() => setScreen(inputFrom === 'ladder' && result ? 'ladder' : 'welcome')}
          />
        )}
        {screen === 'review' && thread && (
          <Review
            thread={thread}
            onChange={setThread}
            onContinue={confirmReview}
            onBack={() => setScreen('input')}
          />
        )}
        {screen === 'understand' && (
          <S4Understand
            status={read.status}
            understanding={understanding}
            analysis={read.analysis}
            overrides={overrides}
            setOverrides={setOverrides}
            hasLadder={result !== null}
            onNext={() => setScreen('playbook')}
            onSetup={() => startSetup('understand')}
            onExample={() => void calculate(exampleForm, null, 'understand')}
            onBack={() => setScreen('review')}
          />
        )}
        {screen === 'playbook' && built && result && understanding && (
          <S5Playbook
            playbook={built.playbook}
            clientView={built.clientView}
            ladder={result}
            understanding={understanding}
            prefs={prefs}
            setPrefs={setPrefs}
            onDraft={startDraft}
            onOwn={startOwn}
            onBack={() => setScreen('understand')}
          />
        )}
        {screen === 'draft' && draft && draftAllowed && (
          <Draft
            kind={draft.kind}
            choices={draft.choices}
            setChoices={setChoices}
            text={draft.text}
            setText={(text) => setDraft({ ...draft, text, edited: true })}
            stale={draft.stale}
            onRebuild={rebuild}
            allowed={draftAllowed}
            request={requestOf(draft)}
            onBack={() => setScreen(backFromDraft)}
            backLabel={backFromDraft === 'playbook' ? flow.backToPlaybook : copy.draft.backLadder}
          />
        )}
        {screen === 'settings' && (
          <Settings
            onDeleted={async () => {
              await deleteEverything();
              setDeals([]);
              setResult(null);
              setForm(emptyForm);
              setDeal(null);
              setIdentity({});
              setThread(null);
              setRead({ status: 'reading', analysis: null });
              setOverridesState(noOverrides);
              setPrefsState(emptyPrefs);
              setDraft(null);
            }}
          />
        )}
      </main>
    </WhyProvider>
  );
}
