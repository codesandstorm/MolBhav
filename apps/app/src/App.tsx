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
import type { Sender, Thread } from '@molbhav/thread';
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
  currentQuote,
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
import { emptyInput, S1Input, type InputState } from './flow/S1Input.tsx';
import { S2Extracting, type ExtractView } from './flow/S2Extracting.tsx';
import { amountKey, grouped, rupeesText, S3Review, type AmountEdits } from './flow/S3Review.tsx';
import { S4Understand } from './flow/S4Understand.tsx';
import { S5Playbook } from './flow/S5Playbook.tsx';
import { Draft, type DraftChoices } from './flow/S7Draft.tsx';
import {
  buildPlaybook,
  extractFile,
  isImage,
  latestClientMessage,
  threadFromText,
  threadState,
  understand,
  understandingExplanations,
  type ExtractResult,
  type ReadOverrides,
} from './flow/seams.ts';

type Screen =
  | 'welcome'
  | 'setup'
  | 'ladder'
  | 'evidence'
  | 'settings'
  | 'input'
  | 'extracting'
  | 'review'
  | 'understand'
  | 'playbook'
  | 'draft';

/** where each flow screen sits in S1–S7 (S6 is the "Why this?" drawer) */
const STEP: Partial<Record<Screen, Step>> = {
  input: 1,
  extracting: 2,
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

const emptyExtract: ExtractView = { stage: 'reading', progress: null, error: null };
const noOverrides: ReadOverrides = { move: null, objection: null };
const tick = () => new Promise((r) => setTimeout(r, 0));

export function App() {
  const [screen, setScreen] = useState<Screen>('welcome');
  const [form, setForm] = useState<DealForm>(emptyForm);
  const [deal, setDeal] = useState<StoredDeal | null>(null);
  const [result, setResult] = useState<LadderOk | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [deals, setDeals] = useState<StoredDeal[]>([]);
  // The conversation and everything read from it live in memory only, never in storage.
  const [input, setInput] = useState<InputState>(emptyInput);
  const [inputFrom, setInputFrom] = useState<Screen>('welcome');
  const [extract, setExtract] = useState<ExtractView>(emptyExtract);
  const abort = useRef<AbortController | null>(null);
  const [thread, setThread] = useState<Thread | null>(null);
  const [edits, setEdits] = useState<AmountEdits>({});
  const [read, setRead] = useState<{
    status: 'reading' | 'done' | 'error';
    analysis: Analysis | null;
  }>({ status: 'reading', analysis: null });
  const [overrides, setOverridesState] = useState<ReadOverrides>(noOverrides);
  const [afterSetup, setAfterSetup] = useState<Screen>('ladder');
  const [whyOpen, setWhyOpen] = useState(false);
  const [prefs, setPrefsState] = useState<ReplyPrefs>(emptyPrefs);
  const [draft, setDraft] = useState<DraftSession | null>(null);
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
    setInputFrom(from);
    setScreen('input');
  };

  const startExtract = async () => {
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    setExtract(emptyExtract);
    setScreen('extracting');
    let r: ExtractResult;
    if (input.file) {
      r = await extractFile(
        input.file,
        (stage, progress) => {
          if (!ac.signal.aborted) setExtract({ stage, progress, error: null });
        },
        ac.signal,
      );
    } else {
      await tick();
      if (ac.signal.aborted) return;
      setExtract({ stage: 'splitting', progress: null, error: null });
      await tick();
      if (ac.signal.aborted) return;
      setExtract({ stage: 'amounts', progress: null, error: null });
      const t = threadFromText(input.text, 'paste');
      r = t.messages.length === 0 ? { ok: false, reason: 'empty' } : { ok: true, thread: t };
    }
    if (ac.signal.aborted) return;
    if (!r.ok) {
      setExtract({ stage: 'reading', progress: null, error: r.reason });
      return;
    }
    setThread(r.thread);
    setEdits({});
    setScreen('review');
  };

  const cancelExtract = () => {
    abort.current?.abort();
    setScreen('input');
  };

  const setSender = (id: string, sender: Sender) =>
    setThread((t) =>
      t === null
        ? t
        : {
            messages: t.messages.map((m) =>
              m.id === id
                ? { ...m, sender, senderGuess: { sender, confidence: 1, reason: 'user_toggle' } }
                : m,
            ),
          },
    );

  const confirmReview = () => {
    if (!thread) return;
    const confirmed: Thread = {
      messages: thread.messages.map((m) => ({
        ...m,
        amounts: m.amounts.map((a, i) => {
          const v = rupeesText(edits[amountKey(m, i)] ?? grouped(a.rupees ?? ''));
          if (v === undefined) return a;
          return {
            ...a,
            rupees: v,
            rupeesHigh: v === a.rupees ? a.rupeesHigh : null,
            confirmed: v !== null,
          };
        }),
      })),
    };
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
    analyseMessage(latest.text, {
      quoteSent: input.quoteSent === 'unknown' ? null : input.quoteSent === 'yes',
    })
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
            input.quoteSent === 'unknown' ? null : input.quoteSent === 'yes',
          )
        : {},
    [understanding, read.analysis, overrides.objection, input.quoteSent],
  );
  const built = useMemo(() => {
    if (!result || !thread || !understanding) return null;
    return buildPlaybook({
      ladder: result,
      ladderChoices: { tSuggested: !form.tEdited, aSuggested: !form.aEdited },
      thread,
      state: threadState(thread),
      understanding,
      quoteSent: input.quoteSent === 'unknown' ? null : input.quoteSent === 'yes',
      currentQuote: currentQuote(result),
      prefs,
      understandingSet,
    });
  }, [result, form, thread, understanding, input.quoteSent, prefs, understandingSet]);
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
    setForm(emptyForm);
    setDeal(null);
    setErrors({});
    setAfterSetup(after);
    setScreen('setup');
  };

  const step = STEP[screen];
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
        {screen === 'welcome' && (
          <Welcome
            deals={deals}
            onStart={() => startSetup()}
            onExample={() => void calculate(exampleForm, null)}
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
          <S1Input
            state={input}
            set={(p) => setInput((x) => ({ ...x, ...p }))}
            onRead={() => void startExtract()}
            onBack={() => setScreen(inputFrom === 'ladder' && result ? 'ladder' : 'welcome')}
          />
        )}
        {screen === 'extracting' && (
          <S2Extracting
            view={extract}
            screenshot={input.file !== null && isImage(input.file)}
            onCancel={cancelExtract}
            onRetry={() => setScreen('input')}
          />
        )}
        {screen === 'review' && thread && (
          <S3Review
            thread={thread}
            edits={edits}
            setEdit={(k, v) => setEdits((e) => ({ ...e, [k]: v }))}
            setSender={setSender}
            onConfirm={confirmReview}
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
              abort.current?.abort();
              await deleteEverything();
              setDeals([]);
              setResult(null);
              setForm(emptyForm);
              setDeal(null);
              setInput(emptyInput);
              setThread(null);
              setEdits({});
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
