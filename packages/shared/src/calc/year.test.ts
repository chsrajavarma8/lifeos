import { describe, expect, it } from 'vitest';
import { isoWeekday } from '../dates';
import { daysInYear, monthGrid, startOfWeek, weekdayColumn, weekdayOrder, yearGrid } from './year';

describe('2027 year', () => {
  it('1 January 2027 is a Friday', () => {
    expect(isoWeekday('2027-01-01')).toBe(5);
    // Monday-first grid: Friday is column index 4
    expect(monthGrid(2027, 1).weeks[0]).toEqual([null, null, null, null, '2027-01-01', '2027-01-02', '2027-01-03']);
  });
  it('2027 has 365 days', () => {
    expect(daysInYear(2027)).toBe(365);
    const total = yearGrid(2027).flatMap((m) => m.weeks.flat()).filter(Boolean).length;
    expect(total).toBe(365);
  });
  it('February 2027 has 28 days', () => {
    expect(monthGrid(2027, 2).weeks.flat().filter(Boolean)).toHaveLength(28);
  });
});

describe('week start', () => {
  it('Sunday-first grids and week starts', () => {
    expect(weekdayOrder(7)).toEqual([7, 1, 2, 3, 4, 5, 6]);
    expect(weekdayColumn(7, 7)).toBe(0);
    expect(weekdayColumn(1, 1)).toBe(0);
    // 1 Jan 2027 is a Friday: column 5 when weeks start on Sunday, 4 when Monday.
    expect(monthGrid(2027, 1, 7).weeks[0]!.indexOf('2027-01-01')).toBe(5);
    expect(monthGrid(2027, 1, 1).weeks[0]!.indexOf('2027-01-01')).toBe(4);
    expect(startOfWeek('2026-12-25', 7)).toBe('2026-12-20');
    expect(startOfWeek('2026-12-20', 7)).toBe('2026-12-20');
    expect(startOfWeek('2026-12-25', 1)).toBe('2026-12-21');
  });
});
