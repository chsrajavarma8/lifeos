import { describe, expect, it } from 'vitest';
import { FOOD_CATEGORY_LABEL, SOUTH_INDIAN_FOODS, normaliseQuery, searchStaticFoods, staticFoodById } from './southIndianFoods';

describe('South Indian food list (static)', () => {
  it('has at least 120 items, no duplicate ids or names, every category, sane approximate numbers', () => {
    expect(SOUTH_INDIAN_FOODS.length).toBeGreaterThanOrEqual(120);
    expect(new Set(SOUTH_INDIAN_FOODS.map((f) => f.id)).size).toBe(SOUTH_INDIAN_FOODS.length);
    expect(new Set(SOUTH_INDIAN_FOODS.map((f) => f.name.toLowerCase())).size).toBe(SOUTH_INDIAN_FOODS.length);
    for (const c of Object.keys(FOOD_CATEGORY_LABEL)) expect(SOUTH_INDIAN_FOODS.some((f) => f.category === c)).toBe(true);
    for (const f of SOUTH_INDIAN_FOODS) {
      expect(f.calories).toBeGreaterThan(0);
      // Energy from macros should be close to the stated calories (4/4/9 rule, generous tolerance).
      const fromMacros = f.proteinG * 4 + f.carbsG * 4 + f.fatG * 9;
      expect(Math.abs(fromMacros - f.calories) / f.calories, f.name).toBeLessThan(0.3);
      if (f.category === 'nonveg') expect(f.veg).toBe(false);
    }
    expect(SOUTH_INDIAN_FOODS.some((f) => f.category === 'starter' && f.veg) && SOUTH_INDIAN_FOODS.some((f) => f.category === 'starter' && !f.veg)).toBe(true);
  });

  it('searches instantly with filters', () => {
    expect(normaliseQuery('  Masala   DOSA ')).toBe('masala dosa');
    expect(searchStaticFoods({ q: 'dosa masala' }).map((f) => f.name)).toEqual(expect.arrayContaining(['Masala dosa', 'Mysore masala dosa']));
    expect(searchStaticFoods({ q: 'biryani', veg: 'veg' }).map((f) => f.name)).toEqual(['Vegetable biryani']);
    expect(searchStaticFoods({ mealType: 'breakfast', veg: 'nonveg' }).every((f) => !f.veg && f.mealType === 'breakfast')).toBe(true);
    expect(searchStaticFoods({ q: 'zzz' })).toEqual([]);
    expect(staticFoodById('si-idli')?.name).toBe('Idli');
  });
});
