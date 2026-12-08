/**
 * Main-thread access to the analyser Worker. The message only ever goes to it (postMessage),
 * never over the network. The Worker is started once the page has loaded (warmAnalyser), so
 * its script is on the device before a reading is asked for: the flow then works offline too.
 * A Worker that failed to load is dropped, and the next reading starts a fresh one.
 */
import { createAnalyserClient, type AnalyserClient } from '@molbhav/analyser/client';
import type { Analysis, DealState } from '@molbhav/analyser';

let client: AnalyserClient | null = null;

const start = (): AnalyserClient => {
  const worker = new Worker(new URL('./analyser.worker.ts', import.meta.url), { type: 'module' });
  const c = createAnalyserClient(worker);
  worker.addEventListener('error', () => {
    if (client === c) client = null;
    c.dispose();
    worker.terminate();
  });
  return c;
};

export const warmAnalyser = () => {
  client ??= start();
};

export const analyseMessage = (text: string, state: DealState): Promise<Analysis> => {
  client ??= start();
  return client.analyse(text, state);
};
