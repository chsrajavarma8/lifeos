import type { Response } from 'express';
import { env } from '../env';
import { prisma } from './prisma';
import { randomToken, sha256 } from './crypto';
import { SESSION_COOKIE, sessionCookieOptions } from './cookies';

export async function createSession(res: Response, userId: string, userAgent?: string) {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_DAYS * 86_400_000);
  await prisma.session.create({
    data: { userId, tokenHash: sha256(token), expiresAt, userAgent: userAgent?.slice(0, 300) },
  });
  res.cookie(SESSION_COOKIE, token, sessionCookieOptions());
}

export function clearSessionCookie(res: Response) {
  const { maxAge: _maxAge, ...opts } = sessionCookieOptions();
  res.clearCookie(SESSION_COOKIE, opts);
}
