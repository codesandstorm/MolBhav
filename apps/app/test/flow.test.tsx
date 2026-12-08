import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { validateSet, untraced } from '@molbhav/explain';
import { computeLadder } from '@molbhav/engine';
import { checkDraft } from '@molbhav/planner';
import { amountsConfirmed, CLIENT_RESPONSES } from '@molbhav/thread';
import { App } from '../src/App.tsx';
import { deleteEverything } from '../src/storage.ts';
import { exampleForm, toLadderInput } from '../src/form.ts';
import { emptyPrefs } from '../src/reply.ts';
import {
  buildPlaybook,
  threadFromText,
  threadState,
  understand,
  understandingExplanations,
} from '../src/flow/seams.ts';
import { emailBody } from '../src/flow/standin-extract.ts';
import { briefJson } from '../src/flow/draft-client.ts';

// jsdom has no Worker: the test runs the same rules directly (the browser runs them in the Worker)
vi.mock('../src/analyser.ts', async () => {
  const { analyse } = await import('@molbhav/analyser');
  return {
    analyseMessage: async (text: string, state: { quoteSent: boolean | null }) =>
      analyse(text, state),
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
beforeEach(async () => {
  await deleteEverything();
});

/** made-up test conversations, not gold */
const CONVO =
  'Me: My quote is ₹45,000 for the site.\nZqxRahul: Too high bhai, budget is tight. Can you do 40k?';
const NEEDLES = ['ZqxRahul', 'Too high bhai', 'budget is tight', 'My quote is'];
const json = (x: unknown) => JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? `${v}n` : v));

const toReview = async (text = CONVO) => {
  const view = render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Add a client conversation' }));
  await screen.findByRole('heading', { name: 'Add the conversation' });
  fireEvent.change(screen.getByLabelText('Paste the conversation'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Read the conversation' }));
  await screen.findByRole('heading', { name: 'Check what we found' });
  return view;
};
const toUnderstand = async (text = CONVO) => {
  const view = await toReview(text);
  fireEvent.click(screen.getByRole('button', { name: 'Confirm and continue' }));
  await screen.findByRole('heading', { name: 'What they’re saying' });
  await screen.findByText('In short');
  return view;
};
const toPlaybook = async (text = CONVO) => {
  const view = await toUnderstand(text);
  fireEvent.click(screen.getByRole('button', { name: 'Use the example deal' }));
  fireEvent.click(await screen.findByRole('button', { name: 'See my playbook' }));
  await screen.findByRole('heading', { name: 'Your playbook' });
  return view;
};

describe('S1–S3: input, extracting, review', () => {
  it('an empty box asks for the conversation and reads nothing', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Add a client conversation' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Read the conversation' }));
    expect(screen.getByRole('alert').textContent).toContain('Paste the conversation or add a file');
    expect(screen.getByRole('heading', { name: 'Add the conversation' })).toBeTruthy();
  });

  it('splits speakers, marks amounts, and asks to confirm them', async () => {
    const { container } = await toReview();
    const msgs = container.querySelectorAll('.review-msg');
    expect(msgs).toHaveLength(2);
    expect(within(msgs[0] as HTMLElement).getByRole('radio', { name: 'Me' })).toHaveProperty(
      'checked',
      true,
    );
    expect(within(msgs[1] as HTMLElement).getByRole('radio', { name: 'Client' })).toHaveProperty(
      'checked',
      true,
    );
    const amounts = screen.getAllByLabelText('Amount in this message') as HTMLInputElement[];
    expect(amounts.map((a) => a.value)).toEqual(['45,000', '40,000']);
    expect(amounts[1]!.closest('[data-label]')?.getAttribute('data-label')).toBe('ESTIMATE');
    fireEvent.change(amounts[1]!, { target: { value: '40 k' } });
    expect(screen.getByText('Use whole rupees')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Confirm and continue' })).toHaveProperty(
      'disabled',
      true,
    );
    fireEvent.change(amounts[1]!, { target: { value: '41,000' } });
    expect(amounts[1]!.closest('[data-label]')?.getAttribute('data-label')).toBe('USER DECISION');
    fireEvent.click(screen.getByRole('button', { name: 'Confirm and continue' }));
    await screen.findByText('In short');
    expect(container.querySelector('[data-understand="amount"]')!.textContent).toContain('₹41,000');
  });

  it('text with no speakers is one client message, flagged for checking', async () => {
    await toReview('Can you do it for 30k?');
    expect(screen.getByText('Please check who sent this.')).toBeTruthy();
  });

  it('with no client message the review cannot continue', async () => {
    await toReview('Me: my price is 45k');
    expect(screen.getByRole('button', { name: 'Confirm and continue' })).toHaveProperty(
      'disabled',
      true,
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Client' }));
    expect(screen.getByRole('button', { name: 'Confirm and continue' })).toHaveProperty(
      'disabled',
      false,
    );
  });

  it('a screenshot shows the error state (OCR arrives with T1) and goes back to S1', async () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Add a client conversation' }));
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'chat.png', { type: 'image/png' });
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: 'Read the conversation' }));
    await screen.findByText(/Reading screenshots is not available/);
    fireEvent.click(screen.getByRole('button', { name: 'Back to add the conversation' }));
    await screen.findByRole('heading', { name: 'Add the conversation' });
  });

  it('an email file is read in memory, without its headers or quoted lines', () => {
    expect(emailBody('From: a@b.c\nSubject: x\n\nCan you do 40k?\n> old quoted 45k')).toBe(
      'Can you do 40k?',
    );
  });
});

describe('S4 understand', () => {
  it('plain words, each part an ESTIMATE with a Why; a pick becomes a USER DECISION', async () => {
    const { container } = await toUnderstand();
    const move = container.querySelector('[data-understand="move"]')!;
    expect(move.querySelector('[data-label]')!.getAttribute('data-label')).toBe('ESTIMATE');
    expect(container.querySelector('[data-understand="confidence"]')!.textContent).toMatch(/\d+%/);
    expect(
      within(move as HTMLElement).getByRole('button', { name: 'Why this? What they are doing' }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Pushes back on the price' }));
    expect(move.querySelector('[data-label]')!.getAttribute('data-label')).toBe('USER DECISION');
    expect(container.textContent).not.toMatch(/accuracy|F1|kappa/i);
  });

  it('without a ladder it offers the example deal or a setup', async () => {
    await toUnderstand();
    expect(screen.getByRole('button', { name: 'Set up my deal' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'See my playbook' })).toBeNull();
  });
});

describe('S5 playbook and S6 why', () => {
  it('situation, position, 2–4 replies, a four-way tree, exchange, walk-away and client view', async () => {
    const { container } = await toPlaybook();
    const cards = container.querySelectorAll('.option-card');
    expect(cards.length).toBeGreaterThanOrEqual(2);
    expect(cards.length).toBeLessThanOrEqual(4);
    const tree = container.querySelector('.playbook-tree')!;
    for (const r of ['They accept', 'They push back', 'They counter lower', 'They go silent'])
      expect(tree.textContent).toContain(r);
    expect(container.querySelector('.playbook-walkaway')!.textContent).toContain('₹38,000');
    expect(container.querySelector('.playbook-exchange')!.textContent).toContain('in advance');
    const summary = container.querySelector('.client-summary')!.textContent!;
    expect(summary.length).toBeGreaterThan(0);
    expect(summary).not.toContain('38,000');
  });

  it('every number and recommendation opens T3’s Why drawer with its explanation', async () => {
    const { container } = await toPlaybook();
    const whys = [...container.querySelectorAll<HTMLElement>('[data-why] button')];
    expect(whys.length).toBeGreaterThanOrEqual(8);
    fireEvent.click(screen.getByRole('button', { name: 'Why this? Floor (for you only)' }));
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByRole('heading', { level: 2 }).textContent).toBe(
      'Your floor (walk-away price)',
    );
    expect(drawer.textContent).toContain('What if');
    fireEvent.click(within(drawer).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // every Why points into the set
    for (const w of whys) {
      fireEvent.click(w);
      expect(screen.queryByText('No explanation is available for this.')).toBeNull();
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
    }
  });
});

describe('S7 draft and check', () => {
  const toDraft = async () => {
    const view = await toPlaybook();
    const b = (await screen.findAllByRole('button', { name: 'Draft this reply' })).find(
      (x) => !(x as HTMLButtonElement).disabled,
    )!;
    fireEvent.click(b);
    await screen.findByRole('heading', { name: 'Draft your reply' });
    return view;
  };

  it('fails closed: a number not from the ladder blocks copying, with the reason', async () => {
    const { container } = await toDraft();
    const copyBtn = screen.getByRole('button', { name: 'Copy the draft' });
    expect(copyBtn).toHaveProperty('disabled', false);
    fireEvent.change(screen.getByLabelText('Your draft'), {
      target: { value: 'Or maybe ₹41,234.' },
    });
    expect(container.querySelector('.draft-fail')!.textContent).toContain('41,234');
    expect(copyBtn).toHaveProperty('disabled', true);
  });

  it('AI wording: shows the brief, sends exactly it on confirm, re-checks and falls back', async () => {
    const { container } = await toDraft();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const template = (screen.getByLabelText('Your draft') as HTMLTextAreaElement).value;
    fireEvent.click(screen.getByRole('button', { name: 'Improve wording with AI' }));
    expect(fetchMock).not.toHaveBeenCalled();
    const shown = container.querySelector('[data-brief]')!.textContent!;
    for (const n of NEEDLES) expect(shown).not.toContain(n);

    // a reply with an invented number is rejected; the template stays
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ draft: 'Fine, ₹41,234 then.', provider: 'test' })),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Send this brief' }));
    await screen.findByText(/was not used/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe('/v1/draft');
    expect(init.body).toBe(shown);
    for (const n of NEEDLES) expect(String(init.body)).not.toContain(n);
    expect((screen.getByLabelText('Your draft') as HTMLTextAreaElement).value).toBe(template);

    // a clean reply passes the same check and replaces the draft
    fireEvent.click(screen.getByRole('button', { name: 'Improve wording with AI' }));
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ draft: `${template} Thanks!`, provider: 'test' })),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Send this brief' }));
    await screen.findByText('The new wording passed the number check.');
    expect((screen.getByLabelText('Your draft') as HTMLTextAreaElement).value).toBe(
      `${template} Thanks!`,
    );

    // a network failure keeps the draft
    fireEvent.click(screen.getByRole('button', { name: 'Use the template instead' }));
    fireEvent.click(screen.getByRole('button', { name: 'Improve wording with AI' }));
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(screen.getByRole('button', { name: 'Send this brief' }));
    await screen.findByText(/Couldn’t reach the wording service/);
    expect((screen.getByLabelText('Your draft') as HTMLTextAreaElement).value).toBe(template);
  });

  it('the client’s conversation is never stored; delete-all clears the flow', async () => {
    await toDraft();
    const { listDeals } = await import('../src/storage.ts');
    await waitFor(async () => expect((await listDeals()).length).toBeGreaterThan(0));
    const stored = json(await listDeals());
    for (const n of NEEDLES) expect(stored).not.toContain(n);
    fireEvent.click(screen.getByRole('button', { name: 'Settings and privacy' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Delete everything on this device' }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, delete everything' }));
    await screen.findByText('Everything on this device was deleted.');
    fireEvent.click(screen.getByRole('button', { name: 'MolBhav' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add a client conversation' }));
    expect((screen.getByLabelText('Paste the conversation') as HTMLTextAreaElement).value).toBe('');
  });
});

describe('stand-ins against the contract', () => {
  const ladder = computeLadder(toLadderInput(exampleForm));
  if (!ladder.ok) throw new Error('example ladder');
  const build = async (text: string) => {
    const { analyse } = await import('@molbhav/analyser');
    const t = threadFromText(text);
    const thread = {
      messages: t.messages.map((m) => ({
        ...m,
        amounts: m.amounts.map((a) => ({ ...a, confirmed: a.rupees !== null })),
      })),
    };
    expect(amountsConfirmed(thread)).toBe(true);
    const last = thread.messages.filter((m) => m.sender === 'client').at(-1)!;
    const a = analyse(last.text, { quoteSent: true });
    const u = understand(thread, a, { move: null, objection: null });
    return buildPlaybook({
      ladder,
      ladderChoices: {},
      thread,
      state: threadState(thread),
      understanding: u,
      quoteSent: true,
      currentQuote: 45000n,
      prefs: emptyPrefs,
      understandingSet: understandingExplanations(u, a, false),
    });
  };

  it.each([CONVO, 'Kitne din lagenge?', 'Fine, we will pay 40k.', 'asdf qwer', 'Can you do 20k?'])(
    'a valid explanation set, a full tree, safe prices and a clean summary for "%s"',
    async (text) => {
      const { playbook, clientView } = await build(text);
      expect(validateSet(playbook.explanations)).toEqual([]);
      expect(playbook.tree.map((n) => n.response)).toEqual([...CLIENT_RESPONSES]);
      const nodes = playbook.tree.flatMap((n) => [n, ...n.next]);
      for (const n of nodes) {
        expect(n.reply.limit >= ladder.floor).toBe(true);
        if (n.reply.price !== null) expect(n.reply.price >= ladder.floor).toBe(true);
        if (n.reply.price !== null) expect(n.reply.limit <= n.reply.price).toBe(true);
        expect(n.reply.explanationId in playbook.explanations).toBe(true);
      }
      const ids = [
        playbook.position.explanationId,
        playbook.walkAway.explanationId,
        playbook.exchange.explanationId,
        clientView.explanationId,
        ...playbook.plan.options.map((o) => `planner.option.${o.kind}`),
      ];
      expect(
        untraced(
          playbook.explanations,
          ids.map((explanationId) => ({
            value: 0n,
            display: '',
            label: 'CALCULATION',
            explanationId,
          })),
        ),
      ).toEqual([]);
      expect(playbook.walkAway.price).toBe(ladder.floor);
      expect(clientView.clientSafeSummary.en).not.toContain('38,000');
    },
  );

  it('the AI brief is the DraftRequest wire form, with no free text', () => {
    const brief = JSON.parse(
      briefJson({
        kind: 'HOLD',
        move: 'PUSHBACK',
        objection: 'BUDGET',
        lang: 'en',
        tone: 'polite',
        condition: null,
        unit: 'fixed',
        numbers: { your_price: 45000n },
      }),
    ) as Record<string, unknown>;
    expect(Object.keys(brief)).toEqual([
      'kind',
      'move',
      'objection',
      'lang',
      'tone',
      'condition',
      'unit',
      'numbers',
    ]);
    expect(brief.numbers).toEqual({ your_price: '45000' });
    expect(
      checkDraft('My price stays at ₹45,000.', {
        prices: [{ rupees: 45000n, unit: 'fixed' }],
        percents: [],
      }).ok,
    ).toBe(true);
  });
});
