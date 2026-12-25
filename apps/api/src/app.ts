import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import path from 'node:path';
import fs from 'node:fs';
import { env, isProd } from './env';
import { logger } from './lib/logger';
import { prisma } from './lib/prisma';
import { loadSession } from './middleware/auth';
import { localOnly } from './middleware/localOnly';
import { accessRouter, ownerKeyGate } from './middleware/ownerKey';
import { csrfProtection } from './middleware/csrf';
import { apiLimiter } from './middleware/rateLimit';
import { errorHandler, notFoundHandler } from './middleware/error';
import { authRouter } from './routes/auth';
import { settingsRouter } from './routes/settings';
import { onboardingRouter } from './routes/onboarding';
import { tasksRouter } from './routes/tasks';
import { calendarRouter, importantDatesRouter } from './routes/calendar';
import { plansRouter } from './routes/plans';
import { healthRouter } from './routes/health';
import { habitsRouter } from './routes/habits';
import { fitnessRouter } from './routes/fitness';
import { nutritionRouter } from './routes/nutrition';
import { dashboardRouter } from './routes/dashboard';
import { googleRouter, integrationsRouter } from './routes/integrations';
import { aiRouter, notesRouter } from './routes/ai';
import { deviceRouter } from './routes/device';
import { todayRouter } from './routes/today';
import { mountPerfStats } from './lib/perfStats';
import { clearUserCache } from './lib/memoryCache';
import { deviceSyncRouter } from './services/deviceSync';
import { requireAuth, userIdOf } from './middleware/auth';

export interface AppOptions {
  singleUser?: boolean;
  /** Private-link key; defaults to OWNER_KEY. With singleUser, used instead of the local-only check. */
  ownerKey?: string;
  loginLimit?: number;
  registerLimit?: number;
  apiLimit?: number;
}

export function createApp(opts: AppOptions = {}) {
  const singleUser = opts.singleUser ?? env.SINGLE_USER_MODE;
  const app = express();
  app.disable('x-powered-by');
  mountPerfStats(app);
  const ownerKey = opts.ownerKey ?? env.OWNER_KEY;
  // Laptop: only this computer may connect. Hosted: the private-link cookie is required instead.
  if (singleUser && !ownerKey) app.use(localOnly);
  if (env.TRUST_PROXY) app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          // Inline style attributes are used by charts and progress rings; no inline scripts are allowed.
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          fontSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          workerSrc: ["'self'"],
          manifestSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          ...(isProd ? { upgradeInsecureRequests: [] } : {}),
        },
      },
      strictTransportSecurity: isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
      crossOriginEmbedderPolicy: false,
    }),
  );

  app.use(
    pinoHttp({
      logger,
      // Paths only: query strings can hold OAuth codes; bodies can hold health/finance data.
      serializers: {
        req: (req: { method: string; url: string; id: unknown }) => ({ id: req.id, method: req.method, path: req.url.split('?')[0] }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
      autoLogging: { ignore: (req) => req.url === '/api/health' },
    }),
  );

  // Phone sync (iPhone Shortcuts): device key auth, no cookies, so it sits before the private-link gate
  // and CSRF. It parses its own small JSON bodies (16 KB health, 1 MB calendar), so it comes first.
  app.use('/api/device', deviceSyncRouter());

  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  app.get('/api/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ ok: true, db: 'up' });
    } catch {
      res.status(503).json({ ok: false, db: 'down' });
    }
  });

  const api = express.Router();
  api.use(apiLimiter(opts.apiLimit ?? 600));
  if (singleUser && ownerKey) api.use(ownerKeyGate(ownerKey));
  api.use(loadSession(singleUser));
  api.use(csrfProtection);
  if (singleUser && ownerKey) api.use('/access', accessRouter(ownerKey));
  api.use('/auth', authRouter({ singleUser, loginLimit: opts.loginLimit ?? 20, registerLimit: opts.registerLimit ?? 10 }));
  api.use(requireAuth);
  // Any successful change clears that user's cached dashboard (and nobody else's).
  api.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') res.on('finish', () => { if (res.statusCode < 400) clearUserCache(userIdOf(req)); });
    next();
  });
  api.use('/today', todayRouter());
  api.use('/settings', settingsRouter());
  api.use('/onboarding', onboardingRouter());
  api.use('/tasks', tasksRouter());
  api.use('/calendar', calendarRouter());
  api.use('/important-dates', importantDatesRouter());
  api.use('/plans', plansRouter());
  api.use('/health', healthRouter());
  api.use('/habits', habitsRouter());
  api.use('/fitness', fitnessRouter());
  api.use('/nutrition', nutritionRouter());
  api.use('/dashboard', dashboardRouter());
  api.use('/integrations', integrationsRouter());
  api.use('/google', googleRouter());
  api.use('/ai', aiRouter());
  api.use('/notes', notesRouter());
  api.use('/device', deviceRouter());
  api.use(notFoundHandler);
  app.use('/api', api);

  // Production: serve the built SPA from the same origin.
  if (env.WEB_DIST_DIR) {
    const dist = path.resolve(env.WEB_DIST_DIR);
    if (fs.existsSync(dist)) {
      app.use(express.static(dist, { index: false, maxAge: '1h' }));
      app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
    }
  }

  app.use(errorHandler);
  return app;
}
