import type { Prisma } from '@prisma/client';
import { dateRange, dbDateToLocalDate, localDateToDbDate, stepsForDay, type LocalDate } from '@lifeos/shared';
import { prisma } from '../lib/prisma';

export interface DayHealth {
  date: LocalDate;
  /** null = nothing logged (never 0 for a missing day). */
  waterMl: number | null;
  sleepMin: number | null;
  sleepQuality: number | null;
  steps: number | null;
  activeMinutes: number | null;
  /** From Apple Health / the iPhone Shortcut. */
  activeEnergyKcal: number | null;
  walkKm: number | null;
  weightKg: number | null;
  restingHr: number | null;
  systolic: number | null;
  diastolic: number | null;
  energy: number | null;
  mood: number | null;
  workouts: number;
  hasDemo: boolean;
}

/** Per-day health series. `excludeDemo` is used by reports and analytics. */
export async function healthSeries(userId: string, from: LocalDate, to: LocalDate, excludeDemo = false): Promise<DayHealth[]> {
  const date = { gte: localDateToDbDate(from), lte: localDateToDbDate(to) };
  const src: Prisma.EnumSourceFilter | undefined = excludeDemo ? { not: 'demo' } : undefined;
  const where = { userId, date, ...(src ? { source: src } : {}) };
  const [water, sleep, steps, sessions, body, wellness, workouts] = await Promise.all([
    prisma.waterLog.findMany({ where, select: { date: true, amountMl: true, source: true } }),
    prisma.sleepLog.findMany({ where, select: { date: true, durationMin: true, quality: true, source: true } }),
    prisma.dailySteps.findMany({ where, select: { date: true, steps: true, activeMinutes: true, activeEnergyKcal: true, distanceKm: true, source: true } }),
    prisma.activitySession.findMany({ where, select: { date: true, steps: true, durationMin: true, distanceKm: true, source: true } }),
    prisma.bodyMetric.findMany({ where, orderBy: { measuredAt: 'asc' }, select: { date: true, weightKg: true, restingHr: true, systolic: true, diastolic: true, source: true } }),
    prisma.wellnessLog.findMany({ where, orderBy: { loggedAt: 'asc' }, select: { date: true, energy: true, mood: true, source: true } }),
    prisma.workout.findMany({ where: { ...where, status: 'COMPLETED', isRestDay: false }, select: { date: true, source: true } }),
  ]);
  const by = <T extends { date: Date }>(rows: T[]) => {
    const m = new Map<string, T[]>();
    for (const r of rows) {
      const k = dbDateToLocalDate(r.date);
      m.set(k, [...(m.get(k) ?? []), r]);
    }
    return m;
  };
  const W = by(water), S = by(sleep), D = by(steps), A = by(sessions), B = by(body), E = by(wellness), K = by(workouts);
  const last = <T,>(xs: T[] | undefined, f: (x: T) => number | null) => {
    const vals = (xs ?? []).map(f).filter((v): v is number => v !== null);
    return vals.length ? vals.at(-1)! : null;
  };
  return dateRange(from, to).map((d) => {
    const s = S.get(d);
    const sess = A.get(d) ?? [];
    const daily = D.get(d) ?? [];
    const active = daily.map((x) => x.activeMinutes).filter((x): x is number => x !== null);
    const all = [W, S, D, A, B, E, K].flatMap((m) => (m.get(d) ?? []) as Array<{ source: string }>);
    return {
      date: d,
      waterMl: W.get(d) ? W.get(d)!.reduce((a, b) => a + b.amountMl, 0) : null,
      sleepMin: s ? s.reduce((a, b) => a + b.durationMin, 0) : null,
      sleepQuality: last(s, (x) => x.quality),
      steps: stepsForDay(daily.map((x) => x.steps).filter((s): s is number => s !== null), sess.map((x) => x.steps)),
      activeMinutes: active.length ? Math.max(...active) : sess.length ? sess.reduce((a, b) => a + b.durationMin, 0) : null,
      // Several sources can report the same day (import, Shortcut, manual): the largest value wins, no double count.
      activeEnergyKcal: maxOf(daily.map((x) => x.activeEnergyKcal)),
      walkKm: maxOf(daily.map((x) => x.distanceKm)) ?? (sess.some((x) => x.distanceKm !== null) ? Math.round(sess.reduce((a, b) => a + (b.distanceKm ?? 0), 0) * 100) / 100 : null),
      weightKg: last(B.get(d), (x) => x.weightKg),
      restingHr: last(B.get(d), (x) => x.restingHr),
      systolic: last(B.get(d), (x) => x.systolic),
      diastolic: last(B.get(d), (x) => x.diastolic),
      energy: last(E.get(d), (x) => x.energy),
      mood: last(E.get(d), (x) => x.mood),
      workouts: K.get(d)?.length ?? 0,
      hasDemo: all.some((x) => x.source === 'demo'),
    };
  });
}

const maxOf = (xs: Array<number | null>) => { const v = xs.filter((x): x is number => x !== null); return v.length ? Math.round(Math.max(...v) * 100) / 100 : null; };

/** Latest known weight (kg), for estimates. Null if never logged. */
export async function latestWeight(userId: string): Promise<number | null> {
  const m = await prisma.bodyMetric.findFirst({ where: { userId, weightKg: { not: null } }, orderBy: { measuredAt: 'desc' }, select: { weightKg: true } });
  return m?.weightKg ?? null;
}
