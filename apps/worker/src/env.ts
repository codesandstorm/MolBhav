/** The bindings, vars and secrets the Worker reads (wrangler.toml). */

/** The part of the Workers AI binding the Worker uses: `env.AI.run(model, inputs, options)`. */
export interface AiBinding {
  run(
    model: string,
    inputs: Record<string, unknown>,
    options?: Record<string, unknown>,
  ): Promise<unknown>;
}

/** The Workers rate limiting binding (`[[ratelimits]]`), when T7 configures one. */
export interface RateLimitBinding {
  limit(opts: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  AI?: AiBinding;
  /** optional: when bound, it is used as well as the per-isolate limiter (ratelimit.ts) */
  RATE_LIMITER?: RateLimitBinding;
  SITE_ORIGIN?: string;
  /** `workers-ai` (default); `gemini` and `openai-compatible` are interface stubs only */
  PROVIDER?: string;
  MODEL?: string;
  /** estimated Neurons per UTC day; a decimal string */
  DAILY_NEURON_BUDGET?: string;
  /** a wrangler secret for a later provider; never read by the Workers AI path */
  PROVIDER_API_KEY?: string;
}
