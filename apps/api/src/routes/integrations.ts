import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { IntegrationProvider } from '@prisma/client';
import { EVENT_CATEGORIES } from '@lifeos/shared';
import { prisma } from '../lib/prisma';
import { parse } from '../lib/validate';
import { handler } from '../lib/asyncHandler';
import { AppError, badRequest, notFound } from '../lib/errors';
import { userIdOf } from '../middleware/auth';
import { decryptSecret, encryptSecret, randomToken, safeEqual } from '../lib/crypto';
import { isProd } from '../env';
import { deleteSecret, resolveSecret, saveSecret } from '../services/secrets';
import { DEFAULT_GEMINI_MODEL, testGeminiKey } from '../services/gemini';
import { fdcSearch, FdcError } from '../services/fdc';
import { GoogleError, authUrl, completeConnect, disconnect, oauthClient, redirectUri, syncAll } from '../services/google';

const PROVIDERS: Record<string, IntegrationProvider> = { gemini: 'GEMINI', usda: 'USDA_FDC', google: 'GOOGLE_OAUTH' };
const secretStr = z.string().trim().min(8, 'This looks too short').max(512);

async function statusOf(userId: string, provider: IntegrationProvider) {
  const r = await resolveSecret(userId, provider);
  return { configured: r.secret !== null, source: r.source, hint: r.hint, config: r.config };
}

function googleErr(e: unknown): never {
  if (e instanceof GoogleError) {
    const status = e.code === 'not_configured' || e.code === 'not_connected' ? 400 : e.code === 'expired' ? 409 : 502;
    throw new AppError(status, `google_${e.code}`, e.message);
  }
  throw e;
}

/** Settings → Integrations. Secrets go in, never come out: responses carry only "set", where from, and the last 4 characters. */
export function integrationsRouter() {
  const r = Router();

  r.get('/', handler(async (req, res) => {
    const userId = userIdOf(req);
    const [gemini, usda, google] = await Promise.all([statusOf(userId, 'GEMINI'), statusOf(userId, 'USDA_FDC'), statusOf(userId, 'GOOGLE_OAUTH')]);
    res.json({
      gemini: { ...gemini, model: typeof gemini.config.model === 'string' ? gemini.config.model : DEFAULT_GEMINI_MODEL, config: undefined },
      usda: { ...usda, config: undefined },
      google: { configured: google.configured && typeof google.config.clientId === 'string', source: google.source, hint: google.hint, clientId: google.config.clientId ?? null, redirectUri: redirectUri() },
    });
  }));

  r.put('/gemini', handler(async (req, res) => {
    const b = parse(z.object({ apiKey: secretStr.optional(), model: z.string().trim().regex(/^[a-z0-9.-]{3,80}$/, 'Use a model id such as gemini-3.6-flash').optional() }), req.body);
    const row = await saveSecret(userIdOf(req), 'GEMINI', b.apiKey, b.model ? { model: b.model } : {});
    if (!row && !b.apiKey) throw badRequest('Add an API key first.');
    res.json(await statusOf(userIdOf(req), 'GEMINI'));
  }));
  r.post('/gemini/test', handler(async (req, res) => {
    const g = await resolveSecret(userIdOf(req), 'GEMINI');
    if (!g.secret) throw badRequest('Add a Gemini API key first.');
    res.json(await testGeminiKey(g.secret));
  }));

  r.put('/usda', handler(async (req, res) => {
    const b = parse(z.object({ apiKey: secretStr }), req.body);
    await saveSecret(userIdOf(req), 'USDA_FDC', b.apiKey, {});
    res.json(await statusOf(userIdOf(req), 'USDA_FDC'));
  }));
  r.post('/usda/test', handler(async (req, res) => {
    const k = await resolveSecret(userIdOf(req), 'USDA_FDC');
    if (!k.secret) throw badRequest('Add a USDA API key first.');
    try { await fdcSearch(k.secret, 'rice'); res.json({ ok: true, message: 'USDA FoodData Central accepted the key.' }); }
    catch (e) { if (e instanceof FdcError) { res.json({ ok: false, message: e.message }); return; } throw e; }
  }));

  r.put('/google', handler(async (req, res) => {
    const b = parse(z.object({
      clientId: z.string().trim().regex(/^[\w.-]+\.apps\.googleusercontent\.com$/, 'A Google OAuth client ID ends with .apps.googleusercontent.com'),
      clientSecret: secretStr.optional(),
    }), req.body);
    const userId = userIdOf(req);
    const row = await saveSecret(userId, 'GOOGLE_OAUTH', b.clientSecret, { clientId: b.clientId });
    if (!row) throw badRequest('Add the client secret too.');
    res.json(await statusOf(userId, 'GOOGLE_OAUTH'));
  }));

  r.delete('/:provider', handler(async (req, res) => {
    const p = PROVIDERS[String(req.params.provider)];
    if (!p) throw notFound('Integration');
    await deleteSecret(userIdOf(req), p);
    res.status(204).end();
  }));
  return r;
}

const STATE_COOKIE = isProd ? '__Host-lifeos_gstate' : 'lifeos_gstate';
const STATE_TTL_MS = 10 * 60 * 1000;
const stateCookieOpts = { httpOnly: true, secure: isProd, sameSite: 'lax' as const, path: '/', maxAge: STATE_TTL_MS };

/** Google Calendar connection (read-only). */
export function googleRouter() {
  const r = Router();
  const back = (res: Response, q: string) => res.redirect(303, `/settings?tab=integrations&${q}`);

  r.get('/status', handler(async (req, res) => {
    const userId = userIdOf(req);
    const account = await prisma.googleAccount.findUnique({ where: { userId }, include: { calendars: { orderBy: [{ primary: 'desc' }, { summary: 'asc' }] } } });
    const lastSync = await prisma.syncLog.findFirst({ where: { userId }, orderBy: { startedAt: 'desc' } });
    let configured = true;
    try { await oauthClient(userId); } catch { configured = false; }
    res.json({
      configured,
      connected: Boolean(account),
      account: account && { email: account.email, status: account.status, lastError: account.lastError, connectedAt: account.createdAt },
      calendars: (account?.calendars ?? []).map((c) => ({ id: c.id, summary: c.summary, colorHex: c.colorHex, primary: c.primary, selected: c.selected, category: c.category, accessRole: c.accessRole, lastSyncedAt: c.lastSyncedAt })),
      lastSync: lastSync && { status: lastSync.status, kind: lastSync.kind, added: lastSync.added, updated: lastSync.updated, removed: lastSync.removed, message: lastSync.message, at: lastSync.finishedAt ?? lastSync.startedAt },
    });
  }));

  // Starts the OAuth flow: a full-page navigation, so the browser follows the redirect to Google.
  r.get('/connect', handler(async (req, res) => {
    const userId = userIdOf(req);
    let clientId: string;
    try { ({ clientId } = await oauthClient(userId)); } catch { back(res, 'google=not_configured'); return; }
    const state = randomToken(24);
    res.cookie(STATE_COOKIE, encryptSecret(JSON.stringify({ state, userId, exp: Date.now() + STATE_TTL_MS })), stateCookieOpts);
    res.redirect(302, authUrl(clientId, state));
  }));

  r.get('/callback', handler(async (req: Request, res) => {
    const q = parse(z.object({ code: z.string().max(2048).optional(), state: z.string().max(256).optional(), error: z.string().max(200).optional() }), req.query);
    const raw: unknown = req.cookies?.[STATE_COOKIE];
    res.clearCookie(STATE_COOKIE, { path: '/' });
    type Saved = { state: string; userId: string; exp: number };
    let saved: Saved | null = null;
    try { saved = typeof raw === 'string' ? (JSON.parse(decryptSecret(raw)) as Saved) : null; } catch { saved = null; }
    if (!saved || !q.state || !safeEqual(saved.state, q.state) || saved.exp < Date.now() || saved.userId !== userIdOf(req)) { back(res, 'google=state_mismatch'); return; }
    if (q.error) { back(res, q.error === 'access_denied' ? 'google=denied' : 'google=error'); return; }
    if (!q.code) { back(res, 'google=error'); return; }
    try {
      await completeConnect(saved.userId, q.code);
      await syncAll(saved.userId);
      back(res, 'google=connected');
    } catch (e) {
      back(res, `google=${e instanceof GoogleError ? e.code : 'error'}`);
    }
  }));

  r.patch('/calendars/:id', handler(async (req, res) => {
    const userId = userIdOf(req);
    const b = parse(z.object({ selected: z.boolean().optional(), category: z.enum(EVENT_CATEGORIES).optional() }), req.body);
    const cal = await prisma.syncedCalendar.findFirst({ where: { id: String(req.params.id), userId } });
    if (!cal) throw notFound('Calendar');
    if (b.selected === false) {
      // Unselected calendars keep no copy of their events.
      await prisma.calendarEvent.deleteMany({ where: { syncedCalendarId: cal.id } });
    }
    const updated = await prisma.syncedCalendar.update({
      where: { id: cal.id },
      data: { ...b, ...(b.selected === false ? { syncToken: null, lastSyncedAt: null } : {}) },
    });
    if (b.category) await prisma.calendarEvent.updateMany({ where: { syncedCalendarId: cal.id }, data: { category: b.category } });
    res.json({ id: updated.id, selected: updated.selected, category: updated.category });
  }));

  r.post('/sync', handler(async (req, res) => {
    try { res.json({ results: await syncAll(userIdOf(req)) }); } catch (e) { googleErr(e); }
  }));

  r.post('/disconnect', handler(async (req, res) => {
    await disconnect(userIdOf(req));
    res.status(204).end();
  }));
  return r;
}
