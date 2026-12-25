import { createHmac } from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { env, isProd } from '../env';
import { safeEqual, sha256 } from '../lib/crypto';
import { AppError } from '../lib/errors';
import { parse } from '../lib/validate';

/**
 * Private-link mode for a hosted single-user site: no sign-in screen. Opening the site once with
 * ?key=OWNER_KEY stores an httpOnly cookie; every other request without it gets 401 "private".
 * Changing OWNER_KEY signs every browser out.
 */
export const OWNER_COOKIE = isProd ? '__Host-lifeos_owner' : 'lifeos_owner';
const MAX_AGE_MS = 400 * 24 * 60 * 60 * 1000; // browsers cap cookies at 400 days

/** Cookie value: proves the key without containing it. */
export const ownerCookieValue = (key: string) => createHmac('sha256', env.TOKEN_ENCRYPTION_KEY).update(`lifeos-owner:${sha256(key)}`).digest('base64url');

/** Paths a visitor without the cookie may use: get a CSRF token, then present the key. */
const OPEN = new Set(['/auth/csrf', '/access']);

export function ownerKeyGate(key: string) {
  const expected = ownerCookieValue(key);
  return (req: Request, _res: Response, next: NextFunction) => {
    if (OPEN.has(req.path)) return next();
    const got: unknown = req.cookies?.[OWNER_COOKIE];
    if (typeof got === 'string' && safeEqual(got, expected)) return next();
    next(new AppError(401, 'private', 'This is a private site.'));
  };
}

export function accessRouter(key: string) {
  const r = Router();
  // Slow down guessing: 10 tries per 15 minutes per address.
  r.post('/', rateLimit({ windowMs: 15 * 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false }), (req, res) => {
    const { key: given } = parse(z.object({ key: z.string().min(1).max(500) }), req.body);
    if (!safeEqual(sha256(given), sha256(key))) throw new AppError(401, 'private', 'That private link is not valid.');
    res.cookie(OWNER_COOKIE, ownerCookieValue(key), { httpOnly: true, secure: isProd, sameSite: 'lax', path: '/', maxAge: MAX_AGE_MS });
    res.json({ ok: true });
  });
  return r;
}
