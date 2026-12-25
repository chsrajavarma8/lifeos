import { z } from 'zod';
import { localDateSchema, timeOfDaySchema } from './common';

const iso = z.iso.datetime({ offset: true });

export const waterCreateSchema = z.object({
  amountMl: z.number().int().min(10).max(3000),
  /** Defaults to now; the local date is computed in the user's zone. */
  loggedAt: iso.optional(),
});

export const sleepCreateSchema = z.object({
  /** Local date you woke up. */
  date: localDateSchema,
  bedtime: timeOfDaySchema,
  wakeTime: timeOfDaySchema,
  quality: z.number().int().min(1).max(5).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});

export const bodyMetricSchema = z
  .object({
    date: localDateSchema.optional(),
    weightKg: z.number().min(20).max(400).nullable().optional(),
    heightCm: z.number().min(50).max(260).nullable().optional(),
    restingHr: z.number().int().min(25).max(220).nullable().optional(),
    systolic: z.number().int().min(60).max(260).nullable().optional(),
    diastolic: z.number().int().min(30).max(160).nullable().optional(),
    notes: z.string().max(2000).nullable().optional(),
  })
  .refine((v) => v.weightKg ?? v.heightCm ?? v.restingHr ?? v.systolic ?? v.diastolic ?? v.notes, { message: 'Enter at least one measurement' })
  .refine((v) => (v.systolic == null) === (v.diastolic == null), { message: 'Blood pressure needs both numbers', path: ['diastolic'] });

export const wellnessSchema = z.object({
  date: localDateSchema.optional(),
  energy: z.number().int().min(1).max(5).nullable().optional(),
  mood: z.number().int().min(1).max(5).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});

export const stepsSchema = z.object({
  date: localDateSchema,
  steps: z.number().int().min(0).max(150000),
  activeMinutes: z.number().int().min(0).max(1440).nullable().optional(),
});

export const ACTIVITY_TYPES = ['WALK', 'RUN', 'CYCLE', 'SWIM', 'SPORT', 'OTHER'] as const;
export const activitySchema = z.object({
  date: localDateSchema,
  type: z.enum(ACTIVITY_TYPES).default('WALK'),
  startTime: timeOfDaySchema.optional(),
  durationMin: z.number().int().min(1).max(1440),
  distanceKm: z.number().min(0).max(300).nullable().optional(),
  steps: z.number().int().min(0).max(150000).nullable().optional(),
  brisk: z.boolean().optional(),
  notes: z.string().max(2000).nullable().optional(),
});

export const csvImportSchema = z.object({ csv: z.string().min(1).max(2_000_000), dryRun: z.boolean().default(true) });

export const habitCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().max(500).nullable().optional(),
  icon: z.string().max(8).nullable().optional(),
  color: z.string().max(20).nullable().optional(),
  daysOfWeek: z.array(z.number().int().min(1).max(7)).min(1, { message: 'Pick at least one day' }).max(7).default([1, 2, 3, 4, 5, 6, 7]),
  targetCount: z.number().int().min(1).max(50).default(1),
  startDate: localDateSchema.optional(),
  goalId: z.string().nullable().optional(),
});
export const habitUpdateSchema = habitCreateSchema.partial();

export const habitLogSchema = z.object({
  date: localDateSchema,
  completed: z.boolean(),
  note: z.string().max(500).nullable().optional(),
});
