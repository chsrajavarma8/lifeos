import { DEFAULT_TIME_ZONE, todayLocal } from '@lifeos/shared';
import { prisma } from './prisma';

export interface UserContext {
  userId: string;
  timeZone: string;
  currency: string;
  today: string;
}

export async function userContext(userId: string, now = new Date()): Promise<UserContext> {
  const profile = await prisma.profile.findUnique({ where: { userId }, select: { timeZone: true, currency: true } });
  const timeZone = profile?.timeZone ?? DEFAULT_TIME_ZONE;
  return { userId, timeZone, currency: profile?.currency ?? 'INR', today: todayLocal(timeZone, now) };
}
