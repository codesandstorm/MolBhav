/**
 * The flow's link to T2's thread and playbook (@molbhav/thread). The analyser runs in its Worker
 * (src/analyser.worker.ts), so S4 builds the Understanding from that result and the user's own
 * picks; S5 hands it to T2's buildPlaybook and clientView unchanged.
 */
import { explainLadder, type LadderChoices, type LadderOk } from '@molbhav/engine';
import type { ExplanationSet } from '@molbhav/explain';
import type { Analysis, Move, Objection } from '@molbhav/analyser';
import {
  UNDERSTANDING_ID,
  buildPlaybook as buildT2Playbook,
  clientView as clientViewOf,
  offerOf,
  quoteSentBefore,
  threadState,
  type ClientView,
  type Playbook,
  type Thread,
  type ThreadMessage,
  type ThreadState,
  type Understanding,
} from '@molbhav/thread';

export { quoteSentBefore, threadState };

export const latestClientMessage = (t: Thread): ThreadMessage | null =>
  [...t.messages].reverse().find((m) => m.sender === 'client') ?? null;

/** what the user picked on S4 when the rules' read was wrong or unclear */
export interface ReadOverrides {
  move: Move | null;
  objection: Objection | 'NONE' | null;
}

/** S4: the analyser's read of the latest client message, with the user's picks on top */
export const understand = (t: Thread, a: Analysis | null, o: ReadOverrides): Understanding => {
  const m = latestClientMessage(t);
  const picked = o.move !== null;
  return {
    messageId: m?.id ?? '',
    move: o.move ?? a?.move ?? null,
    objection: o.objection === 'NONE' ? null : (o.objection ?? a?.objection ?? null),
    amount: m === null ? null : (offerOf(m)?.rupees ?? null),
    confidence: picked ? 1 : (a?.confidence ?? 0),
    label: picked ? 'USER DECISION' : 'ESTIMATE',
    explanationId: UNDERSTANDING_ID,
  };
};

export interface PlaybookContext {
  ladder: LadderOk;
  /** which margins the user left at the suggested default (labels in the ladder explanations) */
  ladderChoices: LadderChoices;
  thread: Thread;
  state: ThreadState;
  understanding: Understanding;
  /** the S4 explanations (the user's picks and confirmed amount) */
  understandingSet: ExplanationSet;
}

export interface BuiltPlaybook {
  playbook: Playbook;
  clientView: ClientView;
}

/** S5: T2's playbook and client's view; the ladder's explanations carry the user's choices */
export const buildPlaybook = (c: PlaybookContext): BuiltPlaybook => {
  const playbook = buildT2Playbook({
    ladder: c.ladder,
    thread: c.thread,
    state: c.state,
    understanding: c.understanding,
  });
  return {
    playbook: {
      ...playbook,
      explanations: {
        ...c.understandingSet,
        ...playbook.explanations,
        ...explainLadder(c.ladder, c.ladderChoices),
      },
    },
    clientView: clientViewOf(c.understanding, playbook),
  };
};
