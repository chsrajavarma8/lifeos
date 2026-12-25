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

export class GeminiError extends Error { constructor(message: string, public status = 0) { super(message); } }

/**
 * One generateContent call (POST /v1beta/models/{model}:generateContent). The instructions are sent as the
 * first part of the user turn, and the reply is read from candidates[0].content.parts[].text.
 */
/** Default cap on answer length. Callers pass a smaller or larger cap for their JSON. */
export const DEFAULT_MAX_OUTPUT_TOKENS = 1024;

/** Calls made since start (tests and the cost report read this). */
export const geminiStats = { calls: 0 };

export async function geminiGenerate(apiKey: string, model: string, instructions: string, input: string, opts: { json?: boolean; temperature?: number; maxOutputTokens?: number } = {}): Promise<string> {
  geminiStats.calls++;
  let res: Response;
  try {
    res = await fetcher(`${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: instructions }, { text: input }] }],
        generationConfig: { temperature: opts.temperature ?? 0.3, maxOutputTokens: opts.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS, ...(opts.json ? { responseMimeType: 'application/json' } : {}) },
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
  if (j.candidates?.[0]?.finishReason === 'MAX_TOKENS') throw new GeminiError('Gemini\'s answer was cut off at the length limit. Try a shorter request.');
  return (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
}
