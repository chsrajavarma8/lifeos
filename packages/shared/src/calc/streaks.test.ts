import { describe, expect, it } from 'vitest';
import { habitCompletion, habitStreaks, type HabitScheduleInput } from './streaks';

const daily: HabitScheduleInput = { daysOfWeek: [1, 2, 3, 4, 5, 6, 7], startDate: '2027-01-01', pauses: [] };

describe('habit streaks', () => {
  it('counts consecutive completed days and does not break on unfinished today', () => {
    const r = habitStreaks(daily, ['2027-01-01', '2027-01-02', '2027-01-03'], '2027-01-04');
    expect(r).toEqual({ current: 3, longest: 3 });
  });
  it('breaks on a missed past day', () => {
    const r = habitStreaks(daily, ['2027-01-01', '2027-01-02', '2027-01-04'], '2027-01-04');
    expect(r).toEqual({ current: 1, longest: 2 });
  });
  it('counts scheduled days only', () => {
    // Mon/Wed/Fri. 2027-01-01 is a Friday; 04 Mon; 06 Wed; 08 Fri
    const mwf: HabitScheduleInput = { ...daily, daysOfWeek: [1, 3, 5] };
    const r = habitStreaks(mwf, ['2027-01-01', '2027-01-04', '2027-01-06', '2027-01-08'], '2027-01-09');
    expect(r.current).toBe(4);
  });
  it('paused periods neither break nor extend', () => {
    const paused: HabitScheduleInput = { ...daily, pauses: [{ start: '2027-01-03', end: '2027-01-05' }] };
    const r = habitStreaks(paused, ['2027-01-01', '2027-01-02', '2027-01-06'], '2027-01-06');
    expect(r.current).toBe(3);
    // a completion logged during the pause does not extend the streak
    const r2 = habitStreaks(paused, ['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-06'], '2027-01-06');
    expect(r2.current).toBe(3);
  });
  it('completion % excludes paused days', () => {
    const paused: HabitScheduleInput = { ...daily, pauses: [{ start: '2027-01-03', end: null }] };
    const c = habitCompletion(paused, ['2027-01-01'], '2027-01-01', '2027-01-10');
    expect(c).toEqual({ percent: 50, scheduled: 2, completed: 1 });
  });
});
