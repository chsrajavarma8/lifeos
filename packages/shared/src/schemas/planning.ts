import { z } from 'zod';
import { localDateSchema, timeOfDaySchema } from './common';

export const TASK_STATUSES = ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'POSTPONED'] as const;
export const EVENT_CATEGORIES = ['COLLEGE', 'PERSONAL', 'HEALTH', 'GYM', 'WORK', 'MEETINGS', 'REMINDERS', 'IMPORTANT_DATES'] as const;
export const BLOCK_KINDS = ['CLASS', 'EVENT', 'SLEEP', 'MEAL', 'STUDY', 'REVISION', 'WORK', 'TASK', 'FITNESS', 'HABIT', 'BREAK', 'PERSONAL', 'BUFFER'] as const;

export const taskCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  notes: z.string().max(4000).nullable().optional(),
  status: z.enum(TASK_STATUSES).default('NOT_STARTED'),
  priority: z.number().int().min(1).max(3).default(2),
  topRank: z.number().int().min(1).max(3).nullable().optional(),
  date: localDateSchema.nullable().optional(),
  dueAt: z.iso.datetime().nullable().optional(),
  estimateMin: z.number().int().min(5).max(720).nullable().optional(),
  category: z.string().max(40).nullable().optional(),
  goalId: z.string().nullable().optional(),
});
export const taskUpdateSchema = taskCreateSchema.partial();

export const eventCreateSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().max(4000).nullable().optional(),
    location: z.string().max(300).nullable().optional(),
    category: z.enum(EVENT_CATEGORIES).default('PERSONAL'),
    allDay: z.boolean().default(false),
    /** Local start date; with allDay, the first day. */
    date: localDateSchema,
    /** Last day for all-day events (inclusive). */
    endDate: localDateSchema.optional(),
    startTime: timeOfDaySchema.optional(),
    endTime: timeOfDaySchema.optional(),
    recurrence: z.array(z.string().max(300)).max(10).default([]),
    isBusy: z.boolean().default(true),
  })
  .refine((e) => e.allDay || (e.startTime && e.endTime), { message: 'Start and end time are needed', path: ['startTime'] });
export const eventUpdateSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(4000).nullable().optional(),
  location: z.string().max(300).nullable().optional(),
  category: z.enum(EVENT_CATEGORIES).optional(),
  allDay: z.boolean().optional(),
  date: localDateSchema.optional(),
  endDate: localDateSchema.optional(),
  startTime: timeOfDaySchema.optional(),
  endTime: timeOfDaySchema.optional(),
  recurrence: z.array(z.string().max(300)).max(10).optional(),
  isBusy: z.boolean().optional(),
});

export const IMPORTANT_DATE_KINDS = ['BIRTHDAY', 'ANNIVERSARY', 'COLLEGE', 'PERSONAL', 'FINANCIAL', 'HEALTH', 'FITNESS', 'DEADLINE', 'OTHER'] as const;
export const importantDateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  date: localDateSchema,
  kind: z.enum(IMPORTANT_DATE_KINDS).default('OTHER'),
  recursYearly: z.boolean().default(false),
  notes: z.string().max(2000).nullable().optional(),
});

export const blockCreateSchema = z.object({
  date: localDateSchema,
  startTime: timeOfDaySchema,
  /** Minutes; may cross midnight. */
  durationMin: z.number().int().min(5).max(24 * 60),
  kind: z.enum(BLOCK_KINDS),
  title: z.string().trim().min(1).max(200),
  taskId: z.string().nullable().optional(),
});
export const blockUpdateSchema = z.object({
  date: localDateSchema.optional(),
  startTime: timeOfDaySchema.optional(),
  durationMin: z.number().int().min(5).max(24 * 60).optional(),
  title: z.string().trim().min(1).max(200).optional(),
  kind: z.enum(BLOCK_KINDS).optional(),
});

export const proposeSchema = z.object({
  kind: z.enum(['DAY', 'WEEK']),
  date: localDateSchema,
});

export const missedActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('shorter'), minutes: z.number().int().min(5).max(240) }),
  z.object({ action: z.literal('slot'), date: localDateSchema, startTime: timeOfDaySchema }),
  z.object({ action: z.literal('postpone'), date: localDateSchema }),
  z.object({ action: z.literal('drop') }),
]);
