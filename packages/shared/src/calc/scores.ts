/**
 * Daily scores. Every function returns `null` when there is no data, so the UI can show
 * "No data yet" instead of a misleading 0.
 */

/** Ratio as a percentage capped at 100, or null when the target is unusable. */
export function cappedPercent(value: number, target: number | null | undefined): number | null {
  if (target === null || target === undefined || !(target > 0)) return null;
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.min(100, (value / target) * 100);
}

function average(parts: Array<number | null>): number | null {
  const present = parts.filter((p): p is number => p !== null);
  if (present.length === 0) return null;
  return present.reduce((a, b) => a + b, 0) / present.length;
}

export interface HealthInput {
  /** ml drunk today; null when nothing was logged. */
  waterMl: number | null;
  waterTargetMl: number | null;
  /** minutes slept last night; null when no sleep log. */
  sleepMin: number | null;
  sleepTargetMin: number | null;
}

/** Health % = average of available parts: water/target, sleep/target, each capped at 100. */
export function healthScore(i: HealthInput): number | null {
  return average([
    i.waterMl === null ? null : cappedPercent(i.waterMl, i.waterTargetMl),
    i.sleepMin === null ? null : cappedPercent(i.sleepMin, i.sleepTargetMin),
  ]);
}
export const HEALTH_FORMULA =
  'Average of the parts you have data for: water ÷ water target, and sleep ÷ sleep target. Each part is capped at 100%.';

export type TaskState = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'POSTPONED';

/** Productivity % = completed / tasks planned for today. Postponed tasks are not counted. */
export function productivityScore(tasks: Array<{ status: TaskState }>): number | null {
  const counted = tasks.filter((t) => t.status !== 'POSTPONED');
  if (counted.length === 0) return null;
  const done = counted.filter((t) => t.status === 'COMPLETED').length;
  return (done / counted.length) * 100;
}
export const PRODUCTIVITY_FORMULA =
  'Completed tasks ÷ tasks planned for today. Postponed tasks are left out.';

/** Habits % = completed / habits scheduled today. Paused habits are not counted. */
export function habitsScore(habits: Array<{ scheduledToday: boolean; paused: boolean; completed: boolean }>): number | null {
  const counted = habits.filter((h) => h.scheduledToday && !h.paused);
  if (counted.length === 0) return null;
  return (counted.filter((h) => h.completed).length / counted.length) * 100;
}
export const HABITS_FORMULA = 'Completed habits ÷ habits scheduled today. Paused habits are left out.';

export interface FitnessInput {
  steps: number | null;
  stepsTarget: number | null;
  /** 'none' = no workout planned, 'rest' = planned rest day. */
  workout: 'none' | 'rest' | 'planned-done' | 'planned-not-done';
}

/**
 * Fitness % = average of available parts: steps/target, and planned workout done.
 * A rest day (or no planned workout) adds no part, so it never lowers the score.
 */
export function fitnessScore(i: FitnessInput): number | null {
  const workoutPart =
    i.workout === 'planned-done' ? 100 : i.workout === 'planned-not-done' ? 0 : null;
  return average([i.steps === null ? null : cappedPercent(i.steps, i.stepsTarget), workoutPart]);
}
export const FITNESS_FORMULA =
  'Average of the parts you have data for: steps ÷ step target (capped at 100%), and whether a planned workout was done. A rest day does not lower the score.';

/** Daily Progress % = average of the four scores that have data; null if none do. */
export function dailyProgress(scores: {
  health: number | null;
  productivity: number | null;
  habits: number | null;
  fitness: number | null;
}): number | null {
  return average([scores.health, scores.productivity, scores.habits, scores.fitness]);
}
export const DAILY_PROGRESS_FORMULA =
  'Average of Health, Productivity, Habits and Fitness, using only the scores that have data today.';
