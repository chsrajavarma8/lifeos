import { z } from 'zod';
import { localDateSchema, timeOfDaySchema, timeZoneSchema } from './common';

const opt = <T extends z.ZodType>(s: T) => s.nullable().optional();

export const profileSchema = z.object({
  name: opt(z.string().trim().min(1).max(80)),
  age: opt(z.number().int().min(5).max(120)),
  heightCm: opt(z.number().min(50).max(260)),
  timeZone: timeZoneSchema.optional(),
  language: z.enum(['en']).optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).optional(),
});
export type ProfileInput = z.infer<typeof profileSchema>;

export const MEAL_KEYS = ['breakfast', 'morningSnack', 'lunch', 'eveningSnack', 'dinner'] as const;
export const mealTimesSchema = z.object(Object.fromEntries(MEAL_KEYS.map((k) => [k, timeOfDaySchema.optional()])) as Record<(typeof MEAL_KEYS)[number], z.ZodOptional<typeof timeOfDaySchema>>);

export const FITNESS_GOALS = ['general_health', 'lose_fat', 'build_muscle', 'endurance', 'flexibility', 'strength'] as const;
export const FITNESS_LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
export const DIETS = ['no_preference', 'vegetarian', 'eggetarian', 'non_vegetarian', 'vegan', 'jain'] as const;

export const preferencesSchema = z.object({
  waterTargetMl: opt(z.number().int().min(250).max(8000)),
  glassSizeMl: z.number().int().min(50).max(1000).optional(),
  sleepTargetMin: opt(z.number().int().min(240).max(720)),
  stepsTarget: opt(z.number().int().min(500).max(50000)),
  activeMinutesTarget: opt(z.number().int().min(5).max(600)),
  weeklyWorkoutsTarget: opt(z.number().int().min(0).max(14)),
  studyMinutesPerWeek: opt(z.number().int().min(0).max(6000)),
  // Guard rail: no extreme calorie targets.
  calorieTarget: opt(z.number().int().min(1200, { message: 'Targets below 1200 kcal need guidance from a doctor or dietitian' }).max(4500)),
  proteinTargetG: opt(z.number().int().min(10).max(300)),
  wakeTime: opt(timeOfDaySchema),
  sleepTime: opt(timeOfDaySchema),
  workStart: opt(timeOfDaySchema),
  workEnd: opt(timeOfDaySchema),
  workDays: z.array(z.number().int().min(1).max(7)).max(7).optional(),
  /** 7 = weeks start on Sunday, 1 = Monday. */
  weekStart: z.union([z.literal(1), z.literal(7)]).optional(),
  animationsEnabled: z.boolean().optional(),
  eventReminderMin: opt(z.number().int().min(0).max(1440)),
  waterReminderMin: opt(z.number().int().min(30).max(480)),
  weatherCity: z.string().trim().min(2).max(80).optional(),
  preferredWorkoutTime: opt(timeOfDaySchema),
  mealTimes: opt(mealTimesSchema),
  freeTime: opt(z.string().max(500)),
  fitnessGoal: opt(z.enum(FITNESS_GOALS)),
  fitnessLevel: opt(z.enum(FITNESS_LEVELS)),
  experience: opt(z.string().max(300)),
  equipment: z.array(z.string().max(60)).max(30).optional(),
  gymAccess: opt(z.boolean()),
  recoveryNeeds: opt(z.string().max(500)),
  walkingPreference: opt(z.string().max(200)),
  diet: opt(z.enum(DIETS)),
  foodRestrictions: z.array(z.string().max(60)).max(30).optional(),
  foodBudgetMinor: opt(z.number().int().min(0)),
  healthConsiderations: opt(z.string().max(1000)),
  personalDevelopment: opt(z.string().max(1000)),
  notificationsEnabled: z.boolean().optional(),
  quietHoursRespect: z.boolean().optional(),
  aiExcludeHealth: z.boolean().optional(),
  aiExcludeFinance: z.boolean().optional(),
});
export type PreferencesInput = z.infer<typeof preferencesSchema>;

export const ONBOARDING_STEPS = ['profile', 'routine', 'health', 'habits', 'calendar', 'goals'] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

export const onboardingGoalSchema = z.object({
  category: z.enum(['ACADEMIC', 'CAREER', 'FITNESS', 'FINANCIAL', 'PERSONAL']),
  title: z.string().trim().min(1).max(160),
  targetDate: localDateSchema.nullable().optional(),
});

export const onboardingStepSchema = z.object({
  skipped: z.boolean().optional(),
  profile: profileSchema.extend({ weightKg: opt(z.number().min(20).max(400)) }).optional(),
  preferences: preferencesSchema.optional(),
  /** Free-text notes for this step (e.g. current habits). */
  notes: z.record(z.string(), z.string().max(1000)).optional(),
  wantedHabits: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  goals: z.array(onboardingGoalSchema).max(20).optional(),
});
export type OnboardingStepInput = z.infer<typeof onboardingStepSchema>;

export const onboardingFinishSchema = z.object({
  /** Names of wanted habits the user confirmed to create. */
  createHabits: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  /** Indexes of onboarding goals the user confirmed to create. */
  createGoals: z.array(onboardingGoalSchema).max(20).default([]),
});
