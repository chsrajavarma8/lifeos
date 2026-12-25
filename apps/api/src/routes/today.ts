import { Router } from 'express';
import { z } from 'zod';
import { isPausedOn, isScheduledOn, localDateSchema, localDateToDbDate } from '@lifeos/shared';
import { prisma } from '../lib/prisma';
import { parse } from '../lib/validate';
import { handler } from '../lib/asyncHandler';
import { badRequest } from '../lib/errors';
import { userIdOf } from '../middleware/auth';
import { userContext } from '../lib/userContext';
import { scheduleOf } from './habits';

/**
 * One batched save for the dashboard's quick taps: the FINAL state of each changed item, sent once the user
 * stops tapping. Water is the day's total (never below 0); a checklist item is done or not; reading is pages.
 */
export const todaySaveSchema = z.object({
  date: localDateSchema,
  waterMl: z.number().int().min(0).max(20_000).optional(),
  habits: z.array(z.object({
    id: z.string().min(1).max(40),
    done: z.boolean().optional(),
    count: z.number().int().min(0).max(10_000).optional(),
  }).refine((h) => (h.done === undefined) !== (h.count === undefined), 'Send done or count')).max(100).default([]),
});

export function todayRouter() {
  const r = Router();
  r.post('/save', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const b = parse(todaySaveSchema, req.body);
    if (b.date > ctx.today) throw badRequest('Future days can’t be logged yet');
    const date = localDateToDbDate(b.date);
    const ids = [...new Set(b.habits.map((h) => h.id))];
    const owned = ids.length ? await prisma.habit.findMany({ where: { userId: ctx.userId, id: { in: ids } }, include: { pauses: true } }) : [];
    if (owned.length !== ids.length) throw badRequest('Some of those items no longer exist. Refresh the page.');
    const byId = new Map(owned.map((h) => [h.id, h]));

    const out = await prisma.$transaction(async (tx) => {
      let waterMl: number | undefined;
      if (b.waterMl !== undefined) {
        const logs = await tx.waterLog.findMany({ where: { userId: ctx.userId, date }, orderBy: [{ loggedAt: 'desc' }, { createdAt: 'desc' }] });
        const current = logs.reduce((a, l) => a + l.amountMl, 0);
        let delta = b.waterMl - current;
        if (delta > 0) await tx.waterLog.create({ data: { userId: ctx.userId, date, loggedAt: new Date(), amountMl: delta, source: 'manual' } });
        // Less water than saved: take it back from the newest entries.
        for (const l of logs) {
          if (delta >= 0) break;
          const take = Math.min(l.amountMl, -delta);
          if (take === l.amountMl) await tx.waterLog.delete({ where: { id: l.id } });
          else await tx.waterLog.update({ where: { id: l.id }, data: { amountMl: l.amountMl - take } });
          delta += take;
        }
        waterMl = b.waterMl;
      }
      const habits: Array<{ id: string; done: boolean; count: number }> = [];
      for (const h of b.habits) {
        const habit = byId.get(h.id)!;
        const s = scheduleOf(habit);
        if (!isScheduledOn(b.date, s) || isPausedOn(b.date, s.pauses)) continue;
        const where = { habitId_date: { habitId: habit.id, date } };
        const count = h.count ?? (h.done ? Math.max(1, habit.targetCount) : 0);
        if (count === 0) await tx.habitLog.deleteMany({ where: { habitId: habit.id, date } });
        else {
          const data = { count, completed: count >= habit.targetCount };
          await tx.habitLog.upsert({ where, update: data, create: { userId: ctx.userId, habitId: habit.id, date, ...data } });
        }
        habits.push({ id: habit.id, done: count >= habit.targetCount, count });
      }
      return { waterMl, habits };
    });
    res.json({ ok: true, date: b.date, ...out });
  }));
  return r;
}
