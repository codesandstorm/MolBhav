/**
 * Daily Neuron budget guard.
 *
 * Prices (Workers AI pricing page, read 2026-12-07), in Neurons per million input / output tokens:
 * @cf/ibm-granite/granite-4.0-h-micro (the deployed model) 1,542 / 10,158;
 * @cf/google/gemma-4-26b-a4b-it 9,091 / 27,273. The free allocation is
 * 10,000 Neurons per day, reset at 00:00 UTC.
 *
 * Before a call, the guard reserves the worst case: the input tokens estimated from the prompt
 * length (one token per 2 characters, rounded up, which over-counts English and Roman Hinglish)
 * plus MAX_OUTPUT_TOKENS. After the call it settles to the provider's reported token counts
 * when there are any, and otherwise keeps the worst case.
 *
 * Where the counter lives: in the Worker isolate's memory, keyed by the UTC day. Limits:
 * - each isolate (and each Cloudflare location) counts on its own, and a restart sets it to
 *   zero, so the total across isolates can pass the configured budget;
 * - so DAILY_NEURON_BUDGET is set below the 10,000 free Neurons, and the hard stop is
 *   Cloudflare's own: on the Workers Free plan, use past the free allocation is not billed and
 *   the AI call fails, which the Worker answers with the template fallback.
 * A strict global counter would need a Durable Object; it is not built.
 */

export interface Price {
  /** Neurons per million tokens */
  inputPerM: number;
  outputPerM: number;
}

export const PRICES: Record<string, Price> = {
  '@cf/google/gemma-4-26b-a4b-it': { inputPerM: 9091, outputPerM: 27273 },
  '@cf/ibm-granite/granite-4.0-h-micro': { inputPerM: 1542, outputPerM: 10158 },
};

/** a model with no recorded price is never called: the Worker answers with the fallback */
export const priceOf = (model: string): Price | null => PRICES[model] ?? null;

export const estimateInputTokens = (chars: number): number => Math.ceil(chars / 2);

export const neurons = (price: Price, inputTokens: number, outputTokens: number): number =>
  (inputTokens * price.inputPerM + outputTokens * price.outputPerM) / 1_000_000;

export const utcDay = (now: number): string => new Date(now).toISOString().slice(0, 10);

export class Budget {
  private day = '';
  private spent = 0;

  constructor(
    private readonly limit: number,
    private readonly clock: () => number = Date.now,
  ) {}

  private roll(): void {
    const d = utcDay(this.clock());
    if (d !== this.day) {
      this.day = d;
      this.spent = 0;
    }
  }

  /** reserve `amount` Neurons; false (and nothing reserved) when it would pass the limit */
  reserve(amount: number): boolean {
    this.roll();
    if (!(this.limit > 0) || this.spent + amount > this.limit) return false;
    this.spent += amount;
    return true;
  }

  /** replace a reservation with the measured amount (never below zero) */
  settle(reserved: number, actual: number): void {
    this.roll();
    this.spent = Math.max(0, this.spent - reserved + actual);
  }

  get used(): number {
    this.roll();
    return this.spent;
  }
}

/** DAILY_NEURON_BUDGET as a number; an absent or malformed value means zero (no model calls) */
export const parseBudget = (v: string | undefined): number =>
  v !== undefined && /^[0-9]{1,7}$/.test(v) ? Number(v) : 0;
