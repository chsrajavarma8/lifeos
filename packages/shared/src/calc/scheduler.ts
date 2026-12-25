/**
 * Deterministic day scheduler (ordinary tested code, not an LLM).
 *
 * Order of work:
 *   1. fixed events and classes   2. sleep   3. meals   4. exam revision
 *   5. deadlines   6. priorities   7. exercise   8. habits
 * Rules: 10-minute buffers around flexible blocks, a break after long focus blocks,
 * blocks never overlap, and a share of waking time is always left empty.
 */
import { freeSlots, hhmmToMin, mergeIntervals, overlaps, totalMinutes, type Interval } from './intervals';
import { daysBetween, type LocalDate } from '../dates';

export type PlanBlockKind =
  | 'CLASS' | 'EVENT' | 'SLEEP' | 'MEAL' | 'STUDY' | 'REVISION' | 'WORK' | 'TASK' | 'FITNESS' | 'HABIT' | 'BREAK' | 'PERSONAL' | 'BUFFER';

export interface FixedItem extends Interval { title: string; kind: 'CLASS' | 'EVENT' | 'WORK' | 'PERSONAL'; refId?: string }
export interface MealItem { time: number; title: string; durationMin: number }
export interface FlexTask { refId: string; title: string; minutes: number; priority: number; dueDate?: LocalDate | null; topRank?: number | null }
export interface RevisionItem { refId: string; title: string; minutes: number; examDate: LocalDate }
export interface ExerciseItem { refId?: string; title: string; minutes: number; preferredStart?: number | null }
export interface HabitItem { refId: string; title: string; minutes: number }

export interface SchedulerInput {
  date: LocalDate;
  /** 'HH:mm'; defaults 07:00 and 23:00. A bedtime before the wake time means after midnight. */
  wakeTime?: string | null;
  sleepTime?: string | null;
  fixed: FixedItem[];
  meals: MealItem[];
  revision: RevisionItem[];
  tasks: FlexTask[];
  exercise?: ExerciseItem | null;
  habits: HabitItem[];
  bufferMin?: number;
  /** Focus blocks at least this long are followed by a break. */
  breakAfterMin?: number;
  breakMin?: number;
  /** Share of waking time always left empty (0-1). */
  freeShare?: number;
  /** Do not schedule before this minute (e.g. "now" when planning today). */
  notBefore?: number;
}

export interface PlannedBlock extends Interval { kind: PlanBlockKind; title: string; refId?: string; locked: boolean }
export interface Unscheduled { refId?: string; title: string; reason: string }
export interface ScheduleResult {
  blocks: PlannedBlock[];
  unscheduled: Unscheduled[];
  wakingMinutes: number;
  freeMinutes: number;
  window: Interval;
}

const DEFAULT_WAKE = '07:00';
const DEFAULT_SLEEP = '23:00';

export function dayWindow(wakeTime?: string | null, sleepTime?: string | null): Interval {
  const wake = hhmmToMin(wakeTime ?? DEFAULT_WAKE);
  let sleep = hhmmToMin(sleepTime ?? DEFAULT_SLEEP);
  if (sleep <= wake) sleep += 1440; // bedtime after midnight
  return { start: wake, end: sleep };
}

export function scheduleDay(input: SchedulerInput): ScheduleResult {
  const buffer = input.bufferMin ?? 10;
  const breakAfter = input.breakAfterMin ?? 45;
  const breakMin = input.breakMin ?? 15;
  const freeShare = input.freeShare ?? 0.15;
  const window = dayWindow(input.wakeTime, input.sleepTime);
  const waking = window.end - window.start;
  const blocks: PlannedBlock[] = [];
  const unscheduled: Unscheduled[] = [];
  const earliest = Math.max(window.start, input.notBefore ?? window.start);

  // 1. Fixed events and classes: taken as they are.
  for (const f of input.fixed) blocks.push({ start: f.start, end: f.end, kind: f.kind, title: f.title, refId: f.refId, locked: true });

  // 2. Sleep: outside the waking window.
  if (window.start > 0) blocks.push({ start: 0, end: window.start, kind: 'SLEEP', title: 'Sleep', locked: true });
  if (window.end < 1440) blocks.push({ start: window.end, end: 1440, kind: 'SLEEP', title: 'Sleep', locked: true });

  /** Everything placed so far, padded by the buffer (sleep needs no buffer). */
  const occupied = (): Interval[] =>
    mergeIntervals(blocks.map((b) => (b.kind === 'SLEEP' ? b : { start: b.start - buffer, end: b.end + buffer })));

  // Budget for flexible work: waking time minus the free share, minus what's already taken inside the window.
  const takenInWindow = () =>
    totalMinutes(mergeIntervals(blocks.filter((b) => b.kind !== 'SLEEP').map((b) => ({ start: Math.max(b.start, window.start), end: Math.min(b.end, window.end) }))));
  const budget = () => waking * (1 - freeShare) - takenInWindow();

  /** Find a slot for `len` minutes, nearest to `target` (or earliest), keeping buffers. */
  function findSlot(len: number, opts: { target?: number | null; from?: number; to?: number } = {}): number | null {
    const from = Math.max(opts.from ?? earliest, earliest);
    const to = Math.min(opts.to ?? window.end, window.end);
    const gaps = freeSlots(occupied(), { start: from, end: to }, len);
    const starts = gaps.map((g) => ({ lo: g.start, hi: g.end - len })).filter((g) => g.hi >= g.lo);
    if (starts.length === 0) return null;
    if (opts.target === undefined || opts.target === null) return starts[0]!.lo;
    let best: number | null = null;
    for (const g of starts) {
      const s = Math.min(Math.max(opts.target, g.lo), g.hi);
      if (best === null || Math.abs(s - opts.target) < Math.abs(best - opts.target)) best = s;
    }
    return best;
  }

  function place(item: { title: string; refId?: string; kind: PlanBlockKind }, len: number, opts: { target?: number | null; from?: number; to?: number; focus?: boolean } = {}): boolean {
    if (len <= 0) return false;
    const needsBreak = !!opts.focus && len >= breakAfter;
    if (budget() < len + (needsBreak ? breakMin : 0)) {
      unscheduled.push({ refId: item.refId, title: item.title, reason: 'Left out to keep some free time in your day' });
      return false;
    }
    const s = findSlot(len, opts);
    if (s === null) {
      unscheduled.push({ refId: item.refId, title: item.title, reason: 'No free slot long enough today' });
      return false;
    }
    blocks.push({ start: s, end: s + len, kind: item.kind, title: item.title, refId: item.refId, locked: false });
    if (needsBreak) {
      const b = findSlot(breakMin, { target: s + len + buffer, from: s + len, to: s + len + buffer + breakMin + 30 });
      if (b !== null) blocks.push({ start: b, end: b + breakMin, kind: 'BREAK', title: 'Break', locked: false });
    }
    return true;
  }

  /** Long focus work is split into parts of at most 90 minutes. */
  function placeFocus(item: { title: string; refId?: string; kind: PlanBlockKind }, minutes: number, target?: number | null) {
    const parts = Math.ceil(minutes / 90);
    const each = Math.ceil(minutes / parts / 5) * 5;
    for (let i = 0; i < parts; i++) {
      const title = parts > 1 ? `${item.title} (part ${i + 1} of ${parts})` : item.title;
      if (!place({ ...item, title }, each, { focus: true, target })) break;
    }
  }

  // 3. Meals: at their time, or within an hour of it.
  for (const m of input.meals) {
    if (m.time + m.durationMin <= earliest || m.time < window.start || m.time >= window.end) continue;
    const ok = findSlot(m.durationMin, { target: m.time, from: m.time - 60, to: m.time + 60 + m.durationMin });
    if (ok === null) unscheduled.push({ title: m.title, reason: 'Meal time is taken by fixed events' });
    else blocks.push({ start: ok, end: ok + m.durationMin, kind: 'MEAL', title: m.title, locked: false });
  }

  // 4. Exam revision, nearest exam first.
  for (const r of [...input.revision].sort((a, b) => a.examDate.localeCompare(b.examDate))) {
    placeFocus({ title: r.title, refId: r.refId, kind: 'REVISION' }, r.minutes);
  }

  // 5-6. Deadlines (due within 2 days), then top priorities, then by priority.
  const isDeadline = (t: FlexTask) => !!t.dueDate && daysBetween(input.date, t.dueDate) <= 2;
  const ordered = [...input.tasks].sort((a, b) => {
    const da = isDeadline(a) ? 0 : 1;
    const db = isDeadline(b) ? 0 : 1;
    if (da !== db) return da - db;
    if (da === 0 && a.dueDate !== b.dueDate) return (a.dueDate ?? '').localeCompare(b.dueDate ?? '');
    const ra = a.topRank ?? 99;
    const rb = b.topRank ?? 99;
    if (ra !== rb) return ra - rb;
    return a.priority - b.priority;
  });
  for (const t of ordered) placeFocus({ title: t.title, refId: t.refId, kind: 'TASK' }, Math.max(15, t.minutes));

  // 7. Exercise, near the preferred time.
  if (input.exercise) {
    place({ title: input.exercise.title, refId: input.exercise.refId, kind: 'FITNESS' }, input.exercise.minutes, { target: input.exercise.preferredStart ?? null });
  }

  // 8. Habits.
  for (const h of input.habits) place({ title: h.title, refId: h.refId, kind: 'HABIT' }, Math.max(5, h.minutes));

  blocks.sort((a, b) => a.start - b.start || a.end - b.end);
  const busyInWindow = takenInWindow();
  return { blocks, unscheduled, wakingMinutes: waking, freeMinutes: Math.max(0, waking - busyInWindow), window };
}

/** Exam revision minutes for a day: more time as the exam gets closer (two-week horizon). */
export function revisionMinutes(today: LocalDate, examDate: LocalDate): number {
  const days = daysBetween(today, examDate);
  if (days < 0 || days > 14) return 0;
  if (days === 0) return 30; // light review on exam day
  return Math.round((30 + (120 - 30) * (1 - (days - 1) / 13)) / 5) * 5;
}

/** True if no two blocks overlap (used by tests and by the API before saving). */
export function hasOverlap(blocks: Interval[]): boolean {
  const s = [...blocks].sort((a, b) => a.start - b.start);
  for (let i = 1; i < s.length; i++) if (overlaps(s[i - 1]!, s[i]!)) return true;
  return false;
}

export const SCHEDULER_RULES =
  'Fixed events and classes first, then sleep, meals, exam revision (more time as exams get closer), deadlines, top priorities, exercise and habits. 10-minute buffers, a 15-minute break after focus blocks of 45 minutes or more, no overlaps, and at least 15% of waking time left free.';
