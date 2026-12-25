import { z } from 'zod';
import { localDateSchema, timeOfDaySchema } from './common';

export const EXERCISE_CATEGORIES = ['CHEST', 'BACK', 'SHOULDERS', 'BICEPS', 'TRICEPS', 'LEGS', 'ABS', 'CARDIO', 'FULL_BODY', 'STRETCHING', 'YOGA'] as const;
export const MEAL_SLOTS = ['BREAKFAST', 'MORNING_SNACK', 'LUNCH', 'EVENING_SNACK', 'DINNER'] as const;
export type MealSlotKey = (typeof MEAL_SLOTS)[number];

const n = (max: number) => z.number().min(0).max(max).nullable().optional();

export const exerciseCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  category: z.enum(EXERCISE_CATEGORIES),
  equipment: z.string().max(60).nullable().optional(),
  description: z.string().max(1000).nullable().optional(),
  measure: z.enum(['reps', 'time', 'distance']).default('reps'),
});

export const routineExerciseSchema = z.object({
  exerciseId: z.string().min(1),
  targetSets: z.number().int().min(1).max(20).nullable().optional(),
  targetReps: z.number().int().min(1).max(200).nullable().optional(),
  targetWeightKg: n(500),
  targetDurationSec: z.number().int().min(1).max(36000).nullable().optional(),
  restSec: z.number().int().min(0).max(900).nullable().optional(),
});
export const routineCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  notes: z.string().max(1000).nullable().optional(),
  daysOfWeek: z.array(z.number().int().min(1).max(7)).max(7).default([]),
  exercises: z.array(routineExerciseSchema).max(30).default([]),
});
export const routineUpdateSchema = routineCreateSchema.partial();

export const workoutCreateSchema = z.object({
  date: localDateSchema,
  title: z.string().trim().min(1).max(80).optional(),
  routineId: z.string().nullable().optional(),
  isRestDay: z.boolean().default(false),
  /** PLANNED = in progress or scheduled; COMPLETED once finished. */
  status: z.enum(['PLANNED', 'COMPLETED', 'SKIPPED']).default('PLANNED'),
  startTime: timeOfDaySchema.optional(),
  durationMin: z.number().int().min(1).max(600).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});
export const workoutUpdateSchema = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  status: z.enum(['PLANNED', 'COMPLETED', 'SKIPPED']).optional(),
  durationMin: z.number().int().min(1).max(600).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});

export const setCreateSchema = z.object({
  exerciseId: z.string().min(1),
  reps: z.number().int().min(0).max(1000).nullable().optional(),
  weightKg: n(500),
  durationSec: z.number().int().min(0).max(36000).nullable().optional(),
  distanceKm: n(300),
  completed: z.boolean().default(true),
});
export const setUpdateSchema = setCreateSchema.omit({ exerciseId: true }).partial();

// ── Nutrition ──
const nutr = {
  calories: z.number().min(0).max(5000),
  proteinG: z.number().min(0).max(500),
  carbsG: z.number().min(0).max(1000),
  fatG: z.number().min(0).max(500),
  fibreG: z.number().min(0).max(200),
};
export const foodCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  servingDesc: z.string().trim().min(1).max(60),
  servingGrams: z.number().min(1).max(2000).nullable().optional(),
  ...nutr,
  tags: z.array(z.string().max(30)).max(10).default([]),
});

export const mealItemCreateSchema = z
  .object({
    date: localDateSchema,
    slot: z.enum(MEAL_SLOTS),
    servings: z.number().min(0.25).max(20).default(1),
    foodItemId: z.string().optional(),
    custom: z.object({ name: z.string().trim().min(1).max(100), ...nutr }).optional(),
  })
  .refine((v) => Boolean(v.foodItemId) !== Boolean(v.custom), { message: 'Choose a food or enter a custom one' });
export const mealItemUpdateSchema = z.object({ servings: z.number().min(0.25).max(20) });

export const planItemCreateSchema = z.object({
  date: localDateSchema,
  slot: z.enum(MEAL_SLOTS),
  foodItemId: z.string().min(1),
  servings: z.number().min(0.25).max(20).default(1),
});
export const groceryCreateSchema = z.object({ name: z.string().trim().min(1).max(100), quantity: z.string().max(60).nullable().optional() });
export const groceryUpdateSchema = z.object({ checked: z.boolean().optional(), name: z.string().trim().min(1).max(100).optional(), quantity: z.string().max(60).nullable().optional() });
