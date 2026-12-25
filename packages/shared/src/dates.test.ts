import { describe, expect, it } from 'vitest';
import {
  addDays, dateRange, daysBetween, durationAcrossMidnight, greetingPart, isLocalDate,
  isValidTimeZone, isoWeekday, localDateOf, zonedDateTime, localDateToDbDate, dbDateToLocalDate,
} from './dates';

describe('dates', () => {
  it('puts an 11:50 pm IST entry on the local day, not the UTC day', () => {
    // 2027-03-10 23:50 IST = 2027-03-10 18:20 UTC
    const instant = new Date('2027-03-10T18:20:00Z');
    expect(localDateOf(instant, 'Asia/Kolkata')).toBe('2027-03-10');
    // 00:10 IST on the 11th is still the 10th in UTC
    const after = new Date('2027-03-10T18:40:00Z');
    expect(localDateOf(after, 'Asia/Kolkata')).toBe('2027-03-11');
    expect(localDateOf(after, 'UTC')).toBe('2027-03-10');
  });
  it('builds zoned instants', () => {
    expect(zonedDateTime('2027-01-01', '09:00', 'Asia/Kolkata').toISOString()).toBe('2027-01-01T03:30:00.000Z');
  });
  it('round-trips db dates', () => {
    expect(dbDateToLocalDate(localDateToDbDate('2027-12-31'))).toBe('2027-12-31');
  });
  it('does day arithmetic', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(daysBetween('2026-12-25', '2027-01-01')).toBe(7);
    expect(dateRange('2027-02-27', '2027-03-01')).toEqual(['2027-02-27', '2027-02-28', '2027-03-01']);
    expect(isoWeekday('2027-01-01')).toBe(5); // Friday
  });
  it('computes sleep across midnight', () => {
    expect(durationAcrossMidnight('23:30', '07:00')).toBe(450);
    expect(durationAcrossMidnight('01:00', '08:15')).toBe(435);
    expect(durationAcrossMidnight('22:00', '22:00')).toBe(1440);
  });
  it('validates input', () => {
    expect(isLocalDate('2027-02-29')).toBe(false);
    expect(isLocalDate('2028-02-29')).toBe(true);
    expect(isValidTimeZone('Asia/Kolkata')).toBe(true);
    expect(isValidTimeZone('Mars/Base')).toBe(false);
  });
  it('picks greeting by local hour', () => {
    expect(greetingPart('Asia/Kolkata', new Date('2027-01-01T02:00:00Z'))).toBe('morning'); // 07:30
    expect(greetingPart('Asia/Kolkata', new Date('2027-01-01T18:00:00Z'))).toBe('night'); // 23:30
  });
});
