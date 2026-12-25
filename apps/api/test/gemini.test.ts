import { afterEach, describe, expect, it } from 'vitest';
import { GeminiError, geminiGenerate, geminiStats, setGeminiFetch, thinkingConfigFor } from '../src/services/gemini';

const reply = (body: object) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
afterEach(() => setGeminiFetch(null as unknown as typeof fetch));

describe('Gemini request', () => {
  it('asks for little thinking, in the form each model family takes', () => {
    expect(thinkingConfigFor('gemini-3.6-flash')).toEqual({ thinkingLevel: 'low' });
    expect(thinkingConfigFor('models/gemini-3-pro-preview')).toEqual({ thinkingLevel: 'low' });
    expect(thinkingConfigFor('gemini-2.5-flash')).toEqual({ thinkingBudget: 0 });
    expect(thinkingConfigFor('gemini-2.5-flash-lite')).toBeUndefined();
    expect(thinkingConfigFor('gemini-2.0-flash')).toBeUndefined();
  });

  it('sends thinkingLevel low, and retries ONCE with double room when the answer is cut off', async () => {
    const sent: Array<{ maxOutputTokens: number; thinkingConfig?: unknown }> = [];
    setGeminiFetch((async (_u: string | URL | Request, init?: RequestInit) => {
      const g = JSON.parse(String(init?.body)).generationConfig;
      sent.push(g);
      return sent.length === 1
        ? reply({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{"a":' }] } }] })
        : reply({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"a":1}' }] } }] });
    }) as typeof fetch);
    const c0 = geminiStats.calls;
    expect(await geminiGenerate('k', 'gemini-3.6-flash', 'task', 'input', { json: true, maxOutputTokens: 4096 })).toBe('{"a":1}');
    expect(sent.map((g) => g.maxOutputTokens)).toEqual([4096, 8192]);
    expect(sent[0]!.thinkingConfig).toEqual({ thinkingLevel: 'low' });
    expect(geminiStats.calls - c0).toBe(2);
  });

  it('gives up after the one retry (no loop)', async () => {
    let n = 0;
    setGeminiFetch((async () => { n++; return reply({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '' }] } }] }); }) as typeof fetch);
    await expect(geminiGenerate('k', 'gemini-3.6-flash', 't', 'i', { maxOutputTokens: 2048 })).rejects.toBeInstanceOf(GeminiError);
    expect(n).toBe(2);
  });

  it('does not retry other errors', async () => {
    let n = 0;
    setGeminiFetch((async () => { n++; return new Response('{}', { status: 400 }); }) as typeof fetch);
    await expect(geminiGenerate('k', 'gemini-3.6-flash', 't', 'i')).rejects.toBeInstanceOf(GeminiError);
    expect(n).toBe(1);
  });
});
