/**
 * Minimal RRULE support for local events: FREQ=DAILY|WEEKLY|MONTHLY|YEARLY, INTERVAL, BYDAY (weekly),
 * COUNT, UNTIL, plus EXDATE lines. Expansion works on local dates in the event's time zone.
 * (Google recurring events are synced as expanded instances, so they don't go through here.)
 */
import { DateTime } from 'luxon';
import type { LocalDate } from '../dates';

export type Freq = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
export interface Rule { freq: Freq; interval: number; byDay: number[]; count?: number; until?: LocalDate }

const DAY_CODES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

export function parseRecurrence(lines: string[]): { rule: Rule | null; exdates: Set<LocalDate> } {
  let rule: Rule | null = null;
  const exdates = new Set<LocalDate>();
  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith('RRULE:')) {
      const parts = Object.fromEntries(line.slice(6).split(';').map((p) => p.split('=') as [string, string]));
      const freq = parts.FREQ as Freq;
      if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(freq)) continue;
      rule = {
        freq,
        interval: Math.max(1, Number(parts.INTERVAL ?? 1) || 1),
        byDay: (parts.BYDAY ?? '').split(',').filter(Boolean).map((d) => DAY_CODES.indexOf(d.slice(-2)) + 1).filter((d) => d > 0),
        count: parts.COUNT ? Number(parts.COUNT) : undefined,
        until: parts.UNTIL ? toLocalDate(parts.UNTIL) : undefined,
      };
    } else if (line.startsWith('EXDATE')) {
      const value = line.split(':')[1] ?? '';
      for (const v of value.split(',')) if (v) exdates.add(toLocalDate(v));
    }
  }
  return { rule, exdates };
}

function toLocalDate(v: string): LocalDate {
  const s = v.replace(/[^0-9]/g, '').slice(0, 8);
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
}

export function buildRRule(rule: Rule): string {
  const parts = [`FREQ=${rule.freq}`];
  if (rule.interval > 1) parts.push(`INTERVAL=${rule.interval}`);
  if (rule.byDay.length) parts.push(`BYDAY=${rule.byDay.map((d) => DAY_CODES[d - 1]).join(',')}`);
  if (rule.count) parts.push(`COUNT=${rule.count}`);
  if (rule.until) parts.push(`UNTIL=${rule.until.replace(/-/g, '')}`);
  return `RRULE:${parts.join(';')}`;
}

/** Local start dates of occurrences that fall in [from, to], given the first occurrence date. */
export function occurrenceDates(firstDate: LocalDate, lines: string[], from: LocalDate, to: LocalDate, limit = 1000): LocalDate[] {
  const { rule, exdates } = parseRecurrence(lines);
  if (!rule) return firstDate >= from && firstDate <= to ? [firstDate] : [];
  const out: LocalDate[] = [];
  const start = DateTime.fromISO(firstDate);
  let n = 0; // occurrences counted (for COUNT), including excluded ones per RFC 5545
  const accept = (d: DateTime) => {
    const iso = d.toISODate()!;
    if (iso < firstDate) return true;
    if (rule.until && iso > rule.until) return false;
    if (rule.count !== undefined && n >= rule.count) return false;
    n += 1;
    if (iso >= from && iso <= to && !exdates.has(iso)) out.push(iso);
    return iso <= to;
  };
  for (let i = 0; i < limit; i++) {
    if (rule.freq === 'DAILY') {
      if (!accept(start.plus({ days: i * rule.interval }))) break;
    } else if (rule.freq === 'WEEKLY') {
      const weekStart = start.startOf('week').plus({ weeks: i * rule.interval });
      const days = rule.byDay.length ? [...rule.byDay].sort() : [start.weekday];
      let cont = true;
      for (const wd of days) if (!(cont = accept(weekStart.plus({ days: wd - 1 })))) break;
      if (!cont) break;
    } else if (rule.freq === 'MONTHLY') {
      const d = start.plus({ months: i * rule.interval });
      if (d.day !== start.day) continue; // skip months without that day (e.g. 31st)
      if (!accept(d)) break;
    } else {
      const d = start.plus({ years: i * rule.interval });
      if (d.day !== start.day) continue; // 29 Feb
      if (!accept(d)) break;
    }
  }
  return out;
}

export function describeRule(lines: string[]): string | null {
  const { rule } = parseRecurrence(lines);
  if (!rule) return null;
  const every = rule.interval > 1 ? `Every ${rule.interval} ` : 'Every ';
  const unit = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' }[rule.freq];
  const days = rule.byDay.length ? ` on ${rule.byDay.map((d) => DAY_CODES[d - 1]).join(', ')}` : '';
  const end = rule.until ? ` until ${rule.until}` : rule.count ? `, ${rule.count} times` : '';
  return `${every}${unit}${rule.interval > 1 ? 's' : ''}${days}${end}`;
}
