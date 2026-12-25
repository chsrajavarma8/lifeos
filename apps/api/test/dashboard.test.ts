import { beforeAll, describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { createApp } from '../src/app';
import { resetDb, signedInUser } from './helpers';

const app = createApp({ registerLimit: 1000 });
beforeAll(resetDb);
const today = () => DateTime.now().setZone('Asia/Kolkata').toISODate()!;

describe('dashboard', () => {
  it('new account: every score and value is null (no data), never 0', async () => {
    const c = await signedInUser(app);
    const d = (await c.get('/api/dashboard').expect(200)).body;
    expect(d.scores).toEqual({ health: null, productivity: null, habits: null, fitness: null, daily: null });
    expect(d.water.hasData).toBe(false);
    expect(d.sleep).toBeUndefined();
    expect(d.reading).toBeNull();
    expect(d.mood).toEqual({ mood: null, energy: null });
    expect(d.activity.steps).toBeNull();
    expect(d.nutrition.totals).toBeNull();
    expect(d.agenda).toEqual([]);
    expect(d.week).toHaveLength(7);
  });

  it('scores come from real records', async () => {
    const c = await signedInUser(app);
    await c.patch('/api/settings/preferences', { waterTargetMl: 2000, stepsTarget: 10000 }).expect(200);
    await c.post('/api/health/water', { amountMl: 1000 }).expect(201);
    await c.put('/api/health/steps', { date: today(), steps: 5000 }).expect(200);
    const t1 = (await c.post('/api/tasks', { title: 'A', date: today() }).expect(201)).body;
    await c.post('/api/tasks', { title: 'B', date: today() }).expect(201);
    await c.patch(`/api/tasks/${t1.id}`, { status: 'COMPLETED' }).expect(200);
    const h = (await c.post('/api/habits', { name: 'Read' }).expect(201)).body;
    await c.put(`/api/habits/${h.id}/log`, { date: today(), completed: true }).expect(200);
    await c.post('/api/calendar/events', { title: 'Lecture', date: today(), startTime: '09:00', endTime: '10:00' }).expect(201);
    const d = (await c.get('/api/dashboard').expect(200)).body;
    expect(d.scores).toMatchObject({ health: 50, productivity: 50, habits: 100, fitness: 50 });
    expect(d.scores.daily).toBe(62.5);
    expect(d.tasks).toMatchObject({ total: 2, done: 1 });
    expect(d.habits).toEqual([{ id: h.id, name: 'Read', doneToday: true, current: 1 }]);
    expect(d.agenda.map((a: { title: string }) => a.title)).toContain('Lecture');
  });

  it('week follows the Sunday week start by default', async () => {
    const c = await signedInUser(app);
    const d = (await c.get('/api/dashboard?date=2026-12-25').expect(200)).body;
    expect(d.week[0].date).toBe('2026-12-20');
    await c.patch('/api/settings/preferences', { weekStart: 1 }).expect(200);
    const d2 = (await c.get('/api/dashboard?date=2026-12-25').expect(200)).body;
    expect(d2.week[0].date).toBe('2026-12-21');
  });
});
