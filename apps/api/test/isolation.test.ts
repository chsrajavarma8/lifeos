import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { resetDb, signedInUser } from './helpers';

const app = createApp({ registerLimit: 1000 });
beforeAll(resetDb);

/** Every user-owned resource: user B must not read, list, change or delete user A's rows. */
const RESOURCES: Array<{ path: string; body: object; patch: object; listQuery?: string }> = [
  { path: '/api/tasks', body: { title: 'A task', date: '2027-01-05' }, patch: { title: 'hacked' }, listQuery: '?from=2027-01-01&to=2027-12-31' },
  { path: '/api/important-dates', body: { title: 'A date', date: '2027-01-05' }, patch: { title: 'hacked' } },
  { path: '/api/health/water', body: { amountMl: 250 }, patch: { amountMl: 999 } },
  { path: '/api/health/sleep', body: { date: '2026-01-05', bedtime: '23:00', wakeTime: '07:00' }, patch: { notes: 'hacked' } },
  { path: '/api/health/body', body: { weightKg: 70 }, patch: { notes: 'hacked' } },
  { path: '/api/health/wellness', body: { mood: 3 }, patch: { notes: 'hacked' } },
  { path: '/api/health/activities', body: { date: '2026-01-05', durationMin: 20 }, patch: { notes: 'hacked' } },
  { path: '/api/habits', body: { name: 'Mine' }, patch: { name: 'hacked' } },
  { path: '/api/fitness/routines', body: { name: 'Mine' }, patch: { name: 'hacked' } },
  { path: '/api/fitness/workouts', body: { date: '2026-01-05', title: 'Mine' }, patch: { title: 'hacked' } },
];
export { RESOURCES };

describe('cross-user isolation', () => {
  for (const r of RESOURCES) {
    it(`${r.path}: other users cannot read, list, change or delete`, async () => {
      const a = await signedInUser(app);
      const b = await signedInUser(app);
      const row = (await a.post(r.path, r.body).expect(201)).body;
      await b.get(`${r.path}/${row.id}`).expect(404);
      await b.patch(`${r.path}/${row.id}`, r.patch).expect(404);
      await b.del(`${r.path}/${row.id}`).expect(404);
      const list = (await b.get(`${r.path}${r.listQuery ?? ''}`).expect(200)).body as Array<{ id: string }>;
      expect(list.map((x) => x.id)).not.toContain(row.id);
      const still = (await a.get(`${r.path}/${row.id}`).expect(200)).body;
      expect(JSON.stringify(still)).not.toContain('hacked');
    });
  }

  it('calendar events, blocks and proposals are private', async () => {
    const a = await signedInUser(app);
    const b = await signedInUser(app);
    const ev = (await a.post('/api/calendar/events', { title: 'Private', date: '2027-02-01', startTime: '10:00', endTime: '11:00' }).expect(201)).body;
    await b.patch(`/api/calendar/events/${ev.id}`, { title: 'x' }).expect(404);
    await b.del(`/api/calendar/events/${ev.id}`).expect(404);
    const occ = (await b.get('/api/calendar/events?from=2027-02-01&to=2027-02-01')).body;
    expect(occ).toHaveLength(0);
    const blk = (await a.post('/api/plans/blocks', { date: '2027-02-01', startTime: '15:00', durationMin: 30, kind: 'STUDY', title: 'S' }).expect(201)).body;
    await b.patch(`/api/plans/blocks/${blk.id}`, { startTime: '16:00' }).expect(404);
    await b.del(`/api/plans/blocks/${blk.id}`).expect(404);
    const p = (await a.post('/api/plans/propose', { kind: 'DAY', date: '2027-02-02' }).expect(201)).body;
    await b.get(`/api/plans/proposals/${p.id}`).expect(404);
    await b.post(`/api/plans/proposals/${p.id}/approve`).expect(404);
  });

  it('cannot link a record to another user\'s goal', async () => {
    const a = await signedInUser(app);
    const b = await signedInUser(app);
    await a.post('/api/onboarding/finish', { createGoals: [{ category: 'PERSONAL', title: 'G' }] }).expect(200);
    const goals = await import('../src/lib/prisma').then(({ prisma }) => prisma.goal.findMany({ where: { title: 'G' } }));
    const res = await b.post('/api/tasks', { title: 'T', goalId: goals[0]!.id }).expect(400);
    expect(res.body.error.details.fields.goalId).toBe('Not found');
  });
});
