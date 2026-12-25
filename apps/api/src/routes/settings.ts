import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { preferencesSchema, profileSchema } from '@lifeos/shared';
import { prisma } from '../lib/prisma';
import { parse } from '../lib/validate';
import { toJson } from '../lib/serialize';
import { handler } from '../lib/asyncHandler';
import { userIdOf } from '../middleware/auth';

export function profileData(input: ReturnType<typeof profileSchema.parse>) {
  const out: Prisma.ProfileUpdateInput = {};
  for (const [k, v] of Object.entries(input)) if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  return out;
}

export function preferencesData(input: ReturnType<typeof preferencesSchema.parse>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (v === undefined) continue;
    // JSON columns need DbNull to be cleared.
    out[k] = v === null && (k === 'mealTimes') ? Prisma.DbNull : v;
  }
  return out as Prisma.PreferencesUpdateInput;
}

export function settingsRouter() {
  const r = Router();

  r.get('/profile', handler(async (req, res) => {
    const userId = userIdOf(req);
    const profile = await prisma.profile.upsert({ where: { userId }, update: {}, create: { userId } });
    res.json(toJson(profile));
  }));

  r.patch('/profile', handler(async (req, res) => {
    const userId = userIdOf(req);
    const input = parse(profileSchema, req.body);
    const data = profileData(input);
    const profile = await prisma.profile.upsert({ where: { userId }, update: data, create: { userId, ...(data as object) } });
    res.json(toJson(profile));
  }));

  r.get('/preferences', handler(async (req, res) => {
    const userId = userIdOf(req);
    const prefs = await prisma.preferences.upsert({ where: { userId }, update: {}, create: { userId } });
    res.json(toJson(prefs));
  }));

  r.patch('/preferences', handler(async (req, res) => {
    const userId = userIdOf(req);
    const input = parse(preferencesSchema, req.body);
    const data = preferencesData(input);
    // A new weather city is looked up again on the next forecast.
    if (input.weatherCity !== undefined) Object.assign(data, { weatherLat: null, weatherLon: null });
    const prefs = await prisma.preferences.upsert({ where: { userId }, update: data, create: { userId, ...(data as object) } as Prisma.PreferencesUncheckedCreateInput });
    res.json(toJson(prefs));
  }));

  return r;
}
