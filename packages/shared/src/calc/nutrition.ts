/** Nutrition maths. All values are estimates and must be labelled as such in the UI. */

export interface Nutrients { calories: number; proteinG: number; carbsG: number; fatG: number; fibreG: number }
export const NUTRIENT_KEYS = ['calories', 'proteinG', 'carbsG', 'fatG', 'fibreG'] as const;
export const ZERO_NUTRIENTS: Nutrients = { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, fibreG: 0 };

const r1 = (v: number) => Math.round(Number(v.toPrecision(12)) * 10) / 10;

export function scaleNutrients(n: Nutrients, servings: number): Nutrients {
  return { calories: Math.round(n.calories * servings), proteinG: r1(n.proteinG * servings), carbsG: r1(n.carbsG * servings), fatG: r1(n.fatG * servings), fibreG: r1(n.fibreG * servings) };
}

export function sumNutrients(xs: Nutrients[]): Nutrients {
  const t = xs.reduce((a, b) => ({ calories: a.calories + b.calories, proteinG: a.proteinG + b.proteinG, carbsG: a.carbsG + b.carbsG, fatG: a.fatG + b.fatG, fibreG: a.fibreG + b.fibreG }), ZERO_NUTRIENTS);
  return { calories: Math.round(t.calories), proteinG: r1(t.proteinG), carbsG: r1(t.carbsG), fatG: r1(t.fatG), fibreG: r1(t.fibreG) };
}

/**
 * Diet tags on foods: 'vegan' ⊂ 'veg'; 'egg'; 'nonveg'; 'jain' marks foods without onion, garlic or root vegetables.
 */
export function fitsDiet(tags: string[], diet: string | null | undefined, restrictions: string[] = []): boolean {
  const t = new Set(tags);
  const ok = (() => {
    switch (diet) {
      case 'vegan': return t.has('vegan');
      case 'vegetarian': return t.has('veg') || t.has('vegan');
      case 'eggetarian': return t.has('veg') || t.has('vegan') || t.has('egg');
      case 'jain': return t.has('jain');
      default: return true;
    }
  })();
  if (!ok) return false;
  const lower = restrictions.map((x) => x.toLowerCase().trim()).filter(Boolean);
  return !lower.some((r) => tags.some((tag) => tag.toLowerCase() === r || tag.toLowerCase() === `contains-${r}`));
}

export interface SwapCandidate extends Nutrients { id: string; name: string; tags: string[] }

/**
 * Healthier swaps: same diet, calories within ±25% (or lower), and more protein or more fibre
 * or meaningfully fewer calories. Sorted by the size of the improvement.
 */
export function suggestSwaps(food: SwapCandidate, pool: SwapCandidate[], diet: string | null, restrictions: string[] = [], limit = 3) {
  return pool
    .filter((c) => c.id !== food.id && fitsDiet(c.tags, diet, restrictions))
    .filter((c) => c.calories <= food.calories * 1.25 && c.calories >= food.calories * 0.5)
    .map((c) => {
      const protein = c.proteinG - food.proteinG;
      const fibre = c.fibreG - food.fibreG;
      const cal = food.calories - c.calories;
      const score = protein * 2 + fibre * 2 + cal / 50;
      const reasons: string[] = [];
      if (protein >= 2) reasons.push(`+${r1(protein)} g protein`);
      if (fibre >= 1.5) reasons.push(`+${r1(fibre)} g fibre`);
      if (cal >= 40) reasons.push(`${Math.round(cal)} kcal fewer`);
      return { food: c, score, reasons };
    })
    .filter((x) => x.reasons.length > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Combine planned items into a grocery list: one line per food with its total servings. */
export function groceryList(items: Array<{ name: string; servings: number; servingDesc?: string | null }>) {
  const m = new Map<string, { name: string; servings: number; servingDesc: string | null }>();
  for (const it of items) {
    const k = it.name.trim().toLowerCase();
    const cur = m.get(k) ?? { name: it.name.trim(), servings: 0, servingDesc: it.servingDesc ?? null };
    cur.servings += it.servings;
    m.set(k, cur);
  }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name)).map((g) => ({
    name: g.name,
    quantity: `${r1(g.servings)} × ${g.servingDesc ?? 'serving'}`,
  }));
}

export const NUTRITION_ESTIMATE_NOTE = 'Nutrition values are estimates based on typical home recipes and published food tables. Actual values vary with recipe and portion size.';
