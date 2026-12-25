import { useState } from 'react';
import { DateTime } from 'luxon';
import { ChevronLeft, ChevronRight, Plus, Repeat2, Trash2 } from 'lucide-react';
import { addDays, type MealSlotKey } from '@lifeos/shared';
import { useApi } from '../../lib/queries';
import { fmtDate } from '../../lib/format';
import { rangeDates, series, useRange } from '../../lib/range';
import { Badge, Button, Card, Empty, ErrorState, Loading, Modal, RangePicker, Stat, useToast } from '../../components/ui';
import { TrendChart } from '../../components/charts/TrendChart';
import { FoodPicker } from './FoodPicker';
import { useDiary } from './useDiary';
import { SLOT_LABEL, dayUrl, macro, type Day, type MealItem } from './types';

function Swaps({ item, onClose }: { item: MealItem; onClose: () => void }) {
  const q = item.staticFoodId ? `staticFoodId=${encodeURIComponent(item.staticFoodId)}` : `foodItemId=${encodeURIComponent(item.foodItemId ?? '')}`;
  const s = useApi<Array<{ food: { id: string; name: string; serving: string; calories: number }; reasons: string[] }>>(`/api/nutrition/swaps?${q}`, { staleTime: Infinity });
  return (
    <Modal open onClose={onClose} title={`Swaps for ${item.name}`} description="Similar foods that fit your diet, with more protein or fibre or fewer calories. Approximate.">
      {s.isLoading ? <Loading /> : (s.data ?? []).length === 0 ? <Empty body="No better swap found in the food list. This choice is already reasonable." /> : (
        <ul className="divide-y divide-line text-sm">{s.data!.map((x) => (
          <li key={x.food.id} className="py-2">
            <p className="font-medium">{x.food.name} <span className="text-ink-muted">· {x.food.serving} · {x.food.calories} kcal</span></p>
            <p className="text-ink-muted">{x.reasons.join(', ')}</p>
          </li>
        ))}</ul>
      )}
    </Modal>
  );
}

/** One day of food by meal. Adding, editing and removing update the list at once; you stay on this tab. */
export function DiaryTab({ today, date, onDate, timeZone }: { today: string; date: string; onDate: (d: string) => void; timeZone: string }) {
  const toast = useToast();
  const diary = useDiary();
  const day = useApi<Day>(dayUrl(date));
  const [range, setRange] = useRange('week');
  const { from, to } = rangeDates(range, today);
  const hist = useApi<{ days: Array<{ date: string; calories: number | null }> }>(`/api/nutrition/history?from=${from}&to=${to}`);
  const [adding, setAdding] = useState<MealSlotKey | null>(null);
  const [swap, setSwap] = useState<MealItem | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const d = day.data;
  const t = d?.totals;
  const run = async (id: string, fn: () => Promise<unknown>, done?: string) => {
    setBusy(id);
    try { await fn(); if (done) toast(done); } catch (e) { toast(e instanceof Error ? e.message : 'Could not save'); } finally { setBusy(null); }
  };

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="space-y-3">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" aria-label="Previous day" onClick={() => onDate(addDays(date, -1))}><ChevronLeft aria-hidden className="size-4" /></Button>
          <h2 className="min-w-36 text-center text-base font-semibold">{date === today ? 'Today' : fmtDate(date, 'cccc d LLL')}</h2>
          <Button variant="ghost" size="sm" aria-label="Next day" disabled={date >= addDays(today, 14)} onClick={() => onDate(addDays(date, 1))}><ChevronRight aria-hidden className="size-4" /></Button>
          {date !== today && <Button variant="ghost" size="sm" onClick={() => onDate(today)}>Today</Button>}
        </div>
        {day.isLoading ? <Loading /> : !d ? <ErrorState onRetry={() => void day.refetch()} /> : d.slots.map((s) => (
          <Card key={s.slot} title={SLOT_LABEL[s.slot]} accent="highlight" action={
            <Button size="sm" variant="secondary" onClick={() => setAdding(s.slot)} aria-label={`Add food to ${SLOT_LABEL[s.slot]}`}><Plus aria-hidden className="size-4" />Add</Button>}>
            {s.items.length === 0 ? <p className="text-ink-muted">Nothing logged.</p> : (
              <ul className="divide-y divide-line">{s.items.map((it) => (
                <li key={it.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
                  <span className="min-w-0 flex-1 font-medium">
                    {it.time && <span className="mr-1.5 tabular-nums text-ink-muted">{DateTime.fromISO(it.time).setZone(timeZone).toFormat('HH:mm')}</span>}
                    {it.name}{it.planned && <Badge tone="productivity" className="ml-1.5">Planned</Badge>}
                  </span>
                  <label className="flex items-center gap-1 text-ink-muted">
                    <span className="sr-only">Servings of {it.name}</span>
                    <input key={it.servings} type="number" min={0.25} max={20} step={0.25} defaultValue={it.servings} className="!h-10 !w-16 text-right"
                      onBlur={(e) => { const v = Number(e.target.value); if (v > 0 && v !== it.servings) void run(it.id, () => diary.setServings(it.id, v)); }} />×
                  </label>
                  <span className="w-16 text-right tabular-nums">{Math.round(it.calories)} kcal</span>
                  {(it.staticFoodId || it.foodItemId) && (
                    <button type="button" aria-label={`Healthier swaps for ${it.name}`} title="Healthier swaps" onClick={() => setSwap(it)} className="grid size-10 place-items-center rounded-lg text-ink-muted hover:text-ink"><Repeat2 aria-hidden className="size-4" /></button>
                  )}
                  <button type="button" aria-label={`Remove ${it.name}`} disabled={busy === it.id} onClick={() => void run(it.id, () => diary.remove(it.id), `Removed ${it.name}`)} className="grid size-10 place-items-center rounded-lg text-ink-muted hover:text-danger"><Trash2 aria-hidden className="size-4" /></button>
                </li>
              ))}</ul>
            )}
            {s.totals && <p className="mt-2 text-xs text-ink-muted">{macro(s.totals)}</p>}
          </Card>
        ))}
      </div>
      <div className="space-y-3">
        <Card title="Day total" accent="highlight" action={<Badge tone="estimated">Estimated</Badge>}>
          {!t ? <Empty body="Log a meal to see totals." /> : (
            <div className="grid grid-cols-2 gap-2">
              <Stat label="Calories" estimated value={`${Math.round(t.calories)} kcal`} sub={d?.targets.calories ? `Target ${d.targets.calories} kcal` : 'No target set'} />
              <Stat label="Protein" estimated value={`${t.proteinG} g`} sub={d?.targets.proteinG ? `Target ${d.targets.proteinG} g` : undefined} />
              <Stat label="Carbs" estimated value={`${t.carbsG} g`} />
              <Stat label="Fat" estimated value={`${t.fatG} g`} />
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
        <FoodPicker title={`Add to ${SLOT_LABEL[adding]}`} onClose={() => setAdding(null)} onPick={async (choice, name) => {
          try { await diary.add(date, adding, choice); toast(`Added ${name} to ${SLOT_LABEL[adding].toLowerCase()}`); return true; }
          catch (e) { toast(e instanceof Error ? e.message : 'Could not add'); return false; }
        }} />
      )}
      {swap && <Swaps item={swap} onClose={() => setSwap(null)} />}
    </div>
  );
}
