import type { NextFunction, Request, Response } from 'express';
import { env } from '../env';
import { prisma } from '../lib/prisma';
import { sha256 } from '../lib/crypto';
import { SESSION_COOKIE } from '../lib/cookies';
import { unauthorized } from '../lib/errors';
import { ownerUserId } from '../lib/owner';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: { userId: string; sessionId: string };
    }
  }
}

const TOUCH_INTERVAL_MS = 5 * 60 * 1000;

/** Attach req.auth when a valid session cookie is present. Never trusts client-sent user ids. */
export function loadSession(singleUser: boolean) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    // Single-user mode ignores cookies entirely: every request is the local owner.
    if (singleUser) req.auth = { userId: await ownerUserId(), sessionId: 'local' };
    else await readSession(req);
    next();
  };
}

async function readSession(req: Request) {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== 'string' || token.length < 20) return;
  const session = await prisma.session.findUnique({ where: { tokenHash: sha256(token) } });
  if (!session || session.expiresAt <= new Date()) return;
  req.auth = { userId: session.userId, sessionId: session.id };
  if (Date.now() - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    // Sliding expiry; failures here must not block the request.
    await prisma.session
      .update({
        where: { id: session.id },
        data: { lastSeenAt: new Date(), expiresAt: new Date(Date.now() + env.SESSION_TTL_DAYS * 86_400_000) },
      })
      .catch(() => undefined);
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth) return next(unauthorized());
  next();
}

/** The signed-in user's id. Use in every handler that touches user-owned rows. */
export function userIdOf(req: Request): string {
  if (!req.auth) throw unauthorized();
  return req.auth.userId;
}
