import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { createApp } from '../src/app';
import { setGeminiFetch } from '../src/services/gemini';
import { setOllamaFetch } from '../src/services/ollama';
import { aiMemory } from '../src/services/aiCache';
import { resetDb, signedInUser } from './helpers';

const app = createApp({ registerLimit: 1000 });
beforeAll(resetDb);
afterEach(() => { setGeminiFetch(null); setOllamaFetch(null); });
const today = () => DateTime.now().setZone('Asia/Kolkata').toISODate()!;
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

async function geminiUser() {
  const c = await signedInUser(app);
  await c.put('/api/integrations/gemini', { apiKey: 'AIzaSy-test-key-1234' }).expect(200);
  await c.post('/api/ai/consent', { allow: true }).expect(200);
  return c;
}
/** A fake Gemini that counts calls (optionally slow, to test concurrent requests). */
function fakeGemini(answer: unknown, delayMs = 0) {
  const calls: Array<{ maxOutputTokens: number }> = [];
  setGeminiFetch((async (_u: string | URL | Request, init?: RequestInit) => {
    calls.push(JSON.parse(String(init?.body)).generationConfig);
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    return json({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] });
  }) as typeof fetch);
  return calls;
}
const kozhi = { foods: [{ name: 'Kozhi varutha curry', serving: '1 cup', calories: 320, proteinG: 26, carbsG: 8, fatG: 20, fibreG: 2, mealType: 'lunch', veg: false }] };

describe('food search: static list → saved → Gemini', () => {
  it('finds static foods with no Gemini call', async () => {
    const c = await geminiUser();
    const calls = fakeGemini(kozhi);
    const r = (await c.post('/api/nutrition/search', { q: '  MASALA   Dosa ' }).expect(200)).body;
    expect(r.query).toBe('masala dosa');
    expect(r.static[0]).toMatchObject({ id: 'si-masala-dosa' });
    expect(r.source).toBe('local');
    expect(calls).toHaveLength(0);
  });

  it('asks Gemini once on submit, then never again for the same search (memory, then database)', async () => {
    const c = await geminiUser();
    const calls = fakeGemini(kozhi);
    const first = (await c.post('/api/nutrition/search', { q: 'Kozhi Varutha' }).expect(200)).body;
    expect(first).toMatchObject({ source: 'gemini', ai: [{ name: 'Kozhi varutha curry', calories: 320 }] });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.maxOutputTokens).toBeLessThanOrEqual(1024);
    // Same words, different case and spaces: the saved answer, no call.
    expect((await c.post('/api/nutrition/search', { q: ' kozhi   VARUTHA' }).expect(200)).body.saved[0]).toMatchObject({ name: 'Kozhi varutha curry' });
    // "Ask Gemini for more" with an empty memory cache: still served from the database.
    aiMemory.clear();
    expect((await c.post('/api/nutrition/search', { q: 'kozhi varutha', more: true }).expect(200)).body).toMatchObject({ source: 'saved', cached: true });
    expect(calls).toHaveLength(1);
  });

  it('identical searches at the same moment share one Gemini call', async () => {
    const c = await geminiUser();
    const calls = fakeGemini({ foods: [{ ...kozhi.foods[0], name: 'Erachi olathiyathu' }] }, 150);
    const rs = await Promise.all([1, 2, 3].map(() => c.post('/api/nutrition/search', { q: 'erachi olathiyathu' }).expect(200)));
    expect(rs.map((r) => r.body.ai[0]?.name)).toEqual(['Erachi olathiyathu', 'Erachi olathiyathu', 'Erachi olathiyathu']);
    expect(calls).toHaveLength(1);
  });

  it('on a Gemini failure or quota limit: one call, no retry, local results with a clear message', async () => {
    const c = await geminiUser();
    let calls = 0;
    setGeminiFetch((async () => { calls++; return json({ error: { message: 'quota' } }, 429); }) as typeof fetch);
    // On the laptop the free local model is tried next; here it is off too.
    setOllamaFetch((async () => { throw new TypeError('fetch failed'); }) as typeof fetch);
    const r = (await c.post('/api/nutrition/search', { q: 'zzqx unknown dish' }).expect(200)).body;
    expect(r).toMatchObject({ ai: [], source: 'local', message: expect.stringMatching(/Showing results from the food list/) });
    expect(calls).toBe(1);
    // A meal description falls back to the static list for the parts it knows.
    const m = (await c.post('/api/ai/meal-estimate', { text: '2 idli and sambar' }).expect(200)).body;
    expect(m).toMatchObject({ provider: 'static', items: [{ name: 'Idli' }, { name: expect.stringMatching(/Sambar/) }] });
    expect(calls).toBe(2);
  });

  it('users never see each other’s saved answers', async () => {
    const a = await geminiUser();
    fakeGemini({ foods: [{ ...kozhi.foods[0], name: 'Private dish' }] });
    await a.post('/api/nutrition/search', { q: 'private dish' }).expect(200);
    const b = await geminiUser();
    const calls = fakeGemini({ foods: [{ ...kozhi.foods[0], name: 'Private dish (b)' }] });
    const r = (await b.post('/api/nutrition/search', { q: 'private dish' }).expect(200)).body;
    expect(r.saved).toEqual([]);
    expect(r.ai[0].name).toBe('Private dish (b)');
    expect(calls).toHaveLength(1);
  });
});

describe('Food diary', () => {
  it('adding a static food saves it in the Food section (not the calendar) with the list’s values', async () => {
    const c = await signedInUser(app);
    const day = (await c.post('/api/nutrition/items', { date: today(), slot: 'LUNCH', servings: 2, staticFoodId: 'si-curd-rice', custom: undefined }).expect(201)).body;
    const lunch = day.slots.find((s: { slot: string }) => s.slot === 'LUNCH');
    expect(lunch.items[0]).toMatchObject({ staticFoodId: 'si-curd-rice', servings: 2, name: expect.stringMatching(/^Curd rice/) });
    expect(day.totals.calories).toBeGreaterThan(0);
    expect((await c.get(`/api/calendar/events?from=${today()}&to=${today()}`)).body).toEqual([]);
    // Edit and delete return the updated day straight away.
    const edited = (await c.patch(`/api/nutrition/items/${lunch.items[0].id}`, { servings: 1 }).expect(200)).body;
    expect(edited.totals.calories).toBeCloseTo(day.totals.calories / 2, 0);
    const gone = (await c.del(`/api/nutrition/items/${lunch.items[0].id}`).expect(200)).body;
    expect(gone.totals).toBeNull();
    await c.post('/api/nutrition/items', { date: today(), slot: 'LUNCH', servings: 1, staticFoodId: 'si-not-a-food' }).expect(400);
    await c.post('/api/nutrition/items', { date: today(), slot: 'LUNCH', servings: 1, staticFoodId: 'si-idli', custom: { name: 'x', calories: 1, proteinG: 0, carbsG: 0, fatG: 0, fibreG: 0 } }).expect(400);
  });

  it('weekly planner, groceries and USDA are gone', async () => {
    const c = await signedInUser(app);
    await c.get('/api/nutrition/plan').expect(404);
    await c.get('/api/nutrition/groceries').expect(404);
    await c.get('/api/nutrition/usda/search?q=rice').expect(404);
    await c.get('/api/health/export.csv').expect(404);
  });
});
