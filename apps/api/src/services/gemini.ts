/**
 * Gemini API (Google AI Studio). Per the official docs, REST calls send the key in the `x-goog-api-key`
 * header to https://generativelanguage.googleapis.com/v1beta. The key never leaves the server.
 */
export const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
/** A stable model listed in the Gemini models docs (December 2026). Changeable in Settings. */
export const DEFAULT_GEMINI_MODEL = 'gemini-3.6-flash';

let fetcher: typeof fetch = (...a) => fetch(...a);
export function setGeminiFetch(f: typeof fetch | null) { fetcher = f ?? ((...a) => fetch(...a)); }

/** Checks a key by listing models: a cheap call that uses no generation quota. */
export async function testGeminiKey(apiKey: string): Promise<{ ok: boolean; message: string }> {
  let res: Response;
  try {
    res = await fetcher(`${GEMINI_BASE}/models`, { headers: { 'x-goog-api-key': apiKey } });
  } catch {
    return { ok: false, message: 'Could not reach the Gemini API. Check your internet connection.' };
  }
  if (res.ok) return { ok: true, message: 'Gemini accepted the key.' };
  if (res.status === 401) return { ok: false, message: 'Gemini rejected the key. A brand-new key can take about a minute to start working; otherwise create a new key in Google AI Studio.' };
  if (res.status === 400 || res.status === 403) return { ok: false, message: 'Gemini rejected the key. Check that you copied the whole key and that it is allowed to use the Gemini API.' };
  if (res.status === 429) return { ok: false, message: 'Gemini says the key is over its quota right now. Try again later.' };
  return { ok: false, message: `Gemini returned an error (${res.status}). Try again later.` };
}

export class GeminiError extends Error { constructor(message: string, public status = 0, public reason?: 'max_tokens') { super(message); } }

/**
 * One generateContent call (POST /v1beta/models/{model}:generateContent). The instructions are sent as the
 * first part of the user turn, and the reply is read from candidates[0].content.parts[].text.
 */
/** Default cap on answer length. Callers pass a smaller or larger cap for their JSON. */
export const DEFAULT_MAX_OUTPUT_TOKENS = 1024;

/** Calls made since start (tests and the cost report read this). */
export const geminiStats = { calls: 0 };

/**
 * Thinking counts toward maxOutputTokens (Gemini docs), and Gemini 3 Flash thinks at "medium" by default, which
 * can use up the whole limit before any answer is written. These are structured answers, so ask for little thinking:
 * Gemini 3+ takes thinkingLevel ("low" is supported by every Gemini 3 model); 2.5 Flash takes thinkingBudget (0 = off).
 */
export function thinkingConfigFor(model: string): Record<string, unknown> | undefined {
  const m = model.toLowerCase().replace(/^models\//, '');
  if (/^gemini-([3-9]|\d{2,})/.test(m)) return { thinkingLevel: 'low' };
  if (/^gemini-2\.5-flash(?!-lite)/.test(m)) return { thinkingBudget: 0 };
  return undefined;
}

/** When the answer is cut off at the length limit, ask once more with double the room (one retry, never more). */
export const MAX_OUTPUT_TOKENS_CAP = 16384;

export async function geminiGenerate(apiKey: string, model: string, instructions: string, input: string, opts: { json?: boolean; temperature?: number; maxOutputTokens?: number } = {}): Promise<string> {
  const limit = opts.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS;
  try {
    return await generateOnce(apiKey, model, instructions, input, { ...opts, maxOutputTokens: limit });
  } catch (e) {
    if (!(e instanceof GeminiError) || e.reason !== 'max_tokens' || limit >= MAX_OUTPUT_TOKENS_CAP) throw e;
    return generateOnce(apiKey, model, instructions, input, { ...opts, maxOutputTokens: Math.min(MAX_OUTPUT_TOKENS_CAP, limit * 2) });
  }
}

async function generateOnce(apiKey: string, model: string, instructions: string, input: string, opts: { json?: boolean; temperature?: number; maxOutputTokens: number }): Promise<string> {
  geminiStats.calls++;
  const thinkingConfig = thinkingConfigFor(model);
  let res: Response;
  try {
    res = await fetcher(`${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: instructions }, { text: input }] }],
        generationConfig: { temperature: opts.temperature ?? 0.3, maxOutputTokens: opts.maxOutputTokens, ...(opts.json ? { responseMimeType: 'application/json' } : {}), ...(thinkingConfig ? { thinkingConfig } : {}) },
      }),
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new GeminiError('Could not reach Gemini. Check your internet connection.');
  }
  if (res.status === 401 || res.status === 403) throw new GeminiError('Gemini rejected the API key. Check it in Settings → Integrations.', res.status);
  if (res.status === 404) throw new GeminiError(`Gemini doesn't know the model "${model}". Change it in Settings → Integrations.`, 404);
  if (res.status === 429) throw new GeminiError('Gemini is over its quota right now. Try again later.', 429);
  if (!res.ok) throw new GeminiError(`Gemini returned an error (${res.status}).`, res.status);
  const j = (await res.json()) as { candidates?: Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string }> } }>; promptFeedback?: { blockReason?: string } };
  if (j.promptFeedback?.blockReason) throw new GeminiError('Gemini declined to answer that request.');
  if (j.candidates?.[0]?.finishReason === 'MAX_TOKENS') throw new GeminiError('Gemini\'s answer was cut off at the length limit. Try a shorter request.', undefined, 'max_tokens');
  return (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
}
