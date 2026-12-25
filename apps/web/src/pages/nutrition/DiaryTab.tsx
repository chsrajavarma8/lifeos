import { useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Repeat2, Trash2 } from 'lucide-react';
import { addDays, type MealSlotKey } from '@lifeos/shared';
import { api, useApi, useApiMutation } from '../../lib/queries';
import { fmtDate } from '../../lib/format';
import { rangeDates, series, useRange } from '../../lib/range';
import { Badge, Button, Card, Empty, ErrorState, Loading, Modal, RangePicker, Stat, useToast } from '../../components/ui';
import { TrendChart } from '../../components/charts/TrendChart';
import { FoodPicker } from './FoodPicker';
import { SLOT_LABEL, macro, type Day, type Food, type MealItem, type Plan } from './types';

function Swaps({ item, onClose }: { item: MealItem; onClose: () => void }) {
  const s = useApi<Array<{ food: Food; reasons: string[] }>>(`/api/nutrition/foods/${item.foodItemId}/swaps`);
  return (
    <Modal open onClose={onClose} title={`Swaps for ${item.name}`} description="Similar foods that fit your diet, with more protein or fibre or fewer calories. Estimates only.">
      {s.isLoading ? <Loading /> : (s.data ?? []).length === 0 ? <Empty body="No better swap found in the food list. This choice is already reasonable." /> : (
        <ul className="divide-y divide-line text-sm">{s.data!.map((x) => (
          <li key={x.food.id} className="py-2">
            <p className="font-medium">{x.food.name} <span className="text-ink-muted">· {x.food.servingDesc} · {x.food.calories} kcal</span></p>
            <p className="text-ink-muted">{x.reasons.join(', ')}</p>
          </li>
        ))}</ul>
      )}
    </Modal>
  );
}

export function DiaryTab({ today }: { today: string }) {
  const toast = useToast();
  const [date, setDate] = useState(today);
  const day = useApi<Day>(`/api/nutrition/day?date=${date}`);
  const plan = useApi<Plan>(`/api/nutrition/plan?week=${date}`);
  const [range, setRange] = useRange('week');
  const { from, to } = rangeDates(range, today);
  const hist = useApi<{ days: Array<{ date: string; calories: number | null }> }>(`/api/nutrition/history?from=${from}&to=${to}`);
  const [adding, setAdding] = useState<MealSlotKey | null>(null);
  const [swap, setSwap] = useState<MealItem | null>(null);
  const del = useApiMutation((id: string) => api.del(`/api/nutrition/items/${id}`));
  const servings = useApiMutation((v: { id: string; servings: number }) => api.patch(`/api/nutrition/items/${v.id}`, { servings: v.servings }));
  const fromPlan = useApiMutation((slot: MealSlotKey) => api.post('/api/nutrition/day/from-plan', { date, slot }));
  const d = day.data;
  const t = d?.totals;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}><ChevronLeft aria-hidden className="size-4" /></Button>
          <h2 className="min-w-40 text-center font-semibold">{date === today ? 'Today' : fmtDate(date, 'cccc d LLL')}</h2>
          <Button variant="ghost" size="sm" aria-label="Next day" disabled={date >= today} onClick={() => setDate(addDays(date, 1))}><ChevronRight aria-hidden className="size-4" /></Button>
          {date !== today && <Button variant="ghost" size="sm" onClick={() => setDate(today)}>Today</Button>}
        </div>
        {day.isLoading ? <Loading /> : !d ? <ErrorState onRetry={() => void day.refetch()} /> : d.slots.map((s) => {
          const planned = (plan.data?.items ?? []).filter((p) => p.date === date && p.slot === s.slot).length;
          return (
            <Card key={s.slot} title={SLOT_LABEL[s.slot]} accent="highlight" action={
              <div className="flex gap-1">
                {planned > 0 && s.items.length === 0 && (
                  <Button size="sm" variant="ghost" onClick={() => fromPlan.mutate(s.slot, { onSuccess: () => toast('Added from your plan') })}>Add planned ({planned})</Button>
                )}
                <Button size="sm" variant="secondary" onClick={() => setAdding(s.slot)} aria-label={`Add food to ${SLOT_LABEL[s.slot]}`}><Plus aria-hidden className="size-4" />Add</Button>
              </div>}>
              {s.items.length === 0 ? <p className="text-sm text-ink-muted">Nothing logged.</p> : (
                <ul className="divide-y divide-line text-sm">{s.items.map((it) => (
                  <li key={it.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                    <span className="flex-1 font-medium">{it.name}</span>
                    <label className="flex items-center gap-1 text-ink-muted">
                      <span className="sr-only">Servings of {it.name}</span>
                      <input key={it.servings} type="number" min={0.25} max={20} step={0.25} defaultValue={it.servings} className="h-9 w-16 rounded-lg border border-line px-2 text-right"
                        onBlur={(e) => { const v = Number(e.target.value); if (v > 0 && v !== it.servings) servings.mutate({ id: it.id, servings: v }); }} />×
                    </label>
                    <span className="w-20 text-right tabular-nums">{it.calories} kcal</span>
                    {it.foodItemId && (
                      <button type="button" aria-label={`Healthier swaps for ${it.name}`} title="Healthier swaps" onClick={() => setSwap(it)} className="rounded p-1.5 text-ink-muted hover:text-ink"><Repeat2 aria-hidden className="size-4" /></button>
                    )}
                    <button type="button" aria-label={`Remove ${it.name}`} onClick={() => del.mutate(it.id)} className="rounded p-1.5 text-ink-muted hover:text-danger"><Trash2 aria-hidden className="size-4" /></button>
                  </li>
                ))}</ul>
              )}
              {s.totals && <p className="mt-2 text-xs text-ink-muted">{macro(s.totals)}</p>}
            </Card>
          );
        })}
      </div>
      <div className="space-y-6">
        <Card title="Day total" accent="highlight" action={<Badge tone="estimated">Estimated</Badge>}>
          {!t ? <Empty body="Log a meal to see totals." /> : (
            <div className="grid grid-cols-2 gap-2">
              <Stat label="Calories" estimated value={`${t.calories} kcal`} sub={d?.targets.calories ? `Target ${d.targets.calories} kcal` : 'No target set'} />
              <Stat label="Protein" estimated value={`${t.proteinG} g`} sub={d?.targets.proteinG ? `Target ${d.targets.proteinG} g` : undefined} />
              <Stat label="Carbs" estimated value={`${t.carbsG} g`} />
              <Stat label="Fat" estimated value={`${t.fatG} g`} />
              <Stat label="Fibre" estimated value={`${t.fibreG} g`} />
            </div>
          )}
          <p className="mt-3 text-xs text-ink-muted">{d?.note} For a medical diet, please follow your doctor or dietitian.</p>
        </Card>
        <Card title="Calories per day" accent="highlight" action={<RangePicker value={range} onChange={setRange} />}>
          {hist.isLoading ? <Loading /> : hist.data && (
            <TrendChart label="Estimated calories per day" color="orange" data={series(hist.data.days, (x) => x.calories, range)} format={(v) => `${v} kcal`}
              target={d?.targets.calories ? { value: d.targets.calories, label: 'Target' } : null} emptyBody="No meals logged in this period." />
          )}
        </Card>
      </div>
      {adding && (
        <FoodPicker allowCustom title={`Add to ${SLOT_LABEL[adding]}`} onClose={() => setAdding(null)} onPick={async (v) => {
          try {
            await api.post('/api/nutrition/items', { date, slot: adding, ...v });
            await day.refetch();
            void hist.refetch();
            toast('Added');
            return true;
          } catch (e) {
            toast(e instanceof Error ? e.message : 'Could not add');
            return false;
          }
        }} />
      )}
      {swap && <Swaps item={swap} onClose={() => setSwap(null)} />}
    </div>
  );
}
