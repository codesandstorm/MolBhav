/**
 * S6 "Why this?": the flow's link to T3's WhyButton and WhyDrawer (components/Why*.tsx). The
 * screens name an explanation id; this provider supplies the current ExplanationSet and tells the
 * progress bar when a drawer is open (S6).
 */
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import type { ExplanationSet } from '@molbhav/explain';
import { WhyButton as T3WhyButton } from '../components/WhyButton.tsx';

const SetContext = createContext<ExplanationSet>({});

/** the "Why this?" button next to a number or a recommendation */
export function WhyButton({ id, what }: { id: string; what: string }) {
  const set = useContext(SetContext);
  return (
    <span className="why-slot" data-why={id}>
      <T3WhyButton set={set} id={id} label={what} />
    </span>
  );
}

export function WhyProvider({
  set,
  onOpenChange,
  children,
}: {
  set: ExplanationSet;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!onOpenChange) return;
    const report = () =>
      onOpenChange(document.querySelector('.why-drawer[role="dialog"]') !== null);
    const mo = new MutationObserver(report);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [onOpenChange]);
  return <SetContext.Provider value={set}>{children}</SetContext.Provider>;
}
