import { createHash } from 'node:crypto';
import type { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { TtlCache, shared } from '../lib/memoryCache';
import { AppError } from '../lib/errors';
import { askJson, type AiArea, type AiResult } from './ai';

/**
 * Every AI answer that can be reused goes through here, so the same question never pays twice:
 *   1. in-memory cache (this server instance)  →  2. saved answers in the database (AiCache)
 *   →  3. one shared call to the model (identical requests at the same moment wait for the same call).
 * Results are validated by `askJson` before they are saved. Nothing is retried on failure.
 */
export type AiKind = 'food-search' | 'meal-estimate' | 'food-plan' | 'food-plan-week' | 'suggestions';

export interface CachedResult<T> extends AiResult<T> { cached: boolean; savedAt: string }

const mem = new TtlCache<CachedResult<unknown>>(500);
export const aiMemory = mem; // tests clear it to prove the database step works

const DAY = 86_400_000;
export const keyOf = (parts: unknown) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');

export async function cachedAsk<T>(o: {
  userId: string; area: AiArea; kind: AiKind; keyParts: unknown; query?: string; ttlDays: number;
  task: string; input: string; schema: z.ZodType<T>; maxOutputTokens: number;
  /** Extra check on a fresh answer; a message means it is refused (503) and not saved. */
  accept?: (data: T) => string | null;
}): Promise<CachedResult<T>> {
  const key = keyOf(o.keyParts);
  const memKey = `${o.userId}:${o.kind}:${key}`;
  const hit = mem.get(memKey) as CachedResult<T> | undefined;
  if (hit) return { ...hit, cached: true };

  return shared(memKey, async () => {
    const row = await prisma.aiCache.findUnique({ where: { userId_kind_key: { userId: o.userId, kind: o.kind, key } } });
    if (row && row.expiresAt > new Date()) {
      const parsed = o.schema.safeParse(row.data);
      if (parsed.success) {
        const out: CachedResult<T> = { data: parsed.data, provider: row.provider as 'gemini' | 'ollama', model: row.model, cached: true, savedAt: row.createdAt.toISOString() };
        mem.set(memKey, out, Math.min(DAY, row.expiresAt.getTime() - Date.now()));
        return out;
      }
    }
    const r = await askJson(o.userId, o.area, o.task, o.input, o.schema, { maxOutputTokens: o.maxOutputTokens });
    const refused = o.accept?.(r.data);
    if (refused) throw new AppError(503, 'ai_unavailable', refused);
    // A stand-in answer (the local model because Gemini isn't set up or allowed) is shown but not saved,
    // so it is not served again once Gemini is ready.
    if (r.note) return { ...r, cached: false, savedAt: new Date().toISOString() };
    const expiresAt = new Date(Date.now() + o.ttlDays * DAY);
    const saved = await prisma.aiCache.upsert({
      where: { userId_kind_key: { userId: o.userId, kind: o.kind, key } },
      create: { userId: o.userId, kind: o.kind, key, query: o.query ?? null, data: r.data as Prisma.InputJsonValue, provider: r.provider, model: r.model, expiresAt },
      update: { query: o.query ?? null, data: r.data as Prisma.InputJsonValue, provider: r.provider, model: r.model, expiresAt, createdAt: new Date() },
    });
    const out: CachedResult<T> = { ...r, cached: false, savedAt: saved.createdAt.toISOString() };
    mem.set(memKey, out, Math.min(DAY, o.ttlDays * DAY));
    return out;
  });
}

/** The newest saved answer of a kind whose key parts start the same way (fallback when the model fails). */
export async function lastSaved<T>(userId: string, kind: AiKind, schema: z.ZodType<T>, where: { query?: string } = {}): Promise<{ data: T; savedAt: string } | null> {
  const rows = await prisma.aiCache.findMany({ where: { userId, kind, ...(where.query !== undefined ? { query: where.query } : {}) }, orderBy: { createdAt: 'desc' }, take: 5 });
  for (const r of rows) {
    const p = schema.safeParse(r.data);
    if (p.success) return { data: p.data, savedAt: r.createdAt.toISOString() };
  }
  return null;
}
