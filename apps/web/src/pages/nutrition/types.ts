import type { MealSlotKey } from '@lifeos/shared';

/** A food you saved yourself. The South Indian list lives in the app (@lifeos/shared). */
export interface Food {
  id: string; name: string; servingDesc: string; servingGrams: number | null; calories: number; proteinG: number; carbsG: number; fatG: number; fibreG: number;
  valueSource: string; isEstimated: boolean; tags: string[]; fitsDiet: boolean;
}
export interface Totals { calories: number; proteinG: number; carbsG: number; fatG: number; fibreG: number }
export interface MealItem extends Totals {
  id: string; name: string; servings: number; foodItemId: string | null; staticFoodId: string | null;
  /** From an approved Gemini plan. */
  planned: boolean; time: string | null;
}
export interface Day {
  date: string; slots: Array<{ slot: MealSlotKey; items: MealItem[]; totals: Totals | null }>; totals: Totals | null;
  targets: { calories: number | null; proteinG: number | null }; note: string;
}

export const SLOT_LABEL: Record<MealSlotKey, string> = {
  BREAKFAST: 'Breakfast', MORNING_SNACK: 'Morning snack', LUNCH: 'Lunch', EVENING_SNACK: 'Evening snack', DINNER: 'Dinner',
};
export const SLOTS = Object.keys(SLOT_LABEL) as MealSlotKey[];
/** The meal you are most likely logging right now. */
export const slotForNow = (h = new Date().getHours()): MealSlotKey => (h < 11 ? 'BREAKFAST' : h < 16 ? 'LUNCH' : h < 19 ? 'EVENING_SNACK' : 'DINNER');
export const macro = (t: Totals) => `${Math.round(t.calories)} kcal · P ${t.proteinG} g · C ${t.carbsG} g · F ${t.fatG} g · Fibre ${t.fibreG} g`;
export const dayUrl = (date: string) => `/api/nutrition/day?date=${date}`;
