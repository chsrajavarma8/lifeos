import { env } from '../env';

/**
 * Local Ollama (POST /api/chat with stream:false; GET /api/tags), per the official Ollama API docs.
 * Runs on this computer, so nothing sent here leaves the laptop.
 */
export interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string }
export class OllamaError extends Error { constructor(message: string, public status = 0) { super(message); } }

let fetcher: typeof fetch = (...a) => fetch(...a);
export function setOllamaFetch(f: typeof fetch | null) { fetcher = f ?? ((...a) => fetch(...a)); }

const base = () => env.OLLAMA_URL.replace(/\/$/, '');

export async function ollamaModels(): Promise<string[]> {
  let res: Response;
  try { res = await fetcher(`${base()}/api/tags`, { signal: AbortSignal.timeout(4000) }); }
  catch { throw new OllamaError('Ollama is not running. Start the Ollama app on this computer.'); }
  if (!res.ok) throw new OllamaError(`Ollama returned an error (${res.status}).`, res.status);
  const j = (await res.json()) as { models?: Array<{ name: string }> };
  return (j.models ?? []).map((m) => m.name);
}

/** Picks the model: the user's choice, then OLLAMA_MODEL, then the first installed model. */
export async function pickModel(preferred: string | null | undefined): Promise<string> {
  const models = await ollamaModels();
  if (models.length === 0) throw new OllamaError('Ollama has no models yet. In a terminal run: ollama pull qwen2.5:3b');
  for (const m of [preferred, env.OLLAMA_MODEL]) if (m && models.includes(m)) return m;
  return models[0]!;
}

/** One non-streaming chat turn. With `schema`, Ollama constrains the reply to that JSON schema. */
export async function ollamaChat(model: string, messages: ChatMessage[], opts: { schema?: object; temperature?: number; timeoutMs?: number } = {}): Promise<string> {
  let res: Response;
  try {
    res = await fetcher(`${base()}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, stream: false, ...(opts.schema ? { format: opts.schema } : {}), options: { temperature: opts.temperature ?? 0.3 }, keep_alive: '10m' }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 120_000),
    });
  } catch (e) {
    throw new OllamaError((e as Error).name === 'TimeoutError' ? 'The local model took too long. Try again, or pick a smaller model.' : 'Ollama is not running. Start the Ollama app on this computer.');
  }
  if (!res.ok) throw new OllamaError(res.status === 404 ? `Ollama doesn't have the model "${model}". Pick another in Settings → Integrations.` : `Ollama returned an error (${res.status}).`, res.status);
  const j = (await res.json()) as { message?: { content?: string } };
  return j.message?.content ?? '';
}
