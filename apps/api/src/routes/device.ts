import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import express, { Router } from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { localDateSchema, todayLocal } from '@lifeos/shared';
import { prisma } from '../lib/prisma';
import { parse } from '../lib/validate';
import { handler } from '../lib/asyncHandler';
import { AppError, badRequest, notFound } from '../lib/errors';
import { errorHandler } from '../middleware/error';
import { userIdOf } from '../middleware/auth';
import { randomToken, sha256 } from '../lib/crypto';
import { logger } from '../lib/logger';
import { env } from '../env';
import { parseAppleHealthFile, saveDailyActivity } from '../services/appleHealth';
import { saveIphoneCalendar } from '../services/iphoneCalendar';

const MAX_UPLOAD = 2 * 1024 ** 3; // 2 GB

/** Apple Health import (upload) and iPhone Shortcut tokens, for the signed-in user. */
export function deviceRouter() {
  const r = Router();

  // Body: the export.zip (or export.xml) as raw bytes. ?dryRun=true previews without saving.
  r.post('/apple-import', handler(async (req, res) => {
    const userId = userIdOf(req);
    const q = parse(z.object({ dryRun: z.enum(['true', 'false']).optional(), since: localDateSchema.optional() }), req.query);
    const tmp = path.join(os.tmpdir(), `lifeos-health-${randomToken(8)}`);
    let size = 0;
    const counter = new Transform({ transform(chunk: Buffer, _e, cb) { size += chunk.length; cb(size > MAX_UPLOAD ? new Error('too_big') : null, chunk); } });
    try {
      try { await pipeline(req, counter, fs.createWriteStream(tmp)); }
      catch (e) { throw (e as Error).message === 'too_big' ? badRequest('That file is larger than 2 GB.') : badRequest('The upload did not finish. Try again.'); }
      if (size === 0) throw badRequest('Choose your Apple Health export file first.');
      const head = Buffer.alloc(2);
      const fd = fs.openSync(tmp, 'r'); fs.readSync(fd, head, 0, 2, 0); fs.closeSync(fd);
      const kind = head.toString('latin1') === 'PK' ? 'zip' : 'xml';
      let parsed;
      try { parsed = await parseAppleHealthFile(tmp, kind, q.since); }
      catch (e) { throw badRequest((e as Error).message || 'Could not read that file.'); }
      if (parsed.records === 0) throw badRequest('No steps or activity found in that file. Make sure it is the Apple Health export.');
      const preview = { days: parsed.days.length, records: parsed.records, from: parsed.days[0]?.date ?? null, to: parsed.days.at(-1)?.date ?? null, lastDays: parsed.days.slice(-7) };
      if (q.dryRun === 'true') { res.json({ dryRun: true, ...preview }); return; }
      const saved = await saveDailyActivity(userId, parsed.days, 'import');
      res.json({ dryRun: false, ...preview, ...saved });
    } finally {
      fs.rm(tmp, { force: true }, () => {});
    }
  }));

  r.get('/info', handler(async (req, res) => {
    const userId = userIdOf(req);
    const lan = Object.values(os.networkInterfaces()).flat().filter((i): i is os.NetworkInterfaceInfo => Boolean(i && i.family === 'IPv4' && !i.internal)).map((i) => i.address);
    const tokens = await prisma.deviceToken.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, select: { id: true, name: true, lastUsedAt: true, createdAt: true } });
    const lastCal = await prisma.calendarEvent.findFirst({ where: { userId, source: 'device' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
    const calCount = await prisma.calendarEvent.count({ where: { userId, source: 'device' } });
    const last = await prisma.dailySteps.findFirst({ where: { userId, source: 'device' }, orderBy: { updatedAt: 'desc' }, select: { updatedAt: true, date: true, steps: true, activeEnergyKcal: true } });
    res.json({
      receiver: { enabled: Boolean(env.DEVICE_SYNC_PORT), port: env.DEVICE_SYNC_PORT ?? null, urls: env.DEVICE_SYNC_PORT ? lan.map((a) => `http://${a}:${env.DEVICE_SYNC_PORT}/device/health`) : [] },
      tokens,
      calendar: { events: calCount, lastAt: lastCal?.createdAt.toISOString() ?? null },
      lastReceived: last && { at: last.updatedAt.toISOString(), steps: last.steps, activeEnergyKcal: last.activeEnergyKcal },
    });
  }));

  r.post('/tokens', handler(async (req, res) => {
    const userId = userIdOf(req);
    const { name } = parse(z.object({ name: z.string().trim().min(1).max(60) }), req.body);
    if ((await prisma.deviceToken.count({ where: { userId } })) >= 5) throw badRequest('You already have 5 device tokens. Remove one first.');
    const token = `lfd_${randomToken(24)}`;
    const row = await prisma.deviceToken.create({ data: { userId, name, tokenHash: sha256(token) } });
    // The token is shown once and never stored in plain text.
    res.status(201).json({ id: row.id, name: row.name, token });
  }));

  r.delete('/tokens/:id', handler(async (req, res) => {
    const del = await prisma.deviceToken.deleteMany({ where: { id: String(req.params.id), userId: userIdOf(req) } });
    if (del.count === 0) throw notFound('Device token');
    res.status(204).end();
  }));
  return r;
}

const num = (max: number) => z.union([z.number(), z.string().trim().regex(/^\d+([.,]\d+)?$/).transform((s) => Number(s.replace(',', '.')))]).pipe(z.number().min(0).max(max));

export const devicePayload = z.object({
  date: localDateSchema.optional(),
  steps: num(200_000),
  activeEnergyKcal: num(20_000).optional(),
  distanceKm: num(500).optional(),
  exerciseMin: num(1440).optional(),
  flights: num(2000).optional(),
});

/**
 * The iPhone Shortcut receiver: a separate tiny server (DEVICE_SYNC_PORT) so the phone on your Wi-Fi can reach
 * only this one route. Everything else stays on 127.0.0.1. It needs a device token and accepts nothing else.
 */
export function createDeviceApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', false);
  app.use(helmet());
  app.use(rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false }));
  const device = async (req: express.Request) => {
    const auth = req.headers.authorization ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const row = token ? await prisma.deviceToken.findUnique({ where: { tokenHash: sha256(token) }, include: { user: { include: { profile: true } } } }) : null;
    if (!row) throw new AppError(401, 'unauthorized', 'Unknown device token. Create one in LIFEOS → Settings → iPhone.');
    return row;
  };

  // Calendar events from the iPhone's Calendar app (a month of events fits easily in 512 KB).
  app.post('/device/calendar', express.json({ limit: '512kb' }), handler(async (req, res) => {
    const row = await device(req);
    const tz = row.user.profile?.timeZone ?? 'Asia/Kolkata';
    const r = await saveIphoneCalendar(row.userId, tz, req.body);
    await prisma.deviceToken.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } });
    logger.info({ saved: r.saved, skipped: r.skipped }, 'iphone calendar received');
    res.json({ ok: true, ...r, message: `LIFEOS saved ${r.saved} ${r.saved === 1 ? 'event' : 'events'} from ${r.from} to ${r.to}.` });
  }));

  app.post('/device/health', express.json({ limit: '16kb' }), handler(async (req, res) => {
    const row = await device(req);
    const b = parse(devicePayload, req.body);
    const date = b.date ?? todayLocal(row.user.profile?.timeZone ?? 'Asia/Kolkata');
    await saveDailyActivity(row.userId, [{ date, steps: b.steps, kcal: b.activeEnergyKcal ?? null, km: b.distanceKm ?? null, exerciseMin: b.exerciseMin ?? null, flights: b.flights ?? null }], 'device');
    await prisma.deviceToken.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } });
    logger.info('device health received');
    res.json({ ok: true, date, message: `LIFEOS saved ${Math.round(b.steps)} steps for ${date}.` });
  }));
  app.use((_req, res) => { res.status(404).json({ error: { code: 'not_found', message: 'Not found' } }); });
  app.use(errorHandler);
  return app;
}
