/**
 * STAND-IN for T1's on-device OCR (apps/app/src/ocr.worker.ts, public/ocr/). Loaded only by a
 * dynamic import, so it is its own chunk and never in the initial bundle. Until T1 lands, it
 * reads nothing and says so: the flow shows its error state and offers to paste the text.
 */
export type OcrResult =
  | { ok: true; text: string; confidence: number }
  | { ok: false; reason: 'ocr_unavailable' | 'cancelled' };

export const ocrImage = async (
  _file: File,
  _onProgress: (p: number) => void,
  signal: AbortSignal,
): Promise<OcrResult> => {
  await new Promise((r) => setTimeout(r, 0));
  return signal.aborted
    ? { ok: false, reason: 'cancelled' }
    : { ok: false, reason: 'ocr_unavailable' };
};
