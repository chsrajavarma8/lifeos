import { beforeAll, describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { resetDb, signedInUser } from './helpers';

const app = createApp({ registerLimit: 1000 });
beforeAll(resetDb);
const today = () => DateTime.now().setZone('Asia/Kolkata').toISODate()!;
const ago = (n: number) => DateTime.now().setZone('Asia/Kolkata').minus({ days: n }).toISODate()!;

describe('water', () => {
  it('empty day is "no data", not zero; logs, summary, undo', async () => {
    const c = await signedInUser(app);
    const empty = (await c.get('/api/health/water/summary').expect(200)).body;
    expect(empty).toMatchObject({ hasData: false, consumedMl: 0, targetMl: null, percent: null });
    await c.patch('/api/settings/preferences', { waterTargetMl: 2000 });
    const a = (await c.post('/api/health/water', { amountMl: 250 }).expect(201)).body;
    await c.post('/api/health/water', { amountMl: 500 }).expect(201);
    const s = (await c.get('/api/health/water/summary').expect(200)).body;
    expect(s).toMatchObject({ hasData: true, consumedMl: 750, remainingMl: 1250, percent: 37.5, glasses: 3 });
    await c.del(`/api/health/water/${a.id}`).expect(204);
    expect((await c.get('/api/health/water/summary')).body.consumedMl).toBe(500);
  });

  it('files an 11:50 pm entry under the local day', async () => {
    const c = await signedInUser(app);
    // 23:50 IST on 10 March 2026 = 18:20 UTC
    const row = (await c.post('/api/health/water', { amountMl: 200, loggedAt: '2026-03-10T18:20:00Z' }).expect(201)).body;
    expect(row.date).toBe('2026-03-10');
    const next = (await c.post('/api/health/water', { amountMl: 200, loggedAt: '2026-03-10T18:40:00Z' }).expect(201)).body;
    expect(next.date).toBe('2026-03-11');
  });

  it('refuses future entries and bad amounts', async () => {
    const c = await signedInUser(app);
    await c.post('/api/health/water', { amountMl: 200, loggedAt: '2099-01-01T00:00:00Z' }).expect(400);
    await c.post('/api/health/water', { amountMl: 0 }).expect(400);
  });
});

describe('sleep', () => {
  it('computes duration across midnight and weekly stats', async () => {
    const c = await signedInUser(app);
    await c.patch('/api/settings/preferences', { sleepTargetMin: 480, sleepTime: '23:00' });
    const s = (await c.post('/api/health/sleep', { date: ago(1), bedtime: '23:30', wakeTime: '06:45', quality: 4 }).expect(201)).body;
    expect(s.durationMin).toBe(435);
    expect(s.date).toBe(ago(1));
    await c.post('/api/health/sleep', { date: ago(2), bedtime: '00:15', wakeTime: '07:00' }).expect(201);
    await c.post('/api/health/sleep', { date: ago(3), bedtime: '23:45', wakeTime: '07:15' }).expect(201);
    const st = (await c.get(`/api/health/sleep/stats?from=${ago(7)}&to=${today()}`).expect(200)).body;
    expect(st.nights).toBe(3);
    expect(st.avgBedtime).toBe('23:50');
    expect(st.suggestion).toMatch(/15 minutes earlier/);
    expect(st.entries.map((e: { bedtime: string }) => e.bedtime)).toEqual(['23:45', '00:15', '23:30']);
  });
});

describe('body, wellness, steps and walks', () => {
  it('BMI is hidden without age and shown for adults', async () => {
    const c = await signedInUser(app);
    await c.post('/api/health/body', { weightKg: 70 }).expect(201);
    await c.patch('/api/settings/profile', { heightCm: 175 });
    let o = (await c.get(`/api/health/overview?from=${today()}&to=${today()}`).expect(200)).body;
    expect(o.latest.bmi).toBeNull();
    expect(o.latest.bmiHiddenReason).toMatch(/age/);
    await c.patch('/api/settings/profile', { age: 16 });
    o = (await c.get(`/api/health/overview?from=${today()}&to=${today()}`)).body;
    expect(o.latest.bmi).toBeNull();
    await c.patch('/api/settings/profile', { age: 25 });
    o = (await c.get(`/api/health/overview?from=${today()}&to=${today()}`)).body;
    expect(o.latest.bmi).toBe(22.9);
  });

  it('blood pressure needs both numbers; at least one measurement', async () => {
    const c = await signedInUser(app);
    await c.post('/api/health/body', { systolic: 120 }).expect(400);
    await c.post('/api/health/body', {}).expect(400);
  });

  it('steps: daily total wins over sessions; days without data stay null', async () => {
    const c = await signedInUser(app);
    await c.post('/api/health/activities', { date: ago(1), durationMin: 30, steps: 3000, distanceKm: 2.2 }).expect(201);
    let o = (await c.get(`/api/health/overview?from=${ago(2)}&to=${ago(1)}`)).body;
    expect(o.days[0].steps).toBeNull();
    expect(o.days[0].waterMl).toBeNull();
    expect(o.days[1].steps).toBe(3000);
    await c.put('/api/health/steps', { date: ago(1), steps: 9000 }).expect(200);
    await c.put('/api/health/steps', { date: ago(1), steps: 9500 }).expect(200); // upsert, not duplicate
    o = (await c.get(`/api/health/overview?from=${ago(1)}&to=${ago(1)}`)).body;
    expect(o.days[0].steps).toBe(9500);
    expect(o.days[0].walkKm).toBe(2.2);
  });

  it('walk calories are estimated only when a weight exists', async () => {
    const c = await signedInUser(app);
    const w1 = (await c.post('/api/health/activities', { date: today(), durationMin: 60 }).expect(201)).body;
    expect(w1.caloriesEst).toBeNull();
    await c.post('/api/health/body', { weightKg: 60 });
    const w2 = (await c.post('/api/health/activities', { date: today(), durationMin: 60 }).expect(201)).body;
    expect(w2.caloriesEst).toBe(210);
  });

  it('CSV step import: preview, reject bad rows, then import', async () => {
    const c = await signedInUser(app);
    const bad = 'date,steps\n2026-01-01,5000\nnot-a-date,10\n';
    const preview = (await c.post('/api/health/steps/import', { csv: bad, dryRun: true }).expect(200)).body;
    expect(preview).toMatchObject({ total: 2, valid: 1 });
    expect(preview.errors[0]).toMatchObject({ line: 3 });
    await c.post('/api/health/steps/import', { csv: bad, dryRun: false }).expect(400);
    const good = 'Date,Steps,ActiveMinutes\n2026-01-01,5000,40\n2026-01-02,"7,000"\n';
    const p2 = (await c.post('/api/health/steps/import', { csv: good, dryRun: true })).body;
    expect(p2.errors).toHaveLength(1);
    await c.post('/api/health/steps/import', { csv: 'date,steps\n2026-01-01,5000\n2026-01-02,7000\n', dryRun: false }).expect(200);
    const rows = (await c.get('/api/health/steps?from=2026-01-01&to=2026-01-31')).body;
    expect(rows.map((r: { source: string }) => r.source)).toEqual(['import', 'import']);
  });

  it('exports CSV with only days that have data', async () => {
    const c = await signedInUser(app);
    await c.post('/api/health/water', { amountMl: 300 });
    const res = await c.get(`/api/health/export.csv?from=${ago(3)}&to=${today()}`).expect(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    const lines = res.text.trim().split('\r\n');
    expect(lines[0]).toMatch(/^date,waterMl/);
    expect(lines).toHaveLength(2);
  });
});

describe('habits', () => {
  it('ticks scheduled days, computes streaks, pauses without breaking streaks', async () => {
    const c = await signedInUser(app);
    const h = (await c.post('/api/habits', { name: 'Read', startDate: ago(5) }).expect(201)).body;
    for (const n of [5, 4, 3]) await c.put(`/api/habits/${h.id}/log`, { date: ago(n), completed: true }).expect(200);
    let rep = (await c.get('/api/habits/report').expect(200)).body.habits[0];
    // ago(2) and ago(1) missed -> current streak 0, longest 3
    expect(rep).toMatchObject({ current: 0, longest: 3, scheduledToday: true, doneToday: false });
    await c.put(`/api/habits/${h.id}/log`, { date: today(), completed: true }).expect(200);
    rep = (await c.get('/api/habits/report')).body.habits[0];
    expect(rep.current).toBe(1);
    await c.put(`/api/habits/${h.id}/log`, { date: today(), completed: false }).expect(200);

    await c.post(`/api/habits/${h.id}/pause`).expect(200);
    rep = (await c.get('/api/habits/report')).body.habits[0];
    expect(rep.scheduledToday).toBe(false);
    await c.put(`/api/habits/${h.id}/log`, { date: today(), completed: true }).expect(400);
    await c.post(`/api/habits/${h.id}/resume`).expect(200);
    await c.put(`/api/habits/${h.id}/log`, { date: today(), completed: true }).expect(200);
  });

  it('refuses unscheduled and future days', async () => {
    const c = await signedInUser(app);
    const wd = DateTime.now().setZone('Asia/Kolkata').weekday;
    const other = wd === 7 ? 1 : wd + 1;
    const h = (await c.post('/api/habits', { name: 'Gym', daysOfWeek: [other], startDate: ago(10) }).expect(201)).body;
    await c.put(`/api/habits/${h.id}/log`, { date: today(), completed: true }).expect(400);
    await c.put(`/api/habits/${h.id}/log`, { date: DateTime.now().plus({ days: 3 }).toISODate(), completed: true }).expect(400);
    await c.post('/api/habits', { name: 'X', daysOfWeek: [] }).expect(400);
  });

  it('deletes a habit with its logs', async () => {
    const c = await signedInUser(app);
    const h = (await c.post('/api/habits', { name: 'Temp' }).expect(201)).body;
    await c.put(`/api/habits/${h.id}/log`, { date: today(), completed: true });
    await c.del(`/api/habits/${h.id}`).expect(204);
    expect(await prisma.habitLog.count({ where: { habitId: h.id } })).toBe(0);
  });
});
