/**
 * Main-thread side of the OCR Worker. The Worker (and with it tesseract.js and every OCR
 * asset) is created on the first screenshot, never at page load. Images go to the Worker by
 * postMessage only.
 */
import type { OcrPage } from './layout.ts';

export interface OcrRequest {
  id: number;
  image: Blob;
  hindi: boolean;
}

export type OcrResponse =
  | { type: 'progress'; id: number; status: string; progress: number }
  | { type: 'done'; id: number; page: OcrPage }
  | { type: 'error'; id: number; message: string };

export type OcrProgress = (status: string, progress: number) => void;

interface Pending {
  resolve: (p: OcrPage) => void;
  reject: (e: Error) => void;
  onProgress: OcrProgress | undefined;
}

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, Pending>();

const start = (): Worker => {
  const w = new Worker(new URL('../ocr.worker.ts', import.meta.url), { type: 'module' });
  w.addEventListener('message', (ev: MessageEvent<OcrResponse>) => {
    const r = ev.data;
    const p = pending.get(r.id);
    if (!p) return;
    if (r.type === 'progress') p.onProgress?.(r.status, r.progress);
    else {
      pending.delete(r.id);
      if (r.type === 'done') p.resolve(r.page);
      else p.reject(new Error(`OCR failed (${r.message})`));
    }
  });
  w.addEventListener('error', () => {
    for (const p of pending.values()) p.reject(new Error('OCR worker failed to start'));
    pending.clear();
    worker = null;
  });
  return w;
};

/** reads one screenshot on the device */
export const recognise = (
  image: Blob,
  opts: { hindi?: boolean; onProgress?: OcrProgress } = {},
): Promise<OcrPage> => {
  worker ??= start();
  const id = nextId++;
  const w = worker;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress: opts.onProgress });
    w.postMessage({ id, image, hindi: opts.hindi ?? false } satisfies OcrRequest);
  });
};

/** frees the engine's memory; the next screenshot starts it again */
export const stopOcr = () => {
  worker?.terminate();
  worker = null;
  for (const p of pending.values()) p.reject(new Error('OCR stopped'));
  pending.clear();
};
