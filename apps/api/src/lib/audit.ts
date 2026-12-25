import type { Prisma } from '@prisma/client';
import { prisma } from './prisma';

/** Record a security-relevant action. `meta` must never contain health, finance or secret values. */
export async function audit(userId: string | null, action: string, meta?: Prisma.InputJsonValue, entity?: { type: string; id: string }) {
  await prisma.auditLog
    .create({ data: { userId, action, meta, entity: entity?.type, entityId: entity?.id } })
    .catch(() => undefined);
}
