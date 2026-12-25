import { describe, expect, it } from 'vitest';
import { niceTicks } from './TrendChart';

describe('niceTicks', () => {
  it('uses clean steps', () => {
    expect(niceTicks(0, 2500)).toEqual([0, 1000, 2000, 3000]);
    expect(niceTicks(0, 10100)).toEqual([0, 5000, 10000, 15000]);
    expect(niceTicks(0, 2000)).toEqual([0, 500, 1000, 1500, 2000]);
    expect(niceTicks(68.2, 71.4)).toEqual([68, 69, 70, 71, 72]);
  });
});
