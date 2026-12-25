import { useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import type { MealSlotKey } from '@lifeos/shared';
import { api, formValues, useApi } from '../../lib/queries';
import { Button, Card, Dropdown, Field, FormFooter, useToast } from '../../components/ui';
import { FoodSearch } from './FoodSearch';
import { useDiary } from './useDiary';
import { SLOTS, SLOT_LABEL, slotForNow, type Food } from './types';

const DIET_TAGS = [['veg', 'Vegetarian'], ['vegan', 'Vegan'], ['egg', 'Contains egg'], ['nonveg', 'Meat or fish']] as const;

/** The one food list: the South Indian list, your own foods and saved Gemini finds. Add straight to today. */
export function FoodListTab({ today }: { today: string }) {
  const toast = useToast();
  const qc = useQueryClient();
  const diary = useDiary();
  const [slot, setSlot] = useState<MealSlotKey>(() => slotForNow());
  const own = useApi<Food[]>('/api/nutrition/foods', { staleTime: 5 * 60_000 });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const setOwn = (fn: (xs: Food[]) => Food[]) => qc.setQueryData<Food[]>(['/api/nutrition/foods'], (xs) => fn(xs ?? []));

  const create = async (f: HTMLFormElement) => {
    setPending(true); setError(null); setFields({});
    try {
      const food = await api.post<Food>('/api/nutrition/foods', { ...formValues(f), tags: new FormData(f).getAll('tags') as string[] });
      setOwn((xs) => [...xs, { ...food, fitsDiet: true }].sort((a, b) => a.name.localeCompare(b.name)));
      f.reset();
      toast(`Saved ${food.name} to your foods`);
    } catch (e) {
      const fx = (e as { fields?: Record<string, string> }).fields;
      if (fx && Object.keys(fx).length) setFields(fx); else setError(e instanceof Error ? e.message : 'Could not save');
    } finally { setPending(false); }
  };

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <Card title="Food list" accent="highlight" action={<Dropdown label="Add to meal" value={slot} align="end" options={SLOTS.map((s) => ({ value: s, label: `Add to ${SLOT_LABEL[s].toLowerCase()}` }))} onChange={setSlot} />}>
        <FoodSearch addLabel="Add" onAdd={async (choice, name) => {
          try { await diary.add(today, slot, choice); toast(`Added ${name} to today’s ${SLOT_LABEL[slot].toLowerCase()}`); }
          catch (e) { toast(e instanceof Error ? e.message : 'Could not add'); }
        }} />
      </Card>
      <div className="space-y-3">
        <Card title="Add your own food" accent="highlight">
          <form noValidate className="space-y-3" onSubmit={(e: FormEvent<HTMLFormElement>) => { e.preventDefault(); void create(e.currentTarget); }}>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Name" error={fields.name}><input name="name" required maxLength={100} /></Field>
              <Field label="Serving" hint="e.g. 1 bowl" error={fields.servingDesc}><input name="servingDesc" required maxLength={60} /></Field>
              <Field label="Calories (kcal)" error={fields.calories}><input name="calories" type="number" min={0} required /></Field>
              <Field label="Protein (g)"><input name="proteinG" type="number" min={0} step="0.1" defaultValue={0} /></Field>
              <Field label="Carbs (g)"><input name="carbsG" type="number" min={0} step="0.1" defaultValue={0} /></Field>
              <Field label="Fat (g)"><input name="fatG" type="number" min={0} step="0.1" defaultValue={0} /></Field>
            </div>
            <fieldset>
              <legend className="text-sm font-medium">Diet</legend>
              <div className="mt-2 flex flex-wrap gap-3 text-sm">{DIET_TAGS.map(([v, l]) => (
                <label key={v} className="flex min-h-10 items-center gap-1.5"><input type="checkbox" name="tags" value={v} />{l}</label>
              ))}</div>
            </fieldset>
            <FormFooter error={error ?? fields._} pending={pending} label="Save food" />
          </form>
        </Card>
        {(own.data ?? []).length > 0 && (
          <Card title="Your foods">
            <ul className="divide-y divide-line">{own.data!.map((f) => (
              <li key={f.id} className="flex items-center gap-2 py-1">
                <span className="min-w-0 flex-1 truncate"><span className="font-medium">{f.name}</span> <span className="text-ink-muted">· {f.servingDesc} · {f.calories} kcal</span></span>
                <Button size="sm" variant="ghost" aria-label={`Delete ${f.name}`} onClick={async () => {
                  setOwn((xs) => xs.filter((x) => x.id !== f.id));
                  try { await api.del(`/api/nutrition/foods/${f.id}`); } catch (e) { void own.refetch(); toast(e instanceof Error ? e.message : 'Could not delete'); }
                }}><Trash2 aria-hidden className="size-4" /></Button>
              </li>
            ))}</ul>
          </Card>
        )}
      </div>
    </div>
  );
}
