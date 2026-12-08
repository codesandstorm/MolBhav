/**
 * Per-IP rate limit for POST /v1/draft.
 *
 * How it works: a fixed window per client IP (the CF-Connecting-IP header Cloudflare sets), kept
 * in the Worker isolate's memory. Limits of that design:
 * - each isolate and each Cloudflare location counts on its own, and a restart clears it, so a
 *   client can get more than LIMIT calls per window in total; the daily Neuron budget
 *   (budget.ts) caps the cost either way;
 * - at most MAX_KEYS addresses are tracked; when full, expired windows are dropped first, then
 *   the oldest entry.
 * The IP is a map key in memory only: it is never logged or stored anywhere else.
 *
 * When T7 binds the Workers rate limiting API as RATE_LIMITER (`[[ratelimits]]`, period 10 or
 * 60 seconds), it is checked too. Cloudflare documents those counts as approximate, per
 * location and eventually consistent, so it does not replace this limiter.
 */
import type { RateLimitBinding } from './env.ts';

export const LIMIT = 10;
export const WINDOW_MS = 60_000;
export const MAX_KEYS = 10_000;

export class RateLimiter {
  private readonly windows = new Map<string, { start: number; count: number }>();

  constructor(
    private readonly limit = LIMIT,
    private readonly windowMs = WINDOW_MS,
    private readonly clock: () => number = Date.now,
    private readonly maxKeys = MAX_KEYS,
  ) {}

  /** count one request for `key`; false when the key is over its limit in this window */
  take(key: string): boolean {
    const now = this.clock();
    const w = this.windows.get(key);
    if (w && now - w.start < this.windowMs) {
      if (w.count >= this.limit) return false;
      w.count++;
      return true;
    }
    this.windows.delete(key);
    if (this.windows.size >= this.maxKeys) this.evict(now);
    this.windows.set(key, { start: now, count: 1 });
    return true;
  }

  private evict(now: number): void {
    for (const [k, w] of this.windows) if (now - w.start >= this.windowMs) this.windows.delete(k);
    while (this.windows.size >= this.maxKeys) {
      const oldest = this.windows.keys().next();
      if (oldest.done) break;
      this.windows.delete(oldest.value);
    }
  }
}

export const clientKey = (req: Request): string => req.headers.get('cf-connecting-ip') ?? 'unknown';

/** both limiters must allow the request; a binding failure does not block it */
export const allowed = async (
  local: RateLimiter,
  binding: RateLimitBinding | undefined,
  key: string,
): Promise<boolean> => {
  if (!local.take(key)) return false;
  if (!binding) return true;
  try {
    return (await binding.limit({ key })).success;
  } catch {
    return true;
  }
};
