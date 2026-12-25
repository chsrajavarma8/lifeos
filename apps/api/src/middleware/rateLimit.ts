import { rateLimit } from 'express-rate-limit';

const message = (what: string) => ({
  error: { code: 'rate_limited', message: `Too many ${what}. Please wait a few minutes and try again.` },
});

export const loginLimiter = (limit: number) =>
  rateLimit({ windowMs: 15 * 60 * 1000, limit, standardHeaders: 'draft-8', legacyHeaders: false, message: message('sign-in attempts') });

export const registerLimiter = (limit: number) =>
  rateLimit({ windowMs: 60 * 60 * 1000, limit, standardHeaders: 'draft-8', legacyHeaders: false, message: message('sign-up attempts') });

export const apiLimiter = (limit: number) =>
  rateLimit({ windowMs: 60 * 1000, limit, standardHeaders: 'draft-8', legacyHeaders: false, message: message('requests') });
