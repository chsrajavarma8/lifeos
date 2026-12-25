import { describe, expect, it } from 'vitest';
import { estimateCalories, sleepStats, stepsForDay, waterSummary, weekdayPattern } from './tracking';
import { parseCsv, parseCsvObjects, toCsv } from '../csv';

describe('tracking', () => {
  it('water summary', () => {
    expect(waterSummary(1500, 2000)).toEqual({ consumedMl: 1500, targetMl: 2000, remainingMl: 500, percent: 75, glasses: 6 });
    expect(waterSummary(2500, 2000).remainingMl).toBe(0);
    expect(waterSummary(500, null).percent).toBeNull();
  });
  it('steps do not double count and are null without data', () => {
    expect(stepsForDay([8000, 7500], [3000])).toBe(8000);
    expect(stepsForDay([], [3000, 2000, null])).toBe(5000);
    expect(stepsForDay([], [null])).toBeNull();
  });
  it('calories need a weight', () => {
    expect(estimateCalories(3.5, 70, 60)).toBe(245);
    expect(estimateCalories(3.5, null, 60)).toBeNull();
  });
  it('sleep stats with bedtimes around midnight', () => {
    const s = sleepStats([
      { date: 'a', durationMin: 420, bedtime: '23:30', wake: '06:30', quality: 4 },
      { date: 'b', durationMin: 400, bedtime: '00:30', wake: '07:10', quality: 3 },
      { date: 'c', durationMin: 440, bedtime: '00:00', wake: '07:20', quality: null },
    ], 480, '23:00');
    expect(s.avgBedtime).toBe('00:00');
    expect(s.consistencyMin).toBe(24);
    expect(s.avgQuality).toBe(3.5);
    expect(s.metTargetNights).toBe(0);
    expect(s.suggestion).toMatch(/15 minutes earlier/);
    expect(sleepStats([], 480, null).avgDurationMin).toBeNull();
  });
  it('weekday pattern', () => {
    const p = weekdayPattern([{ weekday: 1, scheduled: true, completed: false }, { weekday: 1, scheduled: true, completed: true }, { weekday: 2, scheduled: false, completed: false }]);
    expect(p[0]!.percent).toBe(50);
    expect(p[1]!.percent).toBeNull();
  });
});

describe('csv', () => {
  it('parses quotes, commas and CRLF', () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi"""\r\n')).toEqual([['a', 'b'], ['x, y', 'say "hi"']]);
    expect(parseCsvObjects('Date,Steps\n2027-01-01,8000\n')).toEqual([{ date: '2027-01-01', steps: '8000' }]);
  });
  it('writes safe CSV', () => {
    expect(toCsv(['a', 'b'], [{ a: '=SUM(1)', b: 'x,y' }])).toBe("a,b\r\n'=SUM(1),\"x,y\"\r\n");
  });
});
