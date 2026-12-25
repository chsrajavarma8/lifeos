import { useState } from 'react';
import { DateTime } from 'luxon';
import { addDays, type LocalDate } from '@lifeos/shared';

export type RangeKey = 'week' | 'month' | 'year';
export const RANGE_LABEL: Record<RangeKey, string> = { week: '7 days', month: '30 days', year: '12 months' };

export function rangeDates(key: RangeKey, today: LocalDate): { from: LocalDate; to: LocalDate } {
  if (key === 'week') return { from: addDays(today, -6), to: today };
  if (key === 'month') return { from: addDays(today, -29), to: today };
  return { from: DateTime.fromISO(today).minus({ months: 11 }).startOf('month').toISODate()!, to: today };
}

export function useRange(initial: RangeKey = 'week') {
  return useState<RangeKey>(initial);
}

/** Average non-null values per month (for the yearly view). Months with no data stay null. */
export function monthly<T extends { date: string }>(days: T[], pick: (d: T) => number | null, mode: 'avg' | 'sum' = 'avg') {
  const m = new Map<string, number[]>();
  for (const d of days) {
    const k = `${d.date.slice(0, 7)}-01`;
    if (!m.has(k)) m.set(k, []);
    const v = pick(d);
    if (v !== null) m.get(k)!.push(v);
  }
  return [...m.entries()].map(([date, xs]) => ({
    date,
    value: xs.length ? Math.round(mode === 'sum' ? xs.reduce((a, b) => a + b, 0) : xs.reduce((a, b) => a + b, 0) / xs.length) : null,
  }));
}

export function series<T extends { date: string }>(days: T[], pick: (d: T) => number | null, key: RangeKey) {
  return key === 'year' ? monthly(days, pick) : days.map((d) => ({ date: d.date, value: pick(d) }));
}
