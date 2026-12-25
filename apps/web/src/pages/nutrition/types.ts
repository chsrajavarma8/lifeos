import type { MealSlotKey } from '@lifeos/shared';

export interface Food {
  id: string; name: string; servingDesc: string; servingGrams: number | null; calories: number; proteinG: number; carbsG: number; fatG: number; fibreG: number;
  valueSource: string; isEstimated: boolean; tags: string[]; builtIn: boolean; fitsDiet: boolean; fdcId: number | null;
}
export interface Totals { calories: number; proteinG: number; carbsG: number; fatG: number; fibreG: number }
export interface MealItem extends Totals { id: string; name: string; servings: number; foodItemId: string | null; foodItem: { valueSource: string } | null }
export interface Day {
  date: string; slots: Array<{ slot: MealSlotKey; items: MealItem[]; totals: Totals | null }>; totals: Totals | null;
  targets: { calories: number | null; proteinG: number | null }; note: string;
}
export interface PlanItem { id: string; date: string; slot: MealSlotKey; name: string; servings: number; foodItemId: string | null }
export interface Grocery { id: string; name: string; quantity: string | null; checked: boolean }
export interface Plan { weekStart: string; planId: string | null; items: PlanItem[]; days: Array<{ date: string; totals: Totals | null }>; groceries: Grocery[] }

export const SLOT_LABEL: Record<MealSlotKey, string> = {
  BREAKFAST: 'Breakfast', MORNING_SNACK: 'Morning snack', LUNCH: 'Lunch', EVENING_SNACK: 'Evening snack', DINNER: 'Dinner',
};
export const macro = (t: Totals) => `${t.calories} kcal · P ${t.proteinG} g · C ${t.carbsG} g · F ${t.fatG} g · Fibre ${t.fibreG} g`;
