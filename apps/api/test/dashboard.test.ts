import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { addDays } from '@lifeos/shared';
import { createApp } from '../src/app';
import { setWeatherFetch, weatherStats } from '../src/services/weather';
import { resetDb, signedInUser } from './helpers';

const app = createApp({ registerLimit: 1000 });
beforeAll(resetDb);
afterEach(() => setWeatherFetch(null));
const today = () => DateTime.now().setZone('Asia/Kolkata').toISODate()!;
const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'Content-Type': 'application/json' } });
const forecast = () => json({ timezone: 'Asia/Kolkata', current: { time: '2026-12-25T15:45', temperature_2m: 26.8, relative_humidity_2m: 54, apparent_temperature: 27.6, weather_code: 0, wind_speed_10m: 10.8, is_day: 1 },
  daily: { time: ['2026-12-25'], temperature_2m_max: [27.8], temperature_2m_min: [18.9], weather_code: [2], precipitation_probability_max: [5], sunrise: ['2026-12-25T06:20'], sunset: ['2026-12-25T17:25'] } });

describe('dashboard (one call)', () => {
  it('new account: no data shows as empty, never invented', async () => {
    const c = await signedInUser(app);
    setWeatherFetch((async () => { throw new Error('offline'); }) as typeof fetch);
    const d = (await c.get('/api/dashboard').expect(200)).body;
    expect(d.food).toMatchObject({ slots: [], totals: null });
    expect(d.water).toMatchObject({ hasData: false, consumedMl: 0 });
    expect(d.checklist).toEqual([]);
    expect(d.reading).toBeNull();
    expect(d.weather).toHaveProperty('error'); // source unreachable and nothing cached: a message, no made-up weather
    for (const gone of ['scores', 'agenda', 'week', 'mood', 'activity', 'heatmap']) expect(d).not.toHaveProperty(gone);
    // Steps, walking, to-do and health cards: empty means null/[] — never a made-up 0.
    expect(d.tasks).toEqual([]);
    expect(d.timetable).toEqual([]);
    expect(d.streak).toMatchObject({ before: 0, longest: 0, todayDone: false, activities: [] });
    expect(d.streak.last7).toHaveLength(7);
    expect(d.steps.today).toBeNull();
    expect(d.steps.week).toHaveLength(7);
    expect(d.steps.week.every((x: { steps: number | null }) => x.steps === null)).toBe(true);
    expect(d.walking.sessions).toEqual([]);
    expect(d.health.weightKg).toBeNull();
    expect(d.health.bmi).toBeNull();
  });

  it('has today’s food, water, checklist and reading; served from cache until something changes', async () => {
    const c = await signedInUser(app);
    const walk = (await c.post('/api/habits', { name: 'Walking' }).expect(201)).body;
    const read = (await c.post('/api/habits', { name: 'Read 5 pages', targetCount: 5 }).expect(201)).body;
    await c.post('/api/nutrition/items', { date: today(), slot: 'BREAKFAST', servings: 1, staticFoodId: 'si-idli' }).expect(201);
    const first = await c.get('/api/dashboard').expect(200);
    expect(first.headers['x-cache']).toBe('miss');
    expect(first.body.food.slots[0]).toMatchObject({ slot: 'BREAKFAST', items: [{ name: expect.stringMatching(/^Idli/) }] });
    expect(first.body.checklist).toEqual([{ id: walk.id, name: 'Walking', icon: null, done: false }]);
    expect(first.body.reading).toEqual({ id: read.id, name: 'Read 5 pages', target: 5, pages: 0 });
    expect((await c.get('/api/dashboard').expect(200)).headers['x-cache']).toBe('hit');
    // A change clears only this user's cache.
    const other = await signedInUser(app);
    await other.get('/api/dashboard').expect(200);
    await c.post('/api/today/save', { date: today(), waterMl: 500, habits: [{ id: walk.id, done: true }] }).expect(200);
    expect((await other.get('/api/dashboard').expect(200)).headers['x-cache']).toBe('hit');
    const after = await c.get('/api/dashboard').expect(200);
    expect(after.headers['x-cache']).toBe('miss');
    expect(after.body.water).toMatchObject({ hasData: true, consumedMl: 500 });
    expect(after.body.checklist[0].done).toBe(true);
    // The other user never sees it.
    expect((await other.get('/api/dashboard').expect(200)).body.checklist).toEqual([]);
  });

  it('weather is fetched at most once per 4 hours per place, and a failed refresh keeps the last forecast', async () => {
    const c = await signedInUser(app);
    let fail = false;
    setWeatherFetch((async (u: string | URL | Request) => {
      if (String(u).includes('geocoding')) return json({ results: [{ name: 'Guntur', latitude: 16.3, longitude: 80.44 }] });
      if (fail) throw new Error('offline');
      return forecast();
    }) as typeof fetch);
    await c.patch('/api/settings/preferences', { weatherCity: 'Guntur' }).expect(200);
    const [a, b] = await Promise.all([c.get('/api/dashboard/weather').expect(200), c.get('/api/dashboard/weather').expect(200)]);
    expect(a.body.city).toBe('Guntur'); expect(b.body.city).toBe('Guntur');
    for (let i = 0; i < 3; i++) await c.get('/api/dashboard/weather').expect(200);
    expect(weatherStats.calls).toBe(1);
    // Four hours later the source is down: the last forecast is still shown.
    const realNow = Date.now;
    Date.now = () => realNow() + 4 * 3600_000 + 1000;
    try {
      fail = true;
      const w = (await c.get('/api/dashboard/weather').expect(200)).body;
      expect(w).toMatchObject({ city: 'Guntur', stale: true, current: { temperature: 27 } });
      expect(weatherStats.calls).toBe(2);
    } finally { Date.now = realNow; }
  });
});

describe('batched save (POST /api/today/save)', () => {
  it('saves final states in one request: water total, checklist, reading pages', async () => {
    const c = await signedInUser(app);
    const yoga = (await c.post('/api/habits', { name: 'Yoga' }).expect(201)).body;
    const read = (await c.post('/api/habits', { name: 'Read 5 pages', targetCount: 5 }).expect(201)).body;
    const r = (await c.post('/api/today/save', { date: today(), waterMl: 750, habits: [{ id: yoga.id, done: true }, { id: read.id, count: 5 }] }).expect(200)).body;
    expect(r).toMatchObject({ waterMl: 750, habits: [{ id: yoga.id, done: true }, { id: read.id, done: true, count: 5 }] });
    // Lower total: water is taken back from the newest entries; never below zero.
    await c.post('/api/today/save', { date: today(), waterMl: 250, habits: [{ id: yoga.id, done: false }] }).expect(200);
    expect((await c.get(`/api/health/water/summary?date=${today()}`)).body.consumedMl).toBe(250);
    await c.post('/api/today/save', { date: today(), waterMl: -250 }).expect(400);
    await c.post('/api/today/save', { date: today(), waterMl: 0 }).expect(200);
    expect((await c.get(`/api/health/water/summary?date=${today()}`)).body).toMatchObject({ hasData: false, consumedMl: 0 });
    const d = (await c.get('/api/dashboard').expect(200)).body;
    expect(d.checklist.find((h: { id: string }) => h.id === yoga.id).done).toBe(false);
    expect(d.reading.pages).toBe(5);
  });

  it('refuses other people’s items and future days', async () => {
    const c = await signedInUser(app);
    const other = await signedInUser(app);
    const theirs = (await other.post('/api/habits', { name: 'Theirs' }).expect(201)).body;
    await c.post('/api/today/save', { date: today(), habits: [{ id: theirs.id, done: true }] }).expect(400);
    const tomorrow = DateTime.fromISO(today()).plus({ days: 1 }).toISODate()!;
    await c.post('/api/today/save', { date: tomorrow, waterMl: 250 }).expect(400);
    expect((await other.get('/api/dashboard')).body.checklist[0].done).toBe(false);
  });

  it('streak: days in a row with an activity done; today does not break it; each activity has its own', async () => {
    const c = await signedInUser(app);
    const h = (await c.post('/api/habits', { name: 'Walk', startDate: addDays(today(), -10) }).expect(201)).body as { id: string };
    for (const d of [-8, -4, -3, -2, -1]) await c.put(`/api/habits/${h.id}/log`, { date: addDays(today(), d), completed: true }).expect(200);
    let s = (await c.get('/api/dashboard').expect(200)).body.streak;
    expect(s).toMatchObject({ before: 4, longest: 4, todayDone: false, activities: [{ name: 'Walk', before: 4 }] });
    expect(s.last7.map((x: { done: boolean }) => x.done)).toEqual([false, false, true, true, true, true, false]);
    await c.put(`/api/habits/${h.id}/log`, { date: today(), completed: true }).expect(200);
    s = (await c.get('/api/dashboard').expect(200)).body.streak;
    expect(s).toMatchObject({ before: 4, longest: 5, todayDone: true });
  });
});
