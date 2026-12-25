import { describe, expect, it } from 'vitest';
import { dayWindow, hasOverlap, revisionMinutes, scheduleDay, type SchedulerInput } from './scheduler';
import { freeSlots, hhmmToMin, mergeIntervals } from './intervals';

const base = (over: Partial<SchedulerInput> = {}): SchedulerInput => ({
  date: '2027-01-04',
  wakeTime: '07:00',
  sleepTime: '23:00',
  fixed: [{ start: hhmmToMin('09:00'), end: hhmmToMin('13:00'), title: 'Classes', kind: 'CLASS' }],
  meals: [
    { time: hhmmToMin('08:00'), title: 'Breakfast', durationMin: 30 },
    { time: hhmmToMin('13:30'), title: 'Lunch', durationMin: 30 },
    { time: hhmmToMin('20:00'), title: 'Dinner', durationMin: 30 },
  ],
  revision: [],
  tasks: [],
  habits: [],
  ...over,
});

const flexible = (r: ReturnType<typeof scheduleDay>) => r.blocks.filter((b) => !b.locked);

describe('scheduler', () => {
  it('handles bedtime after midnight', () => {
    expect(dayWindow('07:00', '00:30')).toEqual({ start: 420, end: 1470 });
  });

  it('places fixed events, sleep and meals at their times', () => {
    const r = scheduleDay(base());
    expect(r.blocks.find((b) => b.title === 'Classes')).toMatchObject({ start: 540, end: 780, locked: true });
    expect(r.blocks.filter((b) => b.kind === 'SLEEP')).toHaveLength(2);
    expect(r.blocks.find((b) => b.title === 'Breakfast')!.start).toBe(480);
    expect(r.blocks.find((b) => b.title === 'Lunch')!.start).toBe(810);
  });

  it('never overlaps blocks and keeps 10-minute buffers around flexible blocks', () => {
    const r = scheduleDay(base({
      tasks: Array.from({ length: 6 }, (_, i) => ({ refId: `t${i}`, title: `Task ${i}`, minutes: 40, priority: 2 })),
      exercise: { title: 'Workout', minutes: 45, preferredStart: hhmmToMin('18:00') },
      habits: [{ refId: 'h1', title: 'Read', minutes: 20 }],
    }));
    expect(hasOverlap(r.blocks.filter((b) => b.kind !== 'SLEEP' || true))).toBe(false);
    const all = [...r.blocks].sort((a, b) => a.start - b.start);
    for (let i = 1; i < all.length; i++) {
      const prev = all[i - 1]!;
      const cur = all[i]!;
      if (!prev.locked || !cur.locked) {
        if (prev.kind === 'SLEEP' || cur.kind === 'SLEEP') continue;
        expect(cur.start - prev.end).toBeGreaterThanOrEqual(10);
      }
    }
  });

  it('leaves at least 15% of waking time free', () => {
    const r = scheduleDay(base({
      tasks: Array.from({ length: 20 }, (_, i) => ({ refId: `t${i}`, title: `Task ${i}`, minutes: 60, priority: 2 })),
    }));
    expect(r.freeMinutes).toBeGreaterThanOrEqual(r.wakingMinutes * 0.15 - 1);
    expect(r.unscheduled.length).toBeGreaterThan(0);
  });

  it('adds a break after long focus blocks and splits work over 90 minutes', () => {
    const r = scheduleDay(base({ tasks: [{ refId: 'a', title: 'Essay', minutes: 150, priority: 1 }] }));
    const parts = r.blocks.filter((b) => b.refId === 'a');
    expect(parts).toHaveLength(2);
    expect(parts.every((p) => p.end - p.start <= 90)).toBe(true);
    expect(r.blocks.filter((b) => b.kind === 'BREAK').length).toBeGreaterThanOrEqual(1);
  });

  it('orders revision, then deadlines, then top priorities when time is short', () => {
    const r = scheduleDay(base({
      wakeTime: '12:00', sleepTime: '17:00', fixed: [], meals: [],
      revision: [{ refId: 'rev', title: 'Revise maths', minutes: 60, examDate: '2027-01-06' }],
      tasks: [
        { refId: 'low', title: 'Tidy desk', minutes: 60, priority: 3 },
        { refId: 'top', title: 'Top task', minutes: 60, priority: 2, topRank: 1 },
        { refId: 'due', title: 'Lab report', minutes: 60, priority: 2, dueDate: '2027-01-05' },
      ],
    }));
    const placed = flexible(r).filter((b) => b.kind !== 'BREAK').map((b) => b.refId);
    expect(placed.slice(0, 3)).toEqual(['rev', 'due', 'top']);
    expect(r.unscheduled.map((u) => u.refId)).toContain('low');
  });

  it('puts exercise near the preferred time', () => {
    const r = scheduleDay(base({ exercise: { title: 'Gym', minutes: 60, preferredStart: hhmmToMin('18:00') } }));
    expect(r.blocks.find((b) => b.kind === 'FITNESS')!.start).toBe(hhmmToMin('18:00'));
  });

  it('respects notBefore when planning the rest of today', () => {
    const r = scheduleDay(base({ notBefore: hhmmToMin('15:00'), tasks: [{ refId: 'x', title: 'X', minutes: 30, priority: 1 }] }));
    expect(r.blocks.find((b) => b.refId === 'x')!.start).toBeGreaterThanOrEqual(900);
    expect(r.blocks.find((b) => b.title === 'Breakfast')).toBeUndefined();
  });

  it('gives more revision time to nearer exams', () => {
    expect(revisionMinutes('2027-01-01', '2027-01-02')).toBe(120);
    expect(revisionMinutes('2027-01-01', '2027-01-15')).toBe(30);
    expect(revisionMinutes('2027-01-01', '2027-01-20')).toBe(0);
    expect(revisionMinutes('2027-01-01', '2027-01-08')).toBeGreaterThan(revisionMinutes('2027-01-01', '2027-01-12'));
  });
});

describe('intervals', () => {
  it('merges and finds free slots', () => {
    expect(mergeIntervals([{ start: 0, end: 10 }, { start: 5, end: 20 }, { start: 30, end: 40 }])).toEqual([{ start: 0, end: 20 }, { start: 30, end: 40 }]);
    expect(freeSlots([{ start: 60, end: 120 }], { start: 0, end: 180 }, 30)).toEqual([{ start: 0, end: 60 }, { start: 120, end: 180 }]);
  });
});
