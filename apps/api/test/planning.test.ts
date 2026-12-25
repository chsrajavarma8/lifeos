import { beforeAll, describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { resetDb, signedInUser } from './helpers';

const app = createApp({ registerLimit: 1000 });
beforeAll(resetDb);
/** A Monday at least a month ahead, so tests never depend on today's clock. */
const future = DateTime.now().setZone('Asia/Kolkata').plus({ days: 35 }).startOf('week').toISODate()!;
const plus = (d: string, n: number) => DateTime.fromISO(d).plus({ days: n }).toISODate()!;

async function setupUser() {
  const c = await signedInUser(app);
  await c.patch('/api/settings/preferences', { wakeTime: '07:00', sleepTime: '23:00', mealTimes: { breakfast: '08:00', lunch: '13:00', dinner: '20:00' } }).expect(200);
  return c;
}

describe('tasks', () => {
  it('creates, lists by date, completes and keeps at most one task per top-priority slot', async () => {
    const c = await setupUser();
    const a = (await c.post('/api/tasks', { title: 'Write report', date: future, topRank: 1, estimateMin: 60 }).expect(201)).body;
    const b = (await c.post('/api/tasks', { title: 'Call bank', date: future, topRank: 1 }).expect(201)).body;
    const list = (await c.get(`/api/tasks?from=${future}&to=${future}`).expect(200)).body;
    expect(list.map((t: { id: string; topRank: number | null }) => [t.id, t.topRank])).toEqual(expect.arrayContaining([[b.id, 1], [a.id, null]]));
    const done = (await c.patch(`/api/tasks/${a.id}`, { status: 'COMPLETED' }).expect(200)).body;
    expect(done.completedAt).not.toBeNull();
    expect(done.date).toBe(future);
    const undone = (await c.patch(`/api/tasks/${a.id}`, { status: 'IN_PROGRESS' }).expect(200)).body;
    expect(undone.completedAt).toBeNull();
  });

  it('validates input', async () => {
    const c = await setupUser();
    const r = await c.post('/api/tasks', { title: '', date: '2027-02-30' }).expect(400);
    expect(Object.keys(r.body.error.details.fields)).toEqual(expect.arrayContaining(['title', 'date']));
  });
});

describe('calendar', () => {
  it('stores timed, cross-midnight, all-day and recurring local events', async () => {
    const c = await setupUser();
    await c.post('/api/calendar/events', { title: 'Lab', date: future, startTime: '10:00', endTime: '12:00', category: 'COLLEGE' }).expect(201);
    const late = (await c.post('/api/calendar/events', { title: 'Night shift', date: future, startTime: '22:00', endTime: '02:00' }).expect(201)).body;
    expect(new Date(late.endAt).getTime() - new Date(late.startAt).getTime()).toBe(4 * 3600_000);
    await c.post('/api/calendar/events', { title: 'Fest', date: future, endDate: plus(future, 1), allDay: true }).expect(201);
    await c.post('/api/calendar/events', { title: 'Standup', date: future, startTime: '09:00', endTime: '09:15', recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=MO,WE'] }).expect(201);
    const occ = (await c.get(`/api/calendar/events?from=${future}&to=${plus(future, 9)}`).expect(200)).body as Array<{ title: string; date: string; allDay: boolean }>;
    expect(occ.filter((o) => o.title === 'Standup').map((o) => o.date)).toEqual([future, plus(future, 2), plus(future, 7), plus(future, 9)]);
    const fest = occ.find((o) => o.title === 'Fest')!;
    expect(fest.allDay).toBe(true);
    expect(occ.find((o) => o.title === 'Lab')!.date).toBe(future);
  });

  it('repeats yearly important dates and returns year markers', async () => {
    const c = await setupUser();
    await c.post('/api/important-dates', { title: 'Amma birthday', date: '1970-03-14', kind: 'BIRTHDAY', recursYearly: true }).expect(201);
    const y = (await c.get('/api/calendar/year?year=2027').expect(200)).body;
    expect(y.markers).toContainEqual({ date: '2027-03-14', kind: 'birthday', title: 'Amma birthday' });
  });

  it('refuses to edit Google events locally', async () => {
    const c = await setupUser();
    const user = await prisma.user.findUniqueOrThrow({ where: { email: c.email } });
    const ev = await prisma.calendarEvent.create({ data: { userId: user.id, title: 'From Google', startAt: new Date(), endAt: new Date(Date.now() + 3600_000), source: 'google' } });
    await c.patch(`/api/calendar/events/${ev.id}`, { title: 'x' }).expect(403);
    await c.del(`/api/calendar/events/${ev.id}`).expect(403);
  });
});

describe('plan proposals', () => {
  it('nothing is active until approved; approve activates; blocks never overlap', async () => {
    const c = await setupUser();
    await c.post('/api/calendar/events', { title: 'Classes', date: future, startTime: '09:00', endTime: '12:00' }).expect(201);
    await c.post('/api/tasks', { title: 'Study chapter 3', date: future, estimateMin: 90, priority: 1 }).expect(201);
    await c.post('/api/tasks', { title: 'Buy groceries', date: future, estimateMin: 30, priority: 3 }).expect(201);
    const p = (await c.post('/api/plans/propose', { kind: 'DAY', date: future }).expect(201)).body;
    expect(p.status).toBe('PENDING');
    const day = p.payload.days[0];
    expect(day.blocks.some((b: { title: string }) => b.title === 'Study chapter 3')).toBe(true);
    expect(day.blocks.find((b: { title: string }) => b.title === 'Classes').locked).toBe(true);
    expect((await c.get(`/api/plans/blocks?from=${future}&to=${future}`)).body).toHaveLength(0);

    await c.post(`/api/plans/proposals/${p.id}/approve`).expect(200);
    const blocks = (await c.get(`/api/plans/blocks?from=${future}&to=${future}`)).body as Array<{ startAt: string; endAt: string }>;
    expect(blocks.length).toBeGreaterThan(2);
    const sorted = [...blocks].sort((a, b) => a.startAt.localeCompare(b.startAt));
    for (let i = 1; i < sorted.length; i++) expect(sorted[i]!.startAt >= sorted[i - 1]!.endAt).toBe(true);
    await c.post(`/api/plans/proposals/${p.id}/approve`).expect(409);
  });

  it('a new proposal supersedes the pending one; reject discards its blocks', async () => {
    const c = await setupUser();
    const p1 = (await c.post('/api/plans/propose', { kind: 'WEEK', date: future }).expect(201)).body;
    expect(p1.payload.days).toHaveLength(7);
    const p2 = (await c.post('/api/plans/propose', { kind: 'DAY', date: plus(future, 2) }).expect(201)).body;
    expect((await c.get(`/api/plans/proposals/${p1.id}`)).body.status).toBe('SUPERSEDED');
    await c.post(`/api/plans/proposals/${p2.id}/reject`).expect(200);
    expect(await prisma.planBlock.count({ where: { proposalId: p2.id } })).toBe(0);
  });

  it('refuses overlapping manual blocks and overlapping moves', async () => {
    const c = await setupUser();
    const a = (await c.post('/api/plans/blocks', { date: future, startTime: '15:00', durationMin: 60, kind: 'STUDY', title: 'Maths' }).expect(201)).body;
    const clash = await c.post('/api/plans/blocks', { date: future, startTime: '15:30', durationMin: 30, kind: 'PERSONAL', title: 'Call' }).expect(409);
    expect(clash.body.error.message).toMatch(/overlaps/);
    const b = (await c.post('/api/plans/blocks', { date: future, startTime: '17:00', durationMin: 30, kind: 'PERSONAL', title: 'Call' }).expect(201)).body;
    await c.patch(`/api/plans/blocks/${b.id}`, { startTime: '15:45' }).expect(409);
    const moved = (await c.patch(`/api/plans/blocks/${b.id}`, { startTime: '16:10' }).expect(200)).body;
    expect(new Date(moved.startAt) >= new Date(a.endAt)).toBe(true);
  });

  it('does not plan in the past', async () => {
    const c = await setupUser();
    await c.post('/api/plans/propose', { kind: 'DAY', date: '2020-01-01' }).expect(400);
  });
});

describe('missed tasks', () => {
  it('offers choices and applies postpone / slot / drop without moving tasks automatically', async () => {
    const c = await setupUser();
    const user = await prisma.user.findUniqueOrThrow({ where: { email: c.email } });
    const yesterday = DateTime.now().setZone('Asia/Kolkata').minus({ days: 1 }).toISODate()!;
    const t = await prisma.task.create({ data: { userId: user.id, title: 'Missed essay', date: new Date(`${yesterday}T00:00:00Z`), estimateMin: 60 } });
    const missed = (await c.get('/api/tasks/missed').expect(200)).body;
    expect(missed.map((x: { id: string }) => x.id)).toContain(t.id);
    // still on its original day: nothing moved it
    expect((await prisma.task.findUniqueOrThrow({ where: { id: t.id } })).date!.toISOString().slice(0, 10)).toBe(yesterday);

    const opts = (await c.get(`/api/tasks/${t.id}/missed-options`).expect(200)).body;
    expect(opts.shorterMinutes).toBe(30);
    expect(opts.slots.length).toBeGreaterThan(0);

    const slot = opts.slots.at(-1);
    await c.post(`/api/tasks/${t.id}/missed`, { action: 'slot', date: slot.date, startTime: slot.startTime }).expect(200);
    const after = await prisma.task.findUniqueOrThrow({ where: { id: t.id } });
    expect(after.date!.toISOString().slice(0, 10)).toBe(slot.date);
    expect(await prisma.planBlock.count({ where: { taskId: t.id, active: true } })).toBe(1);

    await c.post(`/api/tasks/${t.id}/missed`, { action: 'postpone', date: plus(future, 3) }).expect(200);
    await c.post(`/api/tasks/${t.id}/missed`, { action: 'drop' }).expect(200);
    expect(await prisma.task.findUnique({ where: { id: t.id } })).toBeNull();
  });
});

describe('free time', () => {
  it('reports free slots around events inside waking hours', async () => {
    const c = await setupUser();
    await c.post('/api/calendar/events', { title: 'Busy', date: future, startTime: '10:00', endTime: '18:00' }).expect(201);
    const f = (await c.get(`/api/calendar/free?date=${future}`).expect(200)).body;
    expect(f.freeMinutes).toBe(180 + 300); // 07-10 and 18-23
    expect(f.assumedHours).toBe(false);
  });
});
