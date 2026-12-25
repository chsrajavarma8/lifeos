/* global window, PopStateEvent -- used only inside page.evaluate (runs in the browser) */
// Loads each main page on the measurement stack (scripts/perf-serve.mjs) and records: requests, API
// requests, slowest request, SQL queries (server counter), then a second load in the same tab.
// Usage: node scripts/perf-measure.mjs [label]   → prints a table and writes perf-results/<label>.json
import fs from 'node:fs';
import { chromium } from '@playwright/test';

const BASE = 'http://localhost:5176';
const PAGES = [['Dashboard', '/'], ['Food: today', '/nutrition'], ['Food: list', '/nutrition?tab=list'], ['Activities (habits)', '/habits'], ['Water (health)', '/health'], ['Calendar', '/calendar']];
const queries = async () => (await (await fetch('http://127.0.0.1:4200/__perf/queries')).json()).queries;

async function load(page, path) {
  const reqs = [];
  const onDone = (r) => { const t = r.timing(); reqs.push({ url: r.url(), ms: Math.round(t.responseEnd >= 0 ? t.responseEnd : 0) }); };
  page.on('requestfinished', onDone);
  const q0 = await queries();
  await page.goto(BASE + path, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200); // let background refreshes settle
  const q1 = await queries();
  page.off('requestfinished', onDone);
  const api = reqs.filter((r) => new URL(r.url).pathname.startsWith('/api/'));
  const slow = [...reqs].sort((a, b) => b.ms - a.ms)[0];
  return { requests: reqs.length, apiRequests: api.length, apiPaths: api.map((r) => new URL(r.url).pathname + new URL(r.url).search), slowest: slow ? `${slow.ms} ms ${new URL(slow.url).pathname}` : '-', sqlQueries: q1 - q0 };
}

const label = process.argv[2] ?? 'run';
const browser = await chromium.launch();
const out = [];
for (const [name, path] of PAGES) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const first = await load(page, path);
  // Second visit in the same tab via the app's own navigation (client cache kept): go to dashboard, then back.
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  const second = await (async () => {
    const reqs = []; const on = (r) => reqs.push(new URL(r.url()).pathname + new URL(r.url()).search);
    page.on('requestfinished', on); const q0 = await queries();
    await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path);
    await page.waitForTimeout(1500); const q1 = await queries(); page.off('requestfinished', on);
    return { apiRequests: reqs.filter((u) => u.startsWith('/api/')).length, apiPaths: reqs.filter((u) => u.startsWith('/api/')), sqlQueries: q1 - q0 };
  })();
  out.push({ name, path, first, second });
  await ctx.close();
}
await browser.close();
fs.mkdirSync('perf-results', { recursive: true });
fs.writeFileSync(`perf-results/${label}.json`, JSON.stringify(out, null, 2));
console.log(`| Page | Requests | API requests | Slowest request | SQL queries | Revisit: API requests | Revisit: SQL |`);
console.log(`|---|---|---|---|---|---|---|`);
for (const r of out) console.log(`| ${r.name} | ${r.first.requests} | ${r.first.apiRequests} | ${r.first.slowest} | ${r.first.sqlQueries} | ${r.second.apiRequests} | ${r.second.sqlQueries} |`);
for (const r of out) console.log(`${r.name}: ${r.first.apiPaths.join(', ')}  || revisit: ${r.second.apiPaths.join(', ')}`);
