import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import type { Thread } from '@molbhav/thread';
import { Review } from '../../src/extract/Review.tsx';
import { Input } from '../../src/extract/Input.tsx';
import { buildThread, fromText } from '../../src/extract/build.ts';
import type { ExtractResult } from '../../src/extract/extract.ts';

afterEach(cleanup);

/** same rule as test/labels.test.tsx: no digit outside a label, rule or user text */
const unlabelled = (root: HTMLElement) => {
  const bad: string[] = [];
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const t = n.textContent ?? '';
    const el = n.parentElement;
    if (t.includes('₹') && !el?.closest('[data-label],[data-user-text]')) bad.push(t);
    else if (/\d/.test(t) && !el?.closest('[data-label],[data-rule],[data-user-text]')) bad.push(t);
  }
  for (const el of root.querySelectorAll('[aria-label]'))
    if (
      /\d|₹/.test(el.getAttribute('aria-label') ?? '') &&
      !el.closest('[data-label],[data-user-text]')
    )
      bad.push(el.getAttribute('aria-label')!);
  return bad;
};

function Harness({ start, onContinue }: { start: Thread; onContinue: (t: Thread) => void }) {
  const [t, setT] = useState(start);
  return <Review thread={t} onChange={setT} onContinue={onContinue} onBack={() => {}} />;
}

describe('S3 review', () => {
  const thread = buildThread([
    fromText('Neha: Can you do 40k?\nYou: My price is ₹55,000', 'paste', {}),
  ]);

  it('highlights amounts with confidence and gates Continue on confirming each one', () => {
    const go = vi.fn();
    const { container } = render(<Harness start={thread} onContinue={go} />);
    const cont = screen.getByRole('button', { name: 'Continue' });
    expect((cont as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('2 amounts left to confirm.')).toBeTruthy();
    expect(container.querySelectorAll('mark.amt')).toHaveLength(2);
    expect(screen.getAllByText(/Read with \d+% confidence/)).toHaveLength(2);
    expect(unlabelled(container)).toEqual([]);

    const [c40, c55] = screen.getAllByRole('button', { name: 'Confirm' });
    expect(c40!.getAttribute('aria-describedby')).toBeTruthy();
    expect(document.getElementById(c40!.getAttribute('aria-describedby')!)!.textContent).toBe(
      '₹40,000',
    );
    fireEvent.click(c40!);
    expect((cont as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(c55!);
    expect((cont as HTMLButtonElement).disabled).toBe(false);
    expect(container.querySelectorAll('[data-label="USER DECISION"]')).toHaveLength(2);
    expect(unlabelled(container)).toEqual([]);
    fireEvent.click(cont);
    expect(go).toHaveBeenCalledOnce();
    expect(
      go.mock.calls[0]![0].messages.every((m: Thread['messages'][0]) =>
        m.amounts.every((a) => a.confirmed),
      ),
    ).toBe(true);
  });

  it('Client/Me toggle, correcting an amount, and editing the text', () => {
    render(<Harness start={thread} onContinue={() => {}} />);
    const first = screen.getAllByRole('listitem').find((li) => li.classList.contains('bubble'))!;
    const meBtn = within(first).getByRole('button', { name: 'Me' });
    expect(meBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(meBtn);
    expect(meBtn.getAttribute('aria-pressed')).toBe('true');
    expect(first.className).toContain('bubble-me');

    fireEvent.click(within(first).getByRole('button', { name: 'Correct it' }));
    const box = within(first).getByLabelText('The right amount, in rupees');
    fireEvent.change(box, { target: { value: 'lots' } });
    fireEvent.click(within(first).getByRole('button', { name: 'Save amount' }));
    expect(within(first).getByRole('alert').textContent).toMatch(/whole rupees/);
    fireEvent.change(box, { target: { value: '42k' } });
    fireEvent.click(within(first).getByRole('button', { name: 'Save amount' }));
    expect(within(first).getByText('₹42,000')).toBeTruthy();

    fireEvent.click(within(first).getByRole('button', { name: 'Edit text' }));
    fireEvent.change(within(first).getByLabelText('Correct the text'), {
      target: { value: 'Can you do 38k?' },
    });
    fireEvent.click(within(first).getByRole('button', { name: 'Save text' }));
    expect(within(first).getByText('38k')).toBeTruthy();
  });

  it('flags low OCR spans and unsure senders', () => {
    const t: Thread = {
      messages: [
        {
          ...thread.messages[0]!,
          senderGuess: { sender: 'client', confidence: 0.5, reason: 'bubble_left' },
          lowSpans: [{ start: 0, end: 3 }],
          amounts: thread.messages[0]!.amounts.map((a) => ({
            ...a,
            ocrLow: true,
            confidence: 0.3,
          })),
        },
      ],
    };
    const { container } = render(<Harness start={t} onContinue={() => {}} />);
    expect(container.querySelector('.ocr-low')?.textContent).toMatch(/^Can/);
    expect(screen.getByText(/Not sure who sent this/)).toBeTruthy();
    expect(screen.getByText(/Some digits were unclear/)).toBeTruthy();
    expect(unlabelled(container)).toEqual([]);
  });
});

describe('S1 input', () => {
  it('rejects unsupported and oversized files with a reason each', () => {
    const { container } = render(<Input identity={{}} onDone={() => {}} />);
    const input = container.querySelector('input[type=file]')!;
    const big = new File(['x'], 'big.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: 9 * 1024 * 1024 });
    fireEvent.change(input, {
      target: {
        files: [
          new File(['%PDF'], 'a.pdf', { type: 'application/pdf' }),
          big,
          new File(['hi'], 'c.txt', { type: 'text/plain' }),
        ],
      },
    });
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toMatch(/a\.pdf: this type of file can’t be read/);
    expect(alert.textContent).toMatch(/big\.png is 9 MB/);
    expect(screen.getByText('c.txt')).toBeTruthy();
  });

  it('reads pasted text on the device without loading OCR', async () => {
    const done = vi.fn<(r: ExtractResult) => void>();
    render(<Input identity={{}} onDone={done} />);
    const read = screen.getByRole('button', { name: 'Read messages' });
    expect((read as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Or paste the messages'), {
      target: { value: 'Client: 1.5L max\nMe: 1.8L' },
    });
    fireEvent.click(read);
    await waitFor(() => expect(done).toHaveBeenCalled());
    const r = done.mock.calls[0]![0];
    expect(r.problems).toEqual([]);
    expect(r.thread.messages.map((m) => [m.sender, m.amounts[0]?.rupees])).toEqual([
      ['client', '150000'],
      ['me', '180000'],
    ]);
  });
});
