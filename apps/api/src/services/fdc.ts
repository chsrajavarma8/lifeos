/**
 * USDA FoodData Central client (https://fdc.nal.usda.gov/api-guide). The key is read from the
 * server environment and sent in the X-Api-Key header (api.data.gov), never in the URL or to the browser.
 * Values are per 100 g for Foundation / SR Legacy foods. Status: tested against a mocked API, not verified live.
 */
export const FDC_BASE = 'https://api.nal.usda.gov/fdc/v1';
export class FdcError extends Error {}

// Nutrient ids and legacy numbers: energy kcal 1008/208 (Atwater 2047/957, 2048/958), protein 1003/203,
// fat 1004/204, carbohydrate 1005/205, fibre 1079/291.
const IDS = { calories: [1008, 2047, 2048], proteinG: [1003], fatG: [1004], carbsG: [1005], fibreG: [1079] } as const;
const NUMS = { calories: ['208', '957', '958'], proteinG: ['203'], fatG: ['204'], carbsG: ['205'], fibreG: ['291'] } as const;

interface RawNutrient {
  nutrientId?: number; nutrientNumber?: string; unitName?: string; value?: number;
  number?: string; amount?: number; nutrient?: { id?: number; number?: string; unitName?: string };
}

export function parseNutrients(list: RawNutrient[]) {
  const pickValue = (key: keyof typeof IDS) => {
    for (const n of list) {
      const id = n.nutrientId ?? n.nutrient?.id;
      const num = n.nutrientNumber ?? n.nutrient?.number ?? n.number;
      const unit = (n.unitName ?? n.nutrient?.unitName ?? '').toLowerCase();
      if (key === 'calories' && unit && unit !== 'kcal') continue;
      if ((id !== undefined && (IDS[key] as readonly number[]).includes(id)) || (num !== undefined && (NUMS[key] as readonly string[]).includes(num))) {
        const v = n.value ?? n.amount;
        if (typeof v === 'number' && Number.isFinite(v)) return Math.round(v * 10) / 10;
      }
    }
    return 0;
  };
  return { calories: pickValue('calories'), proteinG: pickValue('proteinG'), carbsG: pickValue('carbsG'), fatG: pickValue('fatG'), fibreG: pickValue('fibreG') };
}

async function call<T>(apiKey: string, path: string, init?: RequestInit, fetchImpl: typeof fetch = fetch): Promise<T> {
  let res: Response;
  try {
    res = await fetchImpl(`${FDC_BASE}${path}`, { ...init, headers: { 'X-Api-Key': apiKey, Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}) }, signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new FdcError('Could not reach USDA FoodData Central. Check your internet connection and try again.');
  }
  if (res.status === 401 || res.status === 403) throw new FdcError('USDA rejected the API key. Check the USDA key in Settings → Integrations.');
  if (res.status === 429) throw new FdcError('USDA rate limit reached. Please try again in an hour.');
  if (res.status === 404) throw new FdcError('That food was not found in USDA FoodData Central.');
  if (!res.ok) throw new FdcError(`USDA FoodData Central returned an error (${res.status}).`);
  return (await res.json()) as T;
}

export async function fdcSearch(apiKey: string, query: string, fetchImpl?: typeof fetch) {
  const data = await call<{ foods?: Array<{ fdcId: number; description: string; dataType?: string; foodNutrients?: RawNutrient[] }> }>(
    apiKey, '/foods/search', { method: 'POST', body: JSON.stringify({ query, pageSize: 15, dataType: ['Foundation', 'SR Legacy'] }) }, fetchImpl,
  );
  return (data.foods ?? []).map((f) => ({ fdcId: f.fdcId, name: f.description, dataType: f.dataType ?? null, per100g: parseNutrients(f.foodNutrients ?? []) }));
}

export async function fdcFood(apiKey: string, fdcId: number, fetchImpl?: typeof fetch) {
  const f = await call<{ fdcId: number; description: string; foodNutrients?: RawNutrient[] }>(apiKey, `/food/${fdcId}`, undefined, fetchImpl);
  return { fdcId: f.fdcId, name: f.description, per100g: parseNutrients(f.foodNutrients ?? []) };
}
