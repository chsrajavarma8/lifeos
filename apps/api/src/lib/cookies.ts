import type { CookieOptions } from 'express';
import { env, isProd } from '../env';

// __Host- prefix in production: Secure, Path=/, no Domain - cannot be set by subdomains.
export const SESSION_COOKIE = isProd ? '__Host-lifeos_sid' : 'lifeos_sid';
export const CSRF_COOKIE = isProd ? '__Host-lifeos_csrf' : 'lifeos_csrf';
export const CSRF_HEADER = 'x-csrf-token';

export const sessionCookieOptions = (): CookieOptions => ({
  httpOnly: true,
  secure: isProd,
  sameSite: 'lax',
  path: '/',
  maxAge: env.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000,
});

/** Readable by the SPA (double-submit token), still Secure + SameSite. */
export const csrfCookieOptions = (): CookieOptions => ({
  httpOnly: false,
  secure: isProd,
  sameSite: 'lax',
  path: '/',
});
