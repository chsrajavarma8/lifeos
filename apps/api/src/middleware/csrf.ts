import type { NextFunction, Request, Response } from 'express';
import { randomToken, safeEqual } from '../lib/crypto';
import { CSRF_COOKIE, CSRF_HEADER, csrfCookieOptions } from '../lib/cookies';
import { AppError } from '../lib/errors';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

export function ensureCsrfCookie(req: Request, res: Response): string {
  const existing: unknown = req.cookies?.[CSRF_COOKIE];
  if (typeof existing === 'string' && existing.length >= 20) return existing;
  // One token per response: a second call (middleware, then the /auth/csrf route) reuses the first.
  const already = res.locals.csrfToken as string | undefined;
  if (already) return already;
  const token = randomToken(24);
  res.locals.csrfToken = token;
  res.cookie(CSRF_COOKIE, token, csrfCookieOptions());
  return token;
}

/** Double-submit check: unsafe requests must echo the CSRF cookie in a header. */
export function csrfProtection(req: Request, res: Response, next: NextFunction) {
  if (SAFE.has(req.method)) {
    ensureCsrfCookie(req, res);
    return next();
  }
  const cookie: unknown = req.cookies?.[CSRF_COOKIE];
  const header = req.get(CSRF_HEADER);
  if (typeof cookie !== 'string' || !header || !safeEqual(cookie, header)) {
    return next(new AppError(403, 'csrf', 'Your session security token is missing or out of date. Refresh the page and try again.'));
  }
  next();
}
