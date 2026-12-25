import { describe, expect, it } from 'vitest';
import { buildRRule, describeRule, occurrenceDates } from './recurrence';

describe('recurrence', () => {
  it('weekly on Mon/Wed with an exception', () => {
    const lines = ['RRULE:FREQ=WEEKLY;BYDAY=MO,WE', 'EXDATE:20270106'];
    expect(occurrenceDates('2027-01-04', lines, '2027-01-01', '2027-01-14')).toEqual(['2027-01-04', '2027-01-11', '2027-01-13']);
  });
  it('honours COUNT and UNTIL', () => {
    expect(occurrenceDates('2027-01-01', ['RRULE:FREQ=DAILY;COUNT=3'], '2027-01-01', '2027-12-31')).toEqual(['2027-01-01', '2027-01-02', '2027-01-03']);
    expect(occurrenceDates('2027-01-01', ['RRULE:FREQ=DAILY;INTERVAL=2;UNTIL=20270107'], '2027-01-01', '2027-12-31')).toEqual(['2027-01-01', '2027-01-03', '2027-01-05', '2027-01-07']);
  });
  it('monthly skips months without the day; yearly birthdays', () => {
    expect(occurrenceDates('2027-01-31', ['RRULE:FREQ=MONTHLY;COUNT=3'], '2027-01-01', '2027-12-31')).toEqual(['2027-01-31', '2027-03-31', '2027-05-31']);
    expect(occurrenceDates('2000-06-15', ['RRULE:FREQ=YEARLY'], '2027-01-01', '2027-12-31')).toEqual(['2027-06-15']);
  });
  it('non-recurring falls back to the single date', () => {
    expect(occurrenceDates('2027-02-01', [], '2027-01-01', '2027-03-01')).toEqual(['2027-02-01']);
  });
  it('builds and describes rules', () => {
    const r = buildRRule({ freq: 'WEEKLY', interval: 1, byDay: [1, 3], until: '2027-05-31' });
    expect(r).toBe('RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270531');
    expect(describeRule([r])).toBe('Every week on MO, WE until 2027-05-31');
  });
});
