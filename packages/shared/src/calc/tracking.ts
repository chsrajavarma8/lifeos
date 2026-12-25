import { hhmmToMin } from './intervals';

/** Water summary for a day. Every value is null when there is nothing to compare. */
export function waterSummary(consumedMl: number, targetMl: number | null, glassMl = 250) {
  return {
    consumedMl,
    targetMl,
    remainingMl: targetMl === null ? null : Math.max(0, targetMl - consumedMl),
    percent: targetMl ? Math.min(100, (consumedMl / targetMl) * 100) : null,
    glasses: Math.round((consumedMl / glassMl) * 10) / 10,
  };
}

/**
 * Steps for a day without double counting: a daily total (device, import or manual) wins;
 * otherwise the sum of logged walk sessions; otherwise null (no data, not 0).
 */
export function stepsForDay(dailyTotals: number[], sessionSteps: Array<number | null>): number | null {
  if (dailyTotals.length) return Math.max(...dailyTotals);
  const known = sessionSteps.filter((s): s is number => s !== null);
  return known.length ? known.reduce((a, b) => a + b, 0) : null;
}

/** MET values (Compendium of Physical Activities, approximate). */
export const MET = { WALK: 3.5, BRISK_WALK: 4.3, RUN: 9.8, CYCLE: 7.5, SWIM: 6.0, SPORT: 6.0, OTHER: 4.0, STRENGTH: 5.0, YOGA: 2.5 } as const;

/**
 * Estimated calories = MET × weight (kg) × hours. Returns null without a weight, because a
 * guessed weight would give a misleading number. Always shown as "Estimated".
 */
export function estimateCalories(met: number, weightKg: number | null, minutes: number): number | null {
  if (!weightKg || weightKg <= 0 || minutes <= 0) return null;
  return Math.round(met * weightKg * (minutes / 60));
}
export const CALORIES_FORMULA = 'Estimated calories = activity MET × your latest weight (kg) × hours. Shown only when a weight has been logged. It is an estimate, not a measurement.';

/** Bedtime as minutes on a continuous scale around midnight (18:00 -> -360, 01:00 -> 60). */
export function bedtimeMinutes(hhmm: string): number {
  const m = hhmmToMin(hhmm);
  return m >= 12 * 60 ? m - 1440 : m;
}

export interface SleepEntry { date: string; durationMin: number; bedtime: string; wake: string; quality: number | null }

/** Weekly/monthly sleep analysis. Null fields mean "not enough data". */
export function sleepStats(entries: SleepEntry[], targetMin: number | null, preferredBedtime: string | null) {
  const n = entries.length;
  if (n === 0) return { nights: 0, avgDurationMin: null, avgBedtime: null, consistencyMin: null, avgQuality: null, metTargetNights: null, suggestion: null as string | null };
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const beds = entries.map((e) => bedtimeMinutes(e.bedtime));
  const meanBed = avg(beds);
  const sd = Math.sqrt(avg(beds.map((b) => (b - meanBed) ** 2)));
  const q = entries.map((e) => e.quality).filter((x): x is number => x !== null);
  const avgDuration = avg(entries.map((e) => e.durationMin));
  const norm = ((Math.round(meanBed) % 1440) + 1440) % 1440;
  const avgBedtime = `${String(Math.floor(norm / 60)).padStart(2, '0')}:${String(norm % 60).padStart(2, '0')}`;

  // Gradual, kind suggestions: one step at a time, 15 minutes at most.
  let suggestion: string | null = null;
  if (n >= 3) {
    if (preferredBedtime && meanBed - bedtimeMinutes(preferredBedtime) > 30) {
      suggestion = `Your bedtime averages ${avgBedtime}. Try moving it 15 minutes earlier this week, then another 15 next week.`;
    } else if (sd > 60) {
      suggestion = 'Your bedtime varies by more than an hour. Picking one wind-down time on most nights can help consistency.';
    } else if (targetMin && avgDuration < targetMin - 30) {
      suggestion = 'You are sleeping a little under your target. A 15-minute earlier bedtime is a gentle first step.';
    }
  }
  return {
    nights: n,
    avgDurationMin: Math.round(avgDuration),
    avgBedtime,
    consistencyMin: Math.round(sd),
    avgQuality: q.length ? Math.round(avg(q) * 10) / 10 : null,
    metTargetNights: targetMin ? entries.filter((e) => e.durationMin >= targetMin).length : null,
    suggestion,
  };
}
export const SLEEP_CONSISTENCY_FORMULA = 'Consistency is the standard deviation of your bedtimes in minutes. Lower means a steadier routine.';

/** Weekday completion pattern for habits: share of scheduled days completed, per ISO weekday. */
export function weekdayPattern(rows: Array<{ weekday: number; scheduled: boolean; completed: boolean }>) {
  const out = Array.from({ length: 7 }, (_, i) => ({ weekday: i + 1, scheduled: 0, completed: 0, percent: null as number | null }));
  for (const r of rows) {
    if (!r.scheduled) continue;
    const o = out[r.weekday - 1]!;
    o.scheduled += 1;
    if (r.completed) o.completed += 1;
  }
  for (const o of out) o.percent = o.scheduled ? (o.completed / o.scheduled) * 100 : null;
  return out;
}
