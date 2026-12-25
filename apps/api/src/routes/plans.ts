import { Router } from 'express';
import { z } from 'zod';
import { blockCreateSchema, blockUpdateSchema, proposeSchema, localDateSchema, localDateToDbDate, hhmmToMin, dbDateToLocalDate, DateTime } from '@lifeos/shared';
import { prisma } from '../lib/prisma';
import { parse } from '../lib/validate';
import { handler } from '../lib/asyncHandler';
import { notFound, conflict } from '../lib/errors';
import { userIdOf } from '../middleware/auth';
import { userContext } from '../lib/userContext';
import { toJson } from '../lib/serialize';
import { audit } from '../lib/audit';
import { approveProposal, assertNoOverlap, createProposal, instantAt } from '../services/planner';
import { assertOwned } from '../lib/crud';

export function plansRouter() {
  const r = Router();

  r.post('/propose', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const input = parse(proposeSchema, req.body);
    const p = await createProposal(ctx.userId, ctx.timeZone, input.kind, input.date);
    res.status(201).json(toJson(p));
  }));

  r.get('/proposals', handler(async (req, res) => {
    const userId = userIdOf(req);
    const { status } = parse(z.object({ status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'SUPERSEDED']).optional() }), req.query);
    const rows = await prisma.planProposal.findMany({ where: { userId, ...(status ? { status } : {}) }, orderBy: { createdAt: 'desc' }, take: 50 });
    res.json(toJson(rows));
  }));

  r.get('/proposals/:id', handler(async (req, res) => {
    const p = await prisma.planProposal.findFirst({ where: { id: String(req.params.id), userId: userIdOf(req) } });
    if (!p) throw notFound('Proposal');
    res.json(toJson(p));
  }));

  r.post('/proposals/:id/approve', handler(async (req, res) => {
    const userId = userIdOf(req);
    const p = await approveProposal(userId, String(req.params.id));
    await audit(userId, 'proposal.approve', { kind: p.kind }, { type: 'PlanProposal', id: p.id });
    res.json(toJson(p));
  }));

  r.post('/proposals/:id/reject', handler(async (req, res) => {
    const userId = userIdOf(req);
    const p = await prisma.planProposal.findFirst({ where: { id: String(req.params.id), userId } });
    if (!p) throw notFound('Proposal');
    if (p.status !== 'PENDING') throw conflict(`This proposal is already ${p.status.toLowerCase()}`);
    await prisma.planBlock.deleteMany({ where: { userId, proposalId: p.id, active: false } });
    const updated = await prisma.planProposal.update({ where: { id: p.id }, data: { status: 'REJECTED', decidedAt: new Date() } });
    res.json(toJson(updated));
  }));

  r.get('/blocks', handler(async (req, res) => {
    const userId = userIdOf(req);
    const q = parse(z.object({ from: localDateSchema, to: localDateSchema }), req.query);
    const rows = await prisma.planBlock.findMany({
      where: { userId, active: true, date: { gte: localDateToDbDate(q.from), lte: localDateToDbDate(q.to) } },
      include: { task: { select: { id: true, status: true, title: true } } },
      orderBy: { startAt: 'asc' },
    });
    res.json(toJson(rows));
  }));

  r.post('/blocks', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const input = parse(blockCreateSchema, req.body);
    await assertOwned(ctx.userId, input, { taskId: 'task' });
    const start = hhmmToMin(input.startTime);
    const startAt = instantAt(input.date, start, ctx.timeZone);
    const endAt = instantAt(input.date, start + input.durationMin, ctx.timeZone);
    await assertNoOverlap(ctx.userId, startAt, endAt);
    const b = await prisma.planBlock.create({ data: { userId: ctx.userId, active: true, date: localDateToDbDate(input.date), startAt, endAt, kind: input.kind, title: input.title, taskId: input.taskId ?? null } });
    res.status(201).json(toJson(b));
  }));

  /** Move or resize a block. Overlaps are refused, never silently resolved. */
  r.patch('/blocks/:id', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const b = await prisma.planBlock.findFirst({ where: { id: String(req.params.id), userId: ctx.userId } });
    if (!b) throw notFound('Block');
    const input = parse(blockUpdateSchema, req.body);
    const date = input.date ?? dbDateToLocalDate(b.date);
    const curStart = Math.round(DateTime.fromJSDate(b.startAt).setZone(ctx.timeZone).diff(DateTime.fromISO(dbDateToLocalDate(b.date), { zone: ctx.timeZone }).startOf('day'), 'minutes').minutes);
    const start = input.startTime ? hhmmToMin(input.startTime) : curStart;
    const duration = input.durationMin ?? Math.round((b.endAt.getTime() - b.startAt.getTime()) / 60000);
    const startAt = instantAt(date, start, ctx.timeZone);
    const endAt = instantAt(date, start + duration, ctx.timeZone);
    if (b.active) await assertNoOverlap(ctx.userId, startAt, endAt, b.id);
    const updated = await prisma.planBlock.update({
      where: { id: b.id },
      data: { date: localDateToDbDate(date), startAt, endAt, ...(input.title ? { title: input.title } : {}), ...(input.kind ? { kind: input.kind } : {}) },
    });
    res.json(toJson(updated));
  }));

  r.delete('/blocks/:id', handler(async (req, res) => {
    const userId = userIdOf(req);
    const { count } = await prisma.planBlock.deleteMany({ where: { id: String(req.params.id), userId } });
    if (!count) throw notFound('Block');
    res.status(204).end();
  }));

  return r;
}
