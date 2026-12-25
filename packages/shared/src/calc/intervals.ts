/** Minute-based intervals within a day (0 = local midnight; values may exceed 1440 for after-midnight). */
export interface Interval {
  start: number;
  end: number;
}

export const overlaps = (a: Interval, b: Interval) => a.start < b.end && b.start < a.end;

export function hhmmToMin(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function minToHhmm(m: number): string {
  const d = ((m % 1440) + 1440) % 1440;
  return `${String(Math.floor(d / 60)).padStart(2, '0')}:${String(d % 60).padStart(2, '0')}`;
}

/** Merge overlapping/touching intervals. */
export function mergeIntervals(xs: Interval[]): Interval[] {
  const sorted = [...xs].filter((x) => x.end > x.start).sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const x of sorted) {
    const last = out.at(-1);
    if (last && x.start <= last.end) last.end = Math.max(last.end, x.end);
    else out.push({ ...x });
  }
  return out;
}

/** Gaps inside `window` not covered by `busy`, at least `minLen` minutes long. */
export function freeSlots(busy: Interval[], window: Interval, minLen = 1): Interval[] {
  const merged = mergeIntervals(busy.map((b) => ({ start: Math.max(b.start, window.start), end: Math.min(b.end, window.end) })));
  const out: Interval[] = [];
  let cur = window.start;
  for (const b of merged) {
    if (b.start - cur >= minLen) out.push({ start: cur, end: b.start });
    cur = Math.max(cur, b.end);
  }
  if (window.end - cur >= minLen) out.push({ start: cur, end: window.end });
  return out;
}

export const totalMinutes = (xs: Interval[]) => xs.reduce((s, x) => s + (x.end - x.start), 0);
