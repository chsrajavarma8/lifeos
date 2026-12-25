import { describe, expect, it } from 'vitest';
import { bmi, bmiBand } from './body';

describe('bmi', () => {
  it('computes kg/m²', () => {
    expect(bmi(70, 175, 25)).toBe(22.9);
    expect(bmiBand(22.9)).toBe('typical');
  });
  it('is hidden under 18 or with unknown age', () => {
    expect(bmi(70, 175, 17)).toBeNull();
    expect(bmi(70, 175, null)).toBeNull();
  });
  it('needs both measurements', () => {
    expect(bmi(null, 175, 30)).toBeNull();
    expect(bmi(70, 0, 30)).toBeNull();
  });
});
