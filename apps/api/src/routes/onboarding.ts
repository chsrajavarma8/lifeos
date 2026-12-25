import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { ONBOARDING_STEPS, localDateToDbDate, todayLocal, onboardingFinishSchema, onboardingStepSchema } from '@lifeos/shared';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { parse } from '../lib/validate';
import { toJson } from '../lib/serialize';
import { handler } from '../lib/asyncHandler';
import { userIdOf } from '../middleware/auth';
import { userContext } from '../lib/userContext';
import { preferencesData, profileData } from './settings';

const stepParam = z.enum(ONBOARDING_STEPS);

export function onboardingRouter() {
  const r = Router();

  r.get('/', handler(async (req, res) => {
    const userId = userIdOf(req);
    const state = await prisma.onboardingState.upsert({ where: { userId }, update: {}, create: { userId } });
    res.json(toJson(state));
  }));

  /** Save one step: answers are stored for resuming, and applied to profile/preferences immediately. */
  r.put('/steps/:step', handler(async (req, res) => {
    const userId = userIdOf(req);
    const step = parse(stepParam, req.params.step);
    const input = parse(onboardingStepSchema, req.body);
    const ctx = await userContext(userId);
    const state = await prisma.onboardingState.upsert({ where: { userId }, update: {}, create: { userId } });
    const answers = { ...((state.answers as Record<string, unknown>) ?? {}), [step]: input };
    const index = ONBOARDING_STEPS.indexOf(step);

    await prisma.$transaction(async (tx) => {
      if (!input.skipped && input.profile) {
        const { weightKg, ...profile } = input.profile;
        await tx.profile.upsert({ where: { userId }, update: profileData(profile), create: { userId, ...(profileData(profile) as object) } });
        if (weightKg) {
          const tz = profile.timeZone ?? ctx.timeZone;
          const today = todayLocal(tz);
          await tx.bodyMetric.create({ data: { userId, date: localDateToDbDate(today), measuredAt: new Date(), weightKg, heightCm: profile.heightCm ?? null, source: 'manual' } });
        }
      }
      if (!input.skipped && input.preferences) {
        const data = preferencesData(input.preferences);
        await tx.preferences.upsert({ where: { userId }, update: data, create: { userId, ...(data as object) } as Prisma.PreferencesUncheckedCreateInput });
      }
      await tx.onboardingState.update({
        where: { userId },
        data: {
          answers: answers as Prisma.InputJsonValue,
          currentStep: Math.max(state.currentStep, index + 1),
          completedSteps: input.skipped ? state.completedSteps.filter((s) => s !== step) : [...new Set([...state.completedSteps, step])],
          skippedSteps: input.skipped ? [...new Set([...state.skippedSteps, step])] : state.skippedSteps.filter((s) => s !== step),
        },
      });
    });
    const updated = await prisma.onboardingState.findUniqueOrThrow({ where: { userId } });
    res.json(toJson(updated));
  }));

  /** Finish: create only the habits and goals the user confirmed on the review screen. */
  r.post('/finish', handler(async (req, res) => {
    const userId = userIdOf(req);
    const input = parse(onboardingFinishSchema, req.body);
    const ctx = await userContext(userId);
    await prisma.$transaction(async (tx) => {
      for (const name of input.createHabits) {
        await tx.habit.create({ data: { userId, name, startDate: localDateToDbDate(ctx.today) } });
      }
      for (const g of input.createGoals) {
        await tx.goal.create({ data: { userId, category: g.category, title: g.title, targetDate: g.targetDate ? localDateToDbDate(g.targetDate) : null } });
      }
      await tx.onboardingState.update({ where: { userId }, data: { completedAt: new Date(), currentStep: ONBOARDING_STEPS.length } });
    });
    res.json(toJson(await prisma.onboardingState.findUniqueOrThrow({ where: { userId } })));
  }));

  /** Skip the whole wizard for now; it can be resumed from Settings. */
  r.post('/dismiss', handler(async (req, res) => {
    const userId = userIdOf(req);
    const state = await prisma.onboardingState.update({ where: { userId }, data: { completedAt: new Date() } });
    res.json(toJson(state));
  }));

  r.post('/restart', handler(async (req, res) => {
    const userId = userIdOf(req);
    const state = await prisma.onboardingState.update({ where: { userId }, data: { completedAt: null, currentStep: 0 } });
    res.json(toJson(state));
  }));

  return r;
}
