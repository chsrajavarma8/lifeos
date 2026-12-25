import { useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight, Copy, Plus, ShoppingBasket, Trash2, X } from 'lucide-react';
import { MEAL_SLOTS, addDays, isoWeekday, type MealSlotKey } from '@lifeos/shared';
import { api, useApi, useApiMutation } from '../../lib/queries';
import { fmtDate } from '../../lib/format';
import { Badge, Button, Card, Empty, Field, Loading, useToast } from '../../components/ui';
import { FoodPicker } from './FoodPicker';
import { SLOT_LABEL, type Plan } from './types';

const mondayOf = (d: string) => addDays(d, 1 - isoWeekday(d));

export function PlanTab({ today }: { today: string }) {
  const toast = useToast();
  const [week, setWeek] = useState(mondayOf(today));
  const plan = useApi<Plan>(`/api/nutrition/plan?week=${week}`);
  const [adding, setAdding] = useState<{ date: string; slot: MealSlotKey } | null>(null);
  const del = useApiMutation((id: string) => api.del(`/api/nutrition/plan/items/${id}`));
  const copy = useApiMutation(() => api.post('/api/nutrition/plan/copy-previous', { week }));
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const items = plan.data?.items ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" aria-label="Previous week" onClick={() => setWeek(addDays(week, -7))}><ChevronLeft aria-hidden className="size-4" /></Button>
        <h2 className="font-semibold">Week of {fmtDate(week, 'd LLL')}</h2>
        <Button variant="ghost" size="sm" aria-label="Next week" onClick={() => setWeek(addDays(week, 7))}><ChevronRight aria-hidden className="size-4" /></Button>
        <span className="flex-1" />
        <Button variant="secondary" size="sm" onClick={() => copy.mutate(undefined, { onSuccess: () => toast('Copied last week'), onError: (e) => toast(e.message) })}>
          <Copy aria-hidden className="size-4" />Copy last week
        </Button>
      </div>
      <p className="text-sm text-ink-muted">Planning here doesn’t log anything. On the day, use “Add planned” in the diary if you ate it.</p>
      {plan.isLoading ? <Loading /> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">{days.map((d) => {
          const tot = plan.data?.days.find((x) => x.date === d)?.totals;
          return (
            <Card key={d} as="article" title={fmtDate(d, 'ccc d LLL')} accent={d === today ? 'highlight' : 'none'}>
              {MEAL_SLOTS.map((slot) => {
                const its = items.filter((i) => i.date === d && i.slot === slot);
                return (
                  <div key={slot} className="border-t border-line py-1.5 first:border-0">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-ink-muted">{SLOT_LABEL[slot]}</span>
                      <button type="button" aria-label={`Plan ${SLOT_LABEL[slot]} on ${fmtDate(d, 'cccc')}`} onClick={() => setAdding({ date: d, slot })}
                        className="grid size-8 place-items-center rounded text-ink-muted hover:bg-surface hover:text-ink"><Plus aria-hidden className="size-4" /></button>
                    </div>
                    {its.map((i) => (
                      <p key={i.id} className="flex items-center gap-1 text-sm">
                        <span className="flex-1">{i.name}{i.servings !== 1 ? ` × ${i.servings}` : ''}</span>
                        <button type="button" aria-label={`Remove ${i.name}`} onClick={() => del.mutate(i.id)} className="rounded p-1 text-ink-muted hover:text-danger"><X aria-hidden className="size-3.5" /></button>
                      </p>
                    ))}
                  </div>
                );
              })}
              {tot && <p className="mt-2 text-xs text-ink-muted">≈ {tot.calories} kcal · protein {tot.proteinG} g (estimated)</p>}
            </Card>
          );
        })}</div>
      )}
      {adding && (
        <FoodPicker title={`Plan ${SLOT_LABEL[adding.slot]} · ${fmtDate(adding.date, 'ccc d LLL')}`} onClose={() => setAdding(null)} onPick={async (v) => {
          if (!('foodItemId' in v)) return false;
          try {
            await api.post('/api/nutrition/plan/items', { ...adding, ...v });
            await plan.refetch();
            return true;
          } catch (e) {
            toast(e instanceof Error ? e.message : 'Could not add');
            return false;
          }
        }} />
      )}
    </div>
  );
}

export function GroceriesTab({ today }: { today: string }) {
  const toast = useToast();
  const [w, setW] = useState(mondayOf(today));
  const plan = useApi<Plan>(`/api/nutrition/plan?week=${w}`);
  const gen = useApiMutation(() => api.post<{ count: number }>('/api/nutrition/plan/groceries/generate', { week: w }));
  const tick = useApiMutation((v: { id: string; checked: boolean }) => api.patch(`/api/nutrition/groceries/${v.id}`, { checked: v.checked }));
  const del = useApiMutation((id: string) => api.del(`/api/nutrition/groceries/${id}`));
  const add = useApiMutation((name: string) => api.post('/api/nutrition/groceries', { name, week: w }));
  const [name, setName] = useState('');
  const g = plan.data?.groceries ?? [];
  return (
    <Card title={`Grocery list · week of ${fmtDate(w, 'd LLL')}`} icon={<ShoppingBasket className="size-5" />} accent="highlight" action={
      <div className="flex gap-1">
        <Button size="sm" variant="ghost" aria-label="Previous week" onClick={() => setW(addDays(w, -7))}><ChevronLeft aria-hidden className="size-4" /></Button>
        <Button size="sm" variant="ghost" aria-label="Next week" onClick={() => setW(addDays(w, 7))}><ChevronRight aria-hidden className="size-4" /></Button>
      </div>}>
      <Button variant="secondary" className="mb-4" onClick={() => gen.mutate(undefined, { onSuccess: (r) => toast(`${r.count} items from your meal plan`), onError: (e) => toast(e.message) })}>
        Build from meal plan
      </Button>
      <form className="mb-4 flex items-end gap-2" onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (name.trim()) add.mutate(name.trim(), { onSuccess: () => setName('') });
      }}>
        <Field label="Add an item" className="flex-1"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} /></Field>
        <Button type="submit" variant="secondary">Add</Button>
      </form>
      {plan.isLoading ? <Loading /> : g.length === 0 ? <Empty body="No items yet. Plan meals for the week, then build the list." /> : (
        <ul className="divide-y divide-line">{g.map((x) => (
          <li key={x.id} className="flex items-center gap-3 py-2 text-sm">
            <label className="flex flex-1 cursor-pointer items-center gap-3">
              <input type="checkbox" className="size-5" checked={x.checked} onChange={(e) => tick.mutate({ id: x.id, checked: e.target.checked })} />
              <span className={x.checked ? 'text-ink-muted line-through' : ''}>{x.name}</span>
              {x.quantity && <Badge>{x.quantity}</Badge>}
            </label>
            <button type="button" aria-label={`Remove ${x.name}`} onClick={() => del.mutate(x.id)} className="rounded p-1 text-ink-muted hover:text-danger"><Trash2 aria-hidden className="size-4" /></button>
          </li>
        ))}</ul>
      )}
    </Card>
  );
}
