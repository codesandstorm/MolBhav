/**
 * Provider adapter. One interface; the Worker picks the implementation from env.PROVIDER.
 * - `workers-ai` (default): Cloudflare Workers AI through the AI binding. No key, no secret.
 * - `gemini`, `openai-compatible`: interface stubs only, for later. They would read a wrangler
 *   secret (PROVIDER_API_KEY); they are not implemented and always fail, so the app gets the
 *   template fallback.
 */
import type { Env, AiBinding } from './env.ts';
import type { ChatMessage } from './prompt.ts';

/** the most tokens the model may write; a reply is one short paragraph */
export const MAX_OUTPUT_TOKENS = 400;

export interface ProviderInput {
  messages: ChatMessage[];
  maxOutputTokens: number;
}

export interface ProviderOutput {
  text: string;
  /** token counts the provider reported, when it reported them */
  usage: { inputTokens: number; outputTokens: number } | null;
}

export interface Provider {
  name: string;
  draft(input: ProviderInput, signal: AbortSignal): Promise<ProviderOutput>;
}

export class ProviderError extends Error {
  constructor(readonly code: 'unavailable' | 'bad_output' | 'not_implemented') {
    super(code);
  }
}

const isRecord = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

const count = (x: unknown): number | null =>
  typeof x === 'number' && Number.isSafeInteger(x) && x >= 0 ? x : null;

/**
 * Read a Workers AI text result. Models answer in one of two documented shapes: `{ response }`
 * (Llama, Granite) or an OpenAI-style `{ choices: [{ message: { content } }] }` (Gemma 4).
 */
export const readAiResult = (out: unknown): ProviderOutput => {
  if (!isRecord(out)) throw new ProviderError('bad_output');
  let text: unknown = out.response;
  if (typeof text !== 'string' && Array.isArray(out.choices)) {
    const first: unknown = out.choices[0];
    const message = isRecord(first) ? first.message : undefined;
    text = isRecord(message) ? message.content : undefined;
  }
  if (typeof text !== 'string') throw new ProviderError('bad_output');
  const u = isRecord(out.usage) ? out.usage : {};
  const inputTokens = count(u.prompt_tokens);
  const outputTokens = count(u.completion_tokens);
  return {
    text,
    usage: inputTokens !== null && outputTokens !== null ? { inputTokens, outputTokens } : null,
  };
};

export const workersAi = (ai: AiBinding, model: string): Provider => ({
  name: 'workers-ai',
  // the binding takes no abort signal: the caller races this call against its timeout
  draft: async ({ messages, maxOutputTokens }, signal) => {
    if (signal.aborted) throw new ProviderError('unavailable');
    const out = await ai.run(model, {
      messages,
      // listed on every model page read; Gemma 4 marks it deprecated for max_completion_tokens
      max_tokens: maxOutputTokens,
      temperature: 0.3,
    });
    return readAiResult(out);
  },
});

const stub = (name: string): Provider => ({
  name,
  draft: () => Promise.reject(new ProviderError('not_implemented')),
});

/** The provider env.PROVIDER names, or null when it cannot be used. */
export const selectProvider = (env: Env): Provider | null => {
  const which = env.PROVIDER ?? 'workers-ai';
  if (which === 'workers-ai') return env.AI && env.MODEL ? workersAi(env.AI, env.MODEL) : null;
  if (which === 'gemini' || which === 'openai-compatible')
    return env.PROVIDER_API_KEY ? stub(which) : null;
  return null;
};
