import { prisma } from './prisma';
import { randomToken } from './crypto';
import { hashPassword } from './password';

export const OWNER_EMAIL = 'owner@lifeos.local';

let cached: string | null = null;

/** The single local owner account, created on first use (single-user mode only). */
export async function ownerUserId(): Promise<string> {
  if (cached) {
    const still = await prisma.user.findUnique({ where: { id: cached }, select: { id: true } });
    if (still) return cached;
  }
  const existing = await prisma.user.findUnique({ where: { email: OWNER_EMAIL } });
  if (existing) return (cached = existing.id);
  // The password is random and never shown: nobody signs in with it.
  const user = await prisma.user
    .create({
      data: {
        email: OWNER_EMAIL,
        passwordHash: await hashPassword(randomToken(32)),
        profile: { create: {} },
        preferences: { create: {} },
        onboarding: { create: {} },
      },
    })
    .catch(async () => prisma.user.findUniqueOrThrow({ where: { email: OWNER_EMAIL } }));
  return (cached = user.id);
}

export function resetOwnerCache() {
  cached = null;
}
