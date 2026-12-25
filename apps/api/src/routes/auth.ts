import { Router } from 'express';
import { changePasswordSchema, loginSchema, registerSchema, type MeResponse } from '@lifeos/shared';
import { env } from '../env';
import { prisma } from '../lib/prisma';
import { parse } from '../lib/validate';
import { AppError, conflict, forbidden } from '../lib/errors';
import { dummyHash, hashPassword, verifyPassword } from '../lib/password';
import { clearSessionCookie, createSession } from '../lib/session';
import { audit } from '../lib/audit';
import { handler } from '../lib/asyncHandler';
import { requireAuth, userIdOf } from '../middleware/auth';
import { ensureCsrfCookie } from '../middleware/csrf';
import { loginLimiter, registerLimiter } from '../middleware/rateLimit';

export interface AuthRouterOptions {
  singleUser: boolean;
  loginLimit: number;
  registerLimit: number;
}

export function authRouter(opts: AuthRouterOptions) {
  const r = Router();

  r.get('/csrf', (req, res) => {
    res.json({ token: ensureCsrfCookie(req, res) });
  });

  r.post(
    '/register',
    registerLimiter(opts.registerLimit),
    handler(async (req, res) => {
      if (opts.singleUser) throw forbidden('This server runs in single-user mode; no sign-up is needed');
      if (!env.ALLOW_REGISTRATION) throw forbidden('New sign-ups are turned off on this server');
      const input = parse(registerSchema, req.body);
      const existing = await prisma.user.findUnique({ where: { email: input.email } });
      if (existing) throw conflict('An account with this email already exists. Try signing in.');
      const passwordHash = await hashPassword(input.password);
      const user = await prisma.user.create({
        data: {
          email: input.email,
          passwordHash,
          profile: { create: { name: input.name ?? null } },
          preferences: { create: {} },
          onboarding: { create: {} },
        },
      });
      await createSession(res, user.id, req.get('user-agent'));
      await audit(user.id, 'auth.register');
      res.status(201).json({ ok: true });
    }),
  );

  r.post(
    '/login',
    loginLimiter(opts.loginLimit),
    handler(async (req, res) => {
      const input = parse(loginSchema, req.body);
      const user = await prisma.user.findUnique({ where: { email: input.email } });
      const ok = user
        ? await verifyPassword(user.passwordHash, input.password)
        : (await verifyPassword(await dummyHash(), input.password), false);
      if (!user || !ok) {
        await audit(user?.id ?? null, 'auth.login_failed');
        throw new AppError(401, 'invalid_credentials', 'Email or password is incorrect');
      }
      await createSession(res, user.id, req.get('user-agent'));
      await audit(user.id, 'auth.login');
      res.json({ ok: true });
    }),
  );

  r.post(
    '/logout',
    handler(async (req, res) => {
      if (req.auth) await prisma.session.deleteMany({ where: { id: req.auth.sessionId } });
      clearSessionCookie(res);
      res.json({ ok: true });
    }),
  );

  r.post(
    '/logout-all',
    requireAuth,
    handler(async (req, res) => {
      const userId = userIdOf(req);
      await prisma.session.deleteMany({ where: { userId } });
      clearSessionCookie(res);
      await audit(userId, 'auth.logout_all');
      res.json({ ok: true });
    }),
  );

  r.post(
    '/change-password',
    requireAuth,
    handler(async (req, res) => {
      const userId = userIdOf(req);
      const input = parse(changePasswordSchema, req.body);
      const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
      if (!(await verifyPassword(user.passwordHash, input.currentPassword))) {
        throw new AppError(400, 'bad_request', 'Some fields need attention', {
          fields: { currentPassword: 'Current password is incorrect' },
        });
      }
      await prisma.$transaction([
        prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(input.newPassword) } }),
        // Sign out every other device.
        prisma.session.deleteMany({ where: { userId, id: { not: req.auth!.sessionId } } }),
      ]);
      await audit(userId, 'auth.change_password');
      res.json({ ok: true });
    }),
  );

  r.get(
    '/me',
    requireAuth,
    handler(async (req, res) => {
      const userId = userIdOf(req);
      const user = await prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { id: true, email: true, createdAt: true, profile: true, onboarding: true },
      });
      const body: MeResponse = {
        mode: opts.singleUser ? 'single' : 'multi',
        user: { id: user.id, email: user.email, createdAt: user.createdAt.toISOString() },
        profile: {
          name: user.profile?.name ?? null,
          timeZone: user.profile?.timeZone ?? 'Asia/Kolkata',
          language: user.profile?.language ?? 'en',
          currency: user.profile?.currency ?? 'INR',
        },
        onboarding: {
          completedAt: user.onboarding?.completedAt?.toISOString() ?? null,
          currentStep: user.onboarding?.currentStep ?? 0,
        },
      };
      res.json(body);
    }),
  );

  return r;
}
