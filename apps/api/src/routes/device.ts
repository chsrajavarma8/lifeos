import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import express, { Router } from 'express';
import helmet from 'helmet';
import { z } from 'zod';
import { localDateSchema } from '@lifeos/shared';
import { prisma } from '../lib/prisma';
import { parse } from '../lib/validate';
import { handler } from '../lib/asyncHandler';
import { badRequest, notFound } from '../lib/errors';
import { errorHandler } from '../middleware/error';
import { userIdOf } from '../middleware/auth';
import { randomToken, sha256 } from '../lib/crypto';
import { env } from '../env';
import { parseAppleHealthFile, saveDailyActivity } from '../services/appleHealth';
import { deviceKeyPrefix, deviceSyncRouter } from '../services/deviceSync';

const MAX_UPLOAD = 2 * 1024 ** 3; // 2 GB
const MAX_DEVICES = 10;

const newDeviceKey = () => `lfd_${randomToken(24)}`;
const deviceSelect = { id: true, name: true, tokenPrefix: true, lastUsedAt: true, lastHealthAt: true, lastCalendarAt: true, lastStatus: true, lastError: true, rotatedAt: true, createdAt: true } as const;
type DeviceRow = { id: string; name: string; tokenPrefix: string; lastUsedAt: Date | null; lastHealthAt: Date | null; lastCalendarAt: Date | null; lastStatus: string | null; lastError: string | null; rotatedAt: Date | null; createdAt: Date };
const iso = (d: Date | null) => d?.toISOString() ?? null;
/** What the settings page sees: never the key, only its first characters. */
const deviceView = (d: DeviceRow) => ({
  id: d.id, name: d.name, keyHint: d.tokenPrefix ? `${d.tokenPrefix}…` : 'lfd_…',
  status: !d.lastUsedAt ? 'waiting' : d.lastStatus === 'error' ? 'error' : 'ok',
  lastError: d.lastStatus === 'error' ? d.lastError : null,
  lastUsedAt: iso(d.lastUsedAt), lastHealthAt: iso(d.lastHealthAt), lastCalendarAt: iso(d.lastCalendarAt), rotatedAt: iso(d.rotatedAt), createdAt: d.createdAt.toISOString(),
});

/** Apple Health import (upload), devices and their sync history, for the signed-in user. */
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
    const [devices, calCount, lastSteps] = await Promise.all([
      prisma.deviceToken.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, select: deviceSelect }),
      prisma.calendarEvent.count({ where: { userId, source: 'device' } }),
      prisma.dailySteps.findFirst({ where: { userId, source: 'device' }, orderBy: { updatedAt: 'desc' }, select: { updatedAt: true, date: true, steps: true, activeEnergyKcal: true, distanceKm: true } }),
    ]);
    const lastCalendarAt = devices.reduce<Date | null>((a, d) => (d.lastCalendarAt && (!a || d.lastCalendarAt > a) ? d.lastCalendarAt : a), null);
    res.json({
      receiver: { enabled: Boolean(env.DEVICE_SYNC_PORT), port: env.DEVICE_SYNC_PORT ?? null, urls: env.DEVICE_SYNC_PORT ? lan.map((a) => `http://${a}:${env.DEVICE_SYNC_PORT}/device/health`) : [] },
      devices: devices.map(deviceView),
      calendar: { events: calCount, lastAt: lastCalendarAt?.toISOString() ?? null },
      lastReceived: lastSteps && { at: lastSteps.updatedAt.toISOString(), date: lastSteps.date.toISOString().slice(0, 10), steps: lastSteps.steps, activeEnergyKcal: lastSteps.activeEnergyKcal, distanceKm: lastSteps.distanceKm },
    });
  }));

  /** Register a device. The key is returned once, here, and never again. */
  r.post('/devices', handler(async (req, res) => {
    const userId = userIdOf(req);
    const { name } = parse(z.object({ name: z.string().trim().min(1, 'Give the device a name').max(60) }), req.body);
    if ((await prisma.deviceToken.count({ where: { userId } })) >= MAX_DEVICES) throw badRequest(`You already have ${MAX_DEVICES} devices. Revoke one first.`);
    const token = newDeviceKey();
    const row = await prisma.deviceToken.create({ data: { userId, name, tokenHash: sha256(token), tokenPrefix: deviceKeyPrefix(token) }, select: deviceSelect });
    res.status(201).json({ device: deviceView(row), token });
  }));

  r.patch('/devices/:id', handler(async (req, res) => {
    const userId = userIdOf(req);
    const { name } = parse(z.object({ name: z.string().trim().min(1, 'Give the device a name').max(60) }), req.body);
    const upd = await prisma.deviceToken.updateMany({ where: { id: String(req.params.id), userId }, data: { name } });
    if (upd.count === 0) throw notFound('Device');
    res.json({ ok: true });
  }));

  /** New key for the same device: the old key stops working at once; history and data stay. */
  r.post('/devices/:id/regenerate', handler(async (req, res) => {
    const userId = userIdOf(req);
    const token = newDeviceKey();
    const upd = await prisma.deviceToken.updateMany({ where: { id: String(req.params.id), userId }, data: { tokenHash: sha256(token), tokenPrefix: deviceKeyPrefix(token), rotatedAt: new Date(), lastStatus: null, lastError: null } });
    if (upd.count === 0) throw notFound('Device');
    const row = await prisma.deviceToken.findUniqueOrThrow({ where: { id: String(req.params.id) }, select: deviceSelect });
    res.json({ device: deviceView(row), token });
  }));

  /** Revoke: the key stops working. Data it sent stays; its history keeps the device name. */
  r.delete('/devices/:id', handler(async (req, res) => {
    const del = await prisma.deviceToken.deleteMany({ where: { id: String(req.params.id), userId: userIdOf(req) } });
    if (del.count === 0) throw notFound('Device');
    res.status(204).end();
  }));

  r.get('/sync-log', handler(async (req, res) => {
    const userId = userIdOf(req);
    const { kind } = parse(z.object({ kind: z.enum(['HEALTH', 'CALENDAR']).optional() }), req.query);
    const logs = await prisma.deviceSyncLog.findMany({ where: { userId, ...(kind ? { kind } : {}) }, orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, deviceName: true, kind: true, ok: true, message: true, createdAt: true } });
    res.json({ logs: logs.map((l) => ({ ...l, createdAt: l.createdAt.toISOString() })) });
  }));
  return r;
}

/**
 * The optional iPhone Shortcut receiver on your Wi-Fi (laptop only, DEVICE_SYNC_PORT): a separate tiny
 * server so the phone can reach only these two routes. The hosted site serves the same routes at
 * https://<your site>/api/device/health and /api/device/calendar, which work from any network.
 */
export function createDeviceApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', false);
  app.use(helmet());
  app.use('/device', deviceSyncRouter());
  app.use((_req, res) => { res.status(404).json({ error: { code: 'not_found', message: 'Not found' } }); });
  app.use(errorHandler);
  return app;
}
