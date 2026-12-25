import { useMemo, useState, type FormEvent } from 'react';
import { Leaf, Plus, Search, Sparkles } from 'lucide-react';
import { MEAL_TYPE_LABEL, STATIC_FOOD_NOTE, normaliseQuery, searchStaticFoods, type FoodMealType } from '@lifeos/shared';
import { api, useApi } from '../../lib/queries';
import { Badge, Button, Dropdown, cx } from '../../components/ui';
import type { Food } from './types';

export type FoodChoice =
  | { staticFoodId: string }
  | { foodItemId: string }
  | { custom: { name: string; calories: number; proteinG: number; carbsG: number; fatG: number; fibreG: number } };

interface Row {
  key: string; name: string; serving: string; calories: number; proteinG: number; veg: boolean | null; mealType: FoodMealType | null;
  from: 'list' | 'yours' | 'gemini'; choice: FoodChoice;
}
interface AiFood { name: string; serving: string; calories: number; proteinG: number; carbsG: number; fatG: number; fibreG: number; mealType: FoodMealType; veg: boolean }
interface SearchResult { query: string; ai: AiFood[]; saved: AiFood[]; source: 'local' | 'saved' | 'gemini'; message?: string }

type MealFilter = 'all' | FoodMealType;
type VegFilter = 'all' | 'veg' | 'nonveg';
const MEAL_OPTIONS: Array<{ value: MealFilter; label: string }> = [{ value: 'all', label: 'Any meal' }, ...(Object.entries(MEAL_TYPE_LABEL) as Array<[FoodMealType, string]>).map(([value, label]) => ({ value, label }))];
const VEG_OPTIONS: Array<{ value: VegFilter; label: string }> = [{ value: 'all', label: 'Veg & non-veg' }, { value: 'veg', label: 'Veg only' }, { value: 'nonveg', label: 'Non-veg only' }];

/** Answers already fetched this session, so asking again costs nothing (the server also keeps them). */
const asked = new Map<string, SearchResult>();
const aiRow = (f: AiFood, i: number): Row => ({
  key: `ai:${f.name}:${i}`, name: f.name, serving: f.serving, calories: Math.round(f.calories), proteinG: f.proteinG, veg: f.veg, mealType: f.mealType, from: 'gemini',
  choice: { custom: { name: `${f.name} (${f.serving})`.slice(0, 100), calories: Math.round(f.calories), proteinG: f.proteinG, carbsG: f.carbsG, fatG: f.fatG, fibreG: f.fibreG } },
});

/**
 * Food search: the built-in South Indian list and your own foods are filtered as you type (no request).
 * Gemini is asked only when you submit a search, and each answer is saved, so a repeat search is free.
 */
export function FoodSearch({ onAdd, addLabel = 'Add' }: { onAdd: (c: FoodChoice, name: string) => Promise<void>; addLabel?: string }) {
  const [q, setQ] = useState('');
  const [meal, setMeal] = useState<MealFilter>('all');
  const [veg, setVeg] = useState<VegFilter>('all');
  const [ai, setAi] = useState<SearchResult | null>(null);
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const own = useApi<Food[]>('/api/nutrition/foods', { staleTime: 5 * 60_000 });
  const nq = normaliseQuery(q);

  const rows = useMemo(() => {
    const vegOk = (v: boolean | null) => veg === 'all' || v === null || (veg === 'veg' ? v : !v);
    const words = nq ? nq.split(' ') : [];
    const mine: Row[] = (own.data ?? [])
      .filter((f) => words.every((w) => f.name.toLowerCase().includes(w)))
      .map((f) => ({ key: `own:${f.id}`, name: f.name, serving: f.servingDesc, calories: f.calories, proteinG: f.proteinG, veg: f.tags.includes('nonveg') ? false : f.tags.includes('veg') || f.tags.includes('vegan') ? true : null, mealType: null, from: 'yours' as const, choice: { foodItemId: f.id } }))
      .filter((r) => vegOk(r.veg) && meal === 'all');
    const list: Row[] = searchStaticFoods({ q: nq, mealType: meal === 'all' ? undefined : meal, veg })
      .map((f) => ({ key: f.id, name: f.name, serving: f.serving, calories: f.calories, proteinG: f.proteinG, veg: f.veg, mealType: f.mealType, from: 'list' as const, choice: { staticFoodId: f.id } }));
    const fromAi: Row[] = ai && ai.query === nq ? [...ai.saved, ...ai.ai].map(aiRow).filter((r) => vegOk(r.veg) && (meal === 'all' || r.mealType === meal)) : [];
    const seen = new Set<string>();
    return [...mine, ...list, ...fromAi].filter((r) => { const k = r.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  }, [own.data, nq, meal, veg, ai]);

  const ask = async (e?: FormEvent) => {
    e?.preventDefault();
    if (nq.length < 2) return;
    const local = rows.some((r) => r.from !== 'gemini');
    const key = `${nq}|${local}`;
    setAskError(null);
    const hit = asked.get(key);
    if (hit) { setAi(hit); return; }
    setAsking(true);
    try {
      const r = await api.post<SearchResult>('/api/nutrition/search', { q: nq, more: local });
      asked.set(key, r);
      setAi(r);
      if (r.message) setAskError(r.message);
      else if (local && r.ai.length === 0 && r.saved.length === 0) setAskError('Gemini found nothing more for that search.');
    } catch (x) { setAskError(x instanceof Error ? x.message : 'Search failed'); } finally { setAsking(false); }
  };

  const shown = rows.slice(0, 60);
  const geminiShown = ai !== null && ai.query === nq && ai.source !== 'local';
  return (
    <div className="space-y-3 text-sm">
      <form onSubmit={(e) => void ask(e)} className="flex flex-wrap items-end gap-2" role="search">
        <label className="relative min-w-48 flex-1">
          <span className="sr-only">Search foods</span>
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
          <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setAskError(null); }} placeholder="Search foods" className="!h-10 !pl-9" maxLength={80} />
        </label>
        <Dropdown label="Meal type" value={meal} options={MEAL_OPTIONS} onChange={setMeal} />
        <Dropdown label="Veg or non-veg" value={veg} options={VEG_OPTIONS} onChange={setVeg} align="end" />
      </form>

      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
        <Badge tone="estimated">Approximate</Badge>
        <span>{rows.length} {rows.length === 1 ? 'food' : 'foods'} · {STATIC_FOOD_NOTE}</span>
      </div>

      <ul aria-label="Foods" className="max-h-[26rem] divide-y divide-line overflow-y-auto rounded-xl border border-line bg-white/60">
        {shown.length === 0 && (
          <li className="p-3 text-ink-muted">{nq ? 'Not in the list. Press Enter or “Ask Gemini” to look it up (saved for next time).' : 'No foods match these filters.'}</li>
        )}
        {shown.map((r) => (
          <li key={r.key} className="flex min-h-12 items-center gap-2 px-3 py-1.5">
            <span role={r.veg === null ? undefined : 'img'} aria-label={r.veg === null ? undefined : r.veg ? 'Vegetarian' : 'Non-vegetarian'} className={cx('size-2.5 shrink-0 rounded-sm border', r.veg === null ? 'border-ink-faint' : r.veg ? 'border-[#15803d] bg-[#16a34a]' : 'border-[#b91c1c] bg-[#dc2626]')} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-ink">{r.name}</span>
              <span className="block truncate text-xs text-ink-muted">
                {r.serving} · {r.calories} kcal · P {r.proteinG} g{r.mealType ? ` · ${MEAL_TYPE_LABEL[r.mealType]}` : ''}
                {r.from === 'yours' && ' · yours'}{r.from === 'gemini' && ' · from Gemini'}
              </span>
            </span>
            <Button size="sm" variant="secondary" disabled={adding !== null} aria-label={`${addLabel} ${r.name}`}
              onClick={async () => { setAdding(r.key); try { await onAdd(r.choice, r.name); } finally { setAdding(null); } }}>
              <Plus aria-hidden className="size-4" />{adding === r.key ? 'Adding…' : addLabel}
            </Button>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="ghost" disabled={nq.length < 2 || asking} onClick={() => void ask()}>
          <Sparkles aria-hidden className="size-4" />{asking ? 'Asking Gemini…' : rows.some((r) => r.from !== 'gemini') ? 'Not here? Ask Gemini' : 'Ask Gemini'}
        </Button>
        {geminiShown && !askError && <span className="flex items-center gap-1 text-xs text-ink-muted"><Leaf aria-hidden className="size-3" />{ai.source === 'saved' ? 'From your saved results (no new Gemini call).' : 'Saved, so this search is free next time.'}</span>}
        {askError && <span role="status" className="text-xs text-ink-muted">{askError}</span>}
      </div>
    </div>
  );
}
