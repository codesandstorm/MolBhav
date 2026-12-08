/**
 * "Why this?" drawer (sprint T3): opens from its button, shows inputs → formula → result with
 * label chips, then the counterfactuals and what would change the advice; traps focus, closes on
 * Escape and returns focus; every digit and ₹ sits inside a labelled element.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { computeLadder, explainLadder, type LadderOk } from '@molbhav/engine';
import { LABELS } from '@molbhav/explain';
import { WhyButton } from '../src/components/WhyButton.tsx';
import { WhyDrawer } from '../src/components/WhyDrawer.tsx';

afterEach(cleanup);

const ladder = computeLadder({
  u: 'fixed',
  eu: 'day',
  e: 7,
  K: 18,
  M: 90000,
  C: 3000,
  t: 20,
  a: 15,
}) as LadderOk;
const set = explainLadder(ladder);

const unlabelled = (root: HTMLElement): string[] => {
  const bad: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.textContent ?? '';
    if (/[\d₹]/.test(t) && !n.parentElement?.closest('[data-label]')) bad.push(t);
  }
  return bad;
};

describe('WhyButton and WhyDrawer', () => {
  it('opens a modal dialog with the chain, focus on close, and returns focus on Escape', () => {
    render(<WhyButton set={set} id="engine.target" label="your target" />);
    const btn = screen.getByRole('button', { name: 'Why this? your target' });
    btn.focus();
    fireEvent.click(btn);
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(within(dialog).getByRole('heading', { level: 2 }).textContent).toContain('Your target');
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Close' }));
    const steps = [...dialog.querySelectorAll('[data-explanation]')].map((s) =>
      s.getAttribute('data-explanation'),
    );
    expect(steps[0]).toBe('engine.target');
    expect(steps).toContain('engine.floor');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(btn);
  });

  it('renders inputs → formula → result, each labelled with one of the five', () => {
    render(<WhyDrawer set={set} id="engine.floor" onClose={() => {}} />);
    const first = screen.getByRole('dialog').querySelector('[data-explanation="engine.floor"]')!;
    const parts = [...first.querySelectorAll('[data-part]')].map((p) =>
      p.getAttribute('data-part'),
    );
    expect(parts.slice(0, 3)).toEqual(['inputs', 'formula', 'result']);
    expect(parts).toContain('counterfactuals');
    expect(parts).toContain('changers');
    for (const c of screen.getByRole('dialog').querySelectorAll('.chip'))
      expect(LABELS).toContain(c.textContent);
    expect(first.querySelector('.why-result')!.textContent).toBe('₹38,000');
    expect(first.textContent).toContain('If this took 2 more days');
    expect(unlabelled(screen.getByRole('dialog'))).toEqual([]);
  });

  it('traps Tab inside the dialog', () => {
    render(<WhyDrawer set={set} id="engine.room" onClose={() => {}} />);
    const dialog = screen.getByRole('dialog');
    const close = within(dialog).getByRole('button', { name: 'Close' });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(close);
  });

  it('closes from the close button and the backdrop', () => {
    let closed = 0;
    const { container } = render(
      <WhyDrawer set={set} id="engine.floor" onClose={() => (closed += 1)} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.mouseDown(container.querySelector('.why-backdrop')!);
    expect(closed).toBe(2);
  });

  it('speaks Roman Hinglish', () => {
    render(<WhyButton set={set} id="engine.opening" lang="hi" />);
    fireEvent.click(screen.getByRole('button', { name: 'Yeh kyun?' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Band karo' })).toBeTruthy();
    expect(dialog.textContent).toContain('Kaise nikala');
    expect(dialog.textContent).not.toMatch(/[\u0900-\u097F]/);
  });

  it('an unknown id says so instead of showing nothing', () => {
    render(<WhyDrawer set={set} id="engine.nope" onClose={() => {}} />);
    expect(screen.getByRole('dialog').textContent).toContain('No explanation is available');
  });
});
