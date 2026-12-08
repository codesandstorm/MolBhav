/**
 * S5 "Your playbook", from the playbook builder (T2's buildPlaybook; a stand-in until it lands):
 * the situation, my position, 2–4 ranked replies, the next-step tree with a prepared reply and a
 * limit for each likely response, what to offer and ask in exchange, the walk-away line and the
 * client's view. Every number and recommendation has a "Why?" (S6). The floor, the limits and
 * the walk-away line are for the user only and never reach a draft.
 */
import { useEffect, useRef, useState } from 'react';
import { formatINR, type LadderOk } from '@molbhav/engine';
import { NOTE_COPY, OPTION_COPY, type PlanOption } from '@molbhav/planner';
import type { ClientView, GiveGet, Playbook, TreeNode, Understanding } from '@molbhav/thread';
import { Labelled, type ClaimLabel } from '../components/Labelled.tsx';
import { Button, Glass, Toast } from '../components/ui.tsx';
import type { ReplyPrefs } from '../reply.ts';
import { flow } from './copy.ts';
import { WhyButton } from './ExplainDrawer.tsx';
import { OptionCard, perUnit } from './ReplyCard.tsx';
import { EXPLAIN_ID } from './seams.ts';

const t = flow.playbook;

function Money({
  name,
  value,
  per,
  why,
  label = 'CALCULATION',
}: {
  name: string;
  value: bigint;
  per: string;
  why: string;
  label?: ClaimLabel;
}) {
  return (
    <div className="option-figure">
      <dt>{name}</dt>
      <dd>
        <Labelled label={label}>
          <strong>
            {formatINR(value)}
            {per}
          </strong>
        </Labelled>
        <WhyButton id={why} what={name} />
      </dd>
    </div>
  );
}

const giveGet = (g: GiveGet): string =>
  g.kind === 'advance_pct' ? t.advance(`${g.pct}%`) : g.detail.en;

function Node({ n, per, depth }: { n: TreeNode; per: string; depth: number }) {
  const r = n.reply;
  return (
    <li className="tree-node">
      <details className="disclosure tree-details" open={depth === 1 ? undefined : true}>
        <summary>
          <span>{t.responses[n.response]}</span>
          <span className="disclosure-icon" aria-hidden="true" />
        </summary>
        <div className="disclosure-body">
          <dl className="option-figures">
            <div className="option-figure">
              <dt>{t.reply}</dt>
              <dd>
                <Labelled label="RECOMMENDATION">{OPTION_COPY[r.kind].name}</Labelled>
                <WhyButton id={r.explanationId} what={`${t.reply}: ${t.responses[n.response]}`} />
              </dd>
            </div>
            <div className="option-figure">
              <dt>{t.replyPrice}</dt>
              <dd>
                {r.price === null ? (
                  t.noPrice
                ) : (
                  <Labelled label="CALCULATION">
                    <strong>
                      {formatINR(r.price)}
                      {per}
                    </strong>
                  </Labelled>
                )}
              </dd>
            </div>
            <div className="option-figure">
              <dt>{t.limit}</dt>
              <dd>
                <Labelled label="CALCULATION">
                  <strong>
                    {formatINR(r.limit)}
                    {per}
                  </strong>
                </Labelled>
              </dd>
            </div>
          </dl>
          {n.next.length > 0 && (
            <>
              <p className="tree-then">{t.thenIf}</p>
              <ul className="tree">
                {n.next.map((c) => (
                  <Node key={c.response} n={c} per={per} depth={depth + 1} />
                ))}
              </ul>
            </>
          )}
        </div>
      </details>
    </li>
  );
}

export function S5Playbook({
  playbook: pb,
  clientView: cv,
  ladder,
  understanding,
  prefs,
  setPrefs,
  onDraft,
  onOwn,
  onBack,
}: {
  playbook: Playbook;
  clientView: ClientView;
  ladder: LadderOk;
  understanding: Understanding;
  prefs: ReplyPrefs;
  setPrefs: (p: Partial<ReplyPrefs>) => void;
  onDraft: (o: PlanOption) => void;
  onOwn: () => void;
  onBack: () => void;
}) {
  const h = useRef<HTMLHeadingElement>(null);
  useEffect(() => h.current?.focus(), []);
  const [copied, setCopied] = useState<'idle' | 'ok' | 'failed'>('idle');
  const per = perUnit(ladder);
  const plan = pb.plan;
  const situationLabel: ClaimLabel = understanding.label;
  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(cv.clientSafeSummary.en);
      setCopied('ok');
    } catch {
      setCopied('failed');
    }
  };
  return (
    <section className="screen flow-playbook" aria-labelledby="s5-title">
      <header className="screen-head">
        <h2 id="s5-title" tabIndex={-1} ref={h}>
          {t.title}
        </h2>
        <p className="lede">{t.lede}</p>
      </header>

      <div className="playbook-grid">
        <Glass as="section" className="playbook-situation" aria-labelledby="pb-situation">
          <h3 id="pb-situation">{t.situation}</h3>
          <Labelled label={situationLabel} as="p" className="situation-line">
            {pb.situation.en}
          </Labelled>
          <h3 id="pb-position">{t.position}</h3>
          <dl className="option-figures">
            <Money
              name={t.yourPrice}
              value={plan.yourPrice}
              per={per}
              why={pb.position.explanationId}
            />
            <Money
              name={t.opening}
              value={pb.position.opening}
              per={per}
              why={EXPLAIN_ID.opening}
            />
            <Money name={t.target} value={pb.position.target} per={per} why={EXPLAIN_ID.target} />
            <Money name={t.floor} value={pb.position.floor} per={per} why={EXPLAIN_ID.floor} />
          </dl>
          {plan.notes.length > 0 && (
            <div role="status">
              <ul className="options-notes">
                {plan.notes.map((n) => (
                  <li key={n}>{NOTE_COPY[n]}</li>
                ))}
              </ul>
            </div>
          )}
        </Glass>

        <section className="playbook-replies" aria-labelledby="pb-replies">
          <h3 id="pb-replies">{t.replies}</h3>
          <ol className="option-list">
            {plan.options.map((o, i) => (
              <OptionCard
                key={o.kind}
                o={o}
                plan={plan}
                ladder={ladder}
                prefs={prefs}
                setPrefs={setPrefs}
                first={i === 0}
                clientLabel="USER DECISION"
                onDraft={() => onDraft(o)}
                why={<WhyButton id={EXPLAIN_ID.option(o.kind)} what={OPTION_COPY[o.kind].name} />}
              />
            ))}
          </ol>
          <div className="actions">
            <Button onClick={onOwn}>{t.own}</Button>
          </div>
        </section>

        <Glass as="section" className="playbook-tree" aria-labelledby="pb-tree">
          <h3 id="pb-tree">{t.tree}</h3>
          <p className="note">{t.treeLede}</p>
          <ul className="tree">
            {pb.tree.map((n) => (
              <Node key={n.response} n={n} per={per} depth={1} />
            ))}
          </ul>
        </Glass>

        <Glass as="section" className="playbook-exchange" aria-labelledby="pb-exchange">
          <div className="section-head">
            <h3 id="pb-exchange">{t.exchange}</h3>
            <WhyButton id={pb.exchange.explanationId} what={t.exchange} />
          </div>
          <div className="exchange-cols">
            <div>
              <h4>{t.offer}</h4>
              <ul className="exchange-list">
                {pb.exchange.offer.map((g) => (
                  <li key={g.kind}>
                    <Labelled label="RECOMMENDATION">{giveGet(g)}</Labelled>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h4>{t.ask}</h4>
              <ul className="exchange-list">
                {pb.exchange.ask.map((g) => (
                  <li key={g.kind}>
                    <Labelled label="RECOMMENDATION">{giveGet(g)}</Labelled>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Glass>

        <Glass as="section" className="playbook-walkaway" aria-labelledby="pb-walk">
          <div className="section-head">
            <h3 id="pb-walk">{t.walkAway}</h3>
            <WhyButton id={pb.walkAway.explanationId} what={t.walkAway} />
          </div>
          <Labelled label="RECOMMENDATION" as="p">
            {pb.walkAway.line.en}
          </Labelled>
        </Glass>

        <Glass as="section" className="playbook-client" aria-labelledby="pb-client">
          <div className="section-head">
            <h3 id="pb-client">{t.clientView}</h3>
            <WhyButton id={cv.explanationId} what={t.clientView} />
          </div>
          <dl className="client-view">
            <dt>{t.concern}</dt>
            <dd>
              <Labelled label="ESTIMATE">{cv.concern.en}</Labelled>
            </dd>
            <dt>{t.acceptable}</dt>
            <dd>
              <Labelled label="ESTIMATE">{cv.acceptable.en}</Labelled>
            </dd>
            <dt>{t.framing}</dt>
            <dd>
              <Labelled label="RECOMMENDATION">{cv.framing.en}</Labelled>
            </dd>
            <dt>{t.clientSummary}</dt>
            <dd>
              <Labelled label="RECOMMENDATION" as="p" className="client-summary">
                {cv.clientSafeSummary.en}
              </Labelled>
            </dd>
          </dl>
          <div className="actions">
            <Button onClick={() => void copySummary()} disabled={cv.clientSafeSummary.en === ''}>
              {t.copySummary}
            </Button>
          </div>
        </Glass>
      </div>

      <div className="actions">
        <Button variant="quiet" onClick={onBack}>
          {t.back}
        </Button>
      </div>
      {copied === 'ok' && <Toast>{t.copied}</Toast>}
      {copied === 'failed' && <Toast>{t.copyFailed}</Toast>}
    </section>
  );
}
