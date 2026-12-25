/* eslint-disable @typescript-eslint/no-explicit-any -- generic over Prisma delegates */
import { Router, type Request } from 'express';
import { z } from 'zod';
import { addDays, localDateSchema, startOfLocalDay } from '@lifeos/shared';
import { prisma } from './prisma';
import { parse } from './validate';
import { badRequest, notFound } from './errors';
import { toJson } from './serialize';
import { handler } from './asyncHandler';
import { userIdOf } from '../middleware/auth';
import { userContext, type UserContext } from './userContext';

type ModelName = Uncapitalize<Exclude<keyof typeof prisma, `$${string}` | symbol>>;

export interface CrudConfig<C extends z.ZodType, U extends z.ZodType> {
  model: ModelName;
  create: C;
  update: U;
  /** Map validated input to Prisma data (never includes userId; the factory adds it). */
  toData: (input: Partial<z.infer<C>>, ctx: UserContext, mode: 'create' | 'update') => Record<string, unknown> | Promise<Record<string, unknown>>;
  /** Foreign keys in the input that must point at rows the same user owns: field -> model. */
  owned?: Record<string, ModelName>;
  /** @db.Date column used for ?from=&to= filtering. */
  rangeField?: string;
  /** DateTime column used for ?from=&to= filtering (local dates converted to the user's zone). */
  instantRangeField?: string;
  orderBy?: Record<string, unknown> | Array<Record<string, unknown>>;
  include?: Record<string, unknown>;
  /** Extra list filters from the query string. */
  listWhere?: (query: Record<string, unknown>) => Record<string, unknown>;
  /** Runs after create/update/delete (e.g. recompute goal progress). */
  afterWrite?: (ctx: UserContext, row: any) => Promise<void>;
  /** Allow this resource to be listed with no range (default true). */
  maxList?: number;
}

const rangeQuery = z.object({
  from: localDateSchema.optional(),
  to: localDateSchema.optional(),
  source: z.enum(['manual', 'google', 'import', 'device', 'demo']).optional(),
  excludeDemo: z.enum(['true', 'false']).optional(),
});

const delegate = (model: ModelName) => (prisma as any)[model];

/** Throws 400 if any referenced id does not belong to this user. */
export async function assertOwned(userId: string, input: Record<string, unknown>, owned: Record<string, ModelName> = {}) {
  for (const [field, model] of Object.entries(owned)) {
    const id = input[field];
    if (id === undefined || id === null) continue;
    const found = await delegate(model).findFirst({ where: { id, userId }, select: { id: true } });
    if (!found) throw badRequest('Some fields need attention', { fields: { [field]: 'Not found' } });
  }
}

export function dbDate(d: string): Date {
  return new Date(`${d}T00:00:00.000Z`);
}

/** Standard user-scoped CRUD routes. Every query filters by the session's userId. */
export function crudRouter<C extends z.ZodType, U extends z.ZodType>(cfg: CrudConfig<C, U>) {
  const r = Router();
  const d = () => delegate(cfg.model);

  async function listWhere(req: Request, ctx: UserContext) {
    const q = parse(rangeQuery, req.query);
    const where: Record<string, unknown> = { userId: ctx.userId, ...(cfg.listWhere?.(req.query as Record<string, unknown>) ?? {}) };
    if (cfg.rangeField && (q.from || q.to)) {
      where[cfg.rangeField] = { ...(q.from ? { gte: dbDate(q.from) } : {}), ...(q.to ? { lte: dbDate(q.to) } : {}) };
    }
    if (cfg.instantRangeField && (q.from || q.to)) {
      where[cfg.instantRangeField] = {
        ...(q.from ? { gte: startOfLocalDay(q.from, ctx.timeZone) } : {}),
        ...(q.to ? { lt: startOfLocalDay(addDays(q.to, 1), ctx.timeZone) } : {}),
      };
    }
    if (q.source) where.source = q.source;
    else if (q.excludeDemo === 'true') where.source = { not: 'demo' };
    return where;
  }

  r.get('/', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const rows = await d().findMany({
      where: await listWhere(req, ctx),
      orderBy: cfg.orderBy ?? { createdAt: 'desc' },
      include: cfg.include,
      take: cfg.maxList ?? 2000,
    });
    res.json(toJson(rows));
  }));

  r.get('/:id', handler(async (req, res) => {
    const row = await d().findFirst({ where: { id: String(req.params.id), userId: userIdOf(req) }, include: cfg.include });
    if (!row) throw notFound();
    res.json(toJson(row));
  }));

  r.post('/', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const input = parse(cfg.create, req.body) as Record<string, unknown>;
    await assertOwned(ctx.userId, input, cfg.owned);
    const data = await cfg.toData(input as any, ctx, 'create');
    const row = await d().create({ data: { ...data, userId: ctx.userId }, include: cfg.include });
    await cfg.afterWrite?.(ctx, row);
    res.status(201).json(toJson(row));
  }));

  r.patch('/:id', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const input = parse(cfg.update, req.body) as Record<string, unknown>;
    await assertOwned(ctx.userId, input, cfg.owned);
    const data = await cfg.toData(input as any, ctx, 'update');
    const { count } = await d().updateMany({ where: { id: String(req.params.id), userId: ctx.userId }, data });
    if (count === 0) throw notFound();
    const row = await d().findFirst({ where: { id: String(req.params.id), userId: ctx.userId }, include: cfg.include });
    await cfg.afterWrite?.(ctx, row);
    res.json(toJson(row));
  }));

  r.delete('/:id', handler(async (req, res) => {
    const ctx = await userContext(userIdOf(req));
    const row = await d().findFirst({ where: { id: String(req.params.id), userId: ctx.userId } });
    if (!row) throw notFound();
    await d().deleteMany({ where: { id: String(req.params.id), userId: ctx.userId } });
    await cfg.afterWrite?.(ctx, row);
    res.status(204).end();
  }));

  return r;
}

/** Copy only keys present in input (so PATCH leaves other columns alone). */
export function pick<T extends Record<string, unknown>>(input: T, map: Partial<Record<keyof T, (v: any) => unknown>> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (v === undefined) continue;
    const fn = (map as Record<string, ((v: unknown) => unknown) | undefined>)[k];
    out[k] = fn ? (v === null ? null : fn(v)) : v;
  }
  return out;
}
