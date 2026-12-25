/* eslint-disable no-console -- a command-line measurement script */
/**
 * The same set of AI actions, before and after changes, against the lifeos_perf test database with a FAKE
 * Gemini (no cost, no network). Records: Gemini calls, characters sent/received, cache hits.
 *   DATABASE_URL=postgresql://lifeos:lifeos@localhost:5432/lifeos_perf npx tsx scripts/perf-gemini.ts <label>
 */
import fs from 'node:fs';
import request from 'supertest';

const url = process.env.DATABASE_URL ?? '';
if (!/\/lifeos_perf(\?|$)/.test(url)) { console.error('Refusing: use the lifeos_perf database.'); process.exit(1); }
process.env.SINGLE_USER_MODE = 'true';
process.env.GEMINI_API_KEY = 'fake-key-for-measurement';
process.env.TOKEN_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
process.env.LOG_LEVEL = 'silent';

const { createApp } = await import('../src/app');
const { setGeminiFetch } = await import('../src/services/gemini');
const { setOllamaFetch } = await import('../src/services/ollama');
const { prisma } = await import('../src/lib/prisma');
const owner = await prisma.user.findUniqueOrThrow({ where: { email: 'owner@lifeos.local' } });
await prisma.aiCache.deleteMany({ where: { userId: owner.id } });

let calls = 0, sentChars = 0, gotChars = 0;
const foodsFor = (q: string) => ({ foods: [{ name: q.slice(0, 40) || 'food', serving: '1 cup', calories: 250, proteinG: 10, carbsG: 30, fatG: 8, fibreG: 2, mealType: 'lunch', veg: true }] });
setOllamaFetch((async () => { throw new TypeError('ollama off'); }) as typeof fetch);
setGeminiFetch((async (_u: string | URL | Request, init?: RequestInit) => {
  calls++;
  const body = String(init?.body ?? '');
  sentChars += body.length;
  await new Promise((r) => setTimeout(r, 40));
  const b = JSON.parse(body);
  const text = JSON.stringify(b.contents?.[0]?.parts?.[0]?.text ?? '');
  // Answer in whatever shape was asked for (food list / meal estimate / plan / suggestions / batch).
  let answer: unknown;
  const sys = JSON.stringify(b.systemInstruction ?? '') + text;
  if (/BATCH/.test(sys)) {
    const ids = [...text.matchAll(/\\"id\\":\\"([^\\"]+)\\"/g)].map((m) => m[1]);
    answer = { items: ids.map((id) => ({ id, ...foodsFor(id) })) };
  } else if (/waterTip/.test(sys)) {
    const it = (n: string, k: number) => ({ name: n, quantity: '1 plate', calories: k, proteinG: 20, carbsG: 60, fatG: 10 });
    answer = { meals: [{ slot: 'BREAKFAST', time: '08:00', durationMin: 20, title: 'Idli', items: [it('Idli', 500)], why: 'x' }, { slot: 'LUNCH', time: '13:00', durationMin: 30, title: 'Rice', items: [it('Rice', 700)], why: 'x' }, { slot: 'DINNER', time: '20:00', durationMin: 30, title: 'Roti', items: [it('Roti', 500)], why: 'x' }], waterTip: 'Drink', note: 'Estimates' };
  } else if (/suggestions/.test(sys)) answer = { suggestions: [{ title: 'Walk', detail: 'After lunch' }] };
  else if (/foods/.test(sys)) answer = foodsFor(text.replace(/\W+/g, ' ').trim());
  else answer = { items: [{ name: 'Idli', quantity: '3', calories: 180, proteinG: 6, carbsG: 36, fatG: 1 }], note: 'Estimates' };
  const out = JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }], usageMetadata: { promptTokenCount: 0, candidatesTokenCount: 0 } });
  gotChars += JSON.stringify(answer).length;
  return new Response(out, { status: 200, headers: { 'Content-Type': 'application/json' } });
}) as typeof fetch);

const app = createApp({ singleUser: true });
const agent = request.agent(app);
const csrf = (await agent.get('/api/auth/csrf')).body.token as string;
const post = (path: string, body: object) => agent.post(path).set('x-csrf-token', csrf).set('X-Forwarded-For', '127.0.0.1').send(body);

const rows: Array<{ action: string; calls: number; status: string; sent: number }> = [];
let hits = 0, total = 0;
async function step(action: string, fn: () => Promise<Array<{ status: number; body: { cached?: boolean; source?: string } }>>) {
  const c0 = calls; const s0 = sentChars;
  const rs = await fn();
  for (const r of rs) { total++; if (r.body.cached || r.body.source === 'saved' || r.body.source === 'local' || r.body.source === 'static') hits++; }
  rows.push({ action, calls: calls - c0, sent: sentChars - s0, status: [...new Set(rs.map((r) => r.status))].join('/') });
}
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
await step('Search "masala dosa" (in static list)', async () => [await post('/api/nutrition/search', { q: 'masala dosa' })]);
await step('Search "dosai" (spelling variant of dosa)', async () => [await post('/api/nutrition/search', { q: 'dosai' })]);
await step('Search "kozhi varutha" (not in list)', async () => [await post('/api/nutrition/search', { q: 'kozhi varutha' })]);
await step('Repeat search " Kozhi  VARUTHA"', async () => [await post('/api/nutrition/search', { q: ' Kozhi  VARUTHA' })]);
await step('20 identical searches at once', async () => Promise.all(Array.from({ length: 20 }, () => post('/api/nutrition/search', { q: 'erachi olathiyathu' }))));
await step('10 different unknown foods within 100 ms', async () => Promise.all(Array.from({ length: 10 }, (_, i) => post('/api/nutrition/search', { q: `zqfood${'abcdefghij'[i]} curry` }))));
await step('Meal estimate "3 idli with sambar"', async () => [await post('/api/ai/meal-estimate', { text: '3 idli with sambar' })]);
await step('Same meal estimate again', async () => [await post('/api/ai/meal-estimate', { text: '3 idli with sambar' })]);
await step('Food plan for today', async () => [await post('/api/ai/food-plan', { date: today })]);
await step('Food plan for today again', async () => [await post('/api/ai/food-plan', { date: today })]);
await step('Health suggestions', async () => [await post('/api/ai/suggestions', { area: 'health' })]);
await step('Health suggestions again', async () => [await post('/api/ai/suggestions', { area: 'health' })]);

const label = process.argv[2] ?? 'run';
const summary = { label, calls, sentChars, gotChars, responses: total, cacheOrLocalAnswers: hits, hitRate: `${Math.round(((total - calls) / total) * 100)}%`, rows };
fs.mkdirSync('../../perf-results', { recursive: true });
fs.writeFileSync(`../../perf-results/gemini-${label}.json`, JSON.stringify(summary, null, 2));
console.log('| Action | Gemini calls | Characters sent | HTTP |'); console.log('|---|---|---|---|');
for (const r of rows) console.log(`| ${r.action} | ${r.calls} | ${r.sent} | ${r.status} |`);
console.log(`Total calls ${calls}; characters sent ${sentChars}, received ${gotChars}; responses ${total}; answered without their own Gemini call ${summary.hitRate}`);
await prisma.$disconnect();
process.exit(0);
