import { useState, type FormEvent } from 'react';
import { formValues, useApi, useSubmit } from '../../lib/queries';
import { Badge, Button, Field, FormFooter, Loading, Modal, Toggle } from '../../components/ui';
import { cx } from '../../components/ui/cx';
import type { Food } from './types';

export type Pick = { foodItemId: string; servings: number } | { custom: Record<string, unknown>; servings: number };

/** Search the food list (built-in and yours) and choose servings. `allowCustom` adds a quick custom entry. */
export function FoodPicker({ title, onClose, onPick, allowCustom }: {
  title: string; onClose: () => void; allowCustom?: boolean; onPick: (v: Pick) => Promise<boolean>;
}) {
  const [q, setQ] = useState('');
  const [fit, setFit] = useState(true);
  const [mode, setMode] = useState<'list' | 'custom'>('list');
  const [chosen, setChosen] = useState<Food | null>(null);
  const [servings, setServings] = useState('1');
  const [busy, setBusy] = useState(false);
  const foods = useApi<Food[]>(`/api/nutrition/foods?${new URLSearchParams({ ...(q ? { q } : {}), fitDiet: String(fit) })}`);
  const custom = useSubmit(async (v: Record<string, unknown>) => {
    if (!(await onPick({ custom: v, servings: 1 }))) throw new Error('Could not add');
  });
  const s = Number(servings);

  return (
    <Modal open onClose={onClose} title={title} description="All nutrition values are estimates.">
      {allowCustom && (
        <div role="group" aria-label="Entry type" className="mb-4 inline-flex rounded-xl border border-line p-0.5">
          {(['list', 'custom'] as const).map((m) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}
              className={cx('rounded-lg px-3 py-1.5 text-sm font-semibold', mode === m ? 'bg-highlight-soft' : 'text-ink-muted')}>
              {m === 'list' ? 'Food list' : 'Custom entry'}
            </button>
          ))}
        </div>
      )}
      {mode === 'custom' ? (
        <form noValidate className="space-y-3" onSubmit={async (e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          if (await custom.submit(formValues(e.currentTarget))) onClose();
        }}>
          <Field label="Name"><input name="name" required maxLength={100} /></Field>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Calories (kcal)"><input name="calories" type="number" min={0} required /></Field>
            <Field label="Protein (g)"><input name="proteinG" type="number" min={0} step="0.1" defaultValue={0} /></Field>
            <Field label="Carbs (g)"><input name="carbsG" type="number" min={0} step="0.1" defaultValue={0} /></Field>
            <Field label="Fat (g)"><input name="fatG" type="number" min={0} step="0.1" defaultValue={0} /></Field>
            <Field label="Fibre (g)"><input name="fibreG" type="number" min={0} step="0.1" defaultValue={0} /></Field>
          </div>
          <FormFooter error={custom.error ?? Object.values(custom.fields)[0]} pending={custom.pending} onCancel={onClose} label="Add" />
        </form>
      ) : (
        <div className="space-y-3">
          <Field label="Search foods"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. dal, idli, paneer" /></Field>
          <Toggle label="Only foods that fit my diet" checked={fit} onChange={setFit} />
          <div className="max-h-64 overflow-y-auto rounded-xl border border-line">
            {foods.isLoading ? <Loading /> : (foods.data ?? []).length === 0 ? (
              <p className="p-3 text-sm text-ink-muted">No foods match. Try another word, or add your own food on the Foods tab.</p>
            ) : (
              <ul aria-label="Foods">{foods.data!.map((f) => (
                <li key={f.id}>
                  <button type="button" aria-pressed={chosen?.id === f.id} onClick={() => setChosen(f)}
                    className={cx('flex w-full items-center gap-2 border-b border-line px-3 py-2 text-left text-sm last:border-0', chosen?.id === f.id ? 'bg-highlight-soft' : 'hover:bg-surface')}>
                    <span className="flex-1"><span className="font-medium">{f.name}</span> <span className="text-ink-muted">· {f.servingDesc}</span></span>
                    <span className="tabular-nums text-ink-muted">{f.calories} kcal</span>
                  </button>
                </li>
              ))}</ul>
            )}
          </div>
          {chosen && (
            <div className="rounded-xl bg-surface p-3 text-sm">
              <p className="flex flex-wrap items-center gap-2 font-semibold">{chosen.name}<Badge tone="estimated">Estimated</Badge></p>
              <p className="mt-1 text-ink-muted">Per {chosen.servingDesc}: {chosen.calories} kcal · protein {chosen.proteinG} g · carbs {chosen.carbsG} g · fat {chosen.fatG} g · fibre {chosen.fibreG} g</p>
              <p className="mt-1 text-xs text-ink-muted">Source: {chosen.valueSource}</p>
              <div className="mt-3 flex items-end gap-2">
                <Field label="Servings"><input type="number" min={0.25} max={20} step={0.25} value={servings} onChange={(e) => setServings(e.target.value)} /></Field>
                <p className="pb-3 text-sm">≈ {Math.round(chosen.calories * (s || 0))} kcal</p>
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button disabled={!chosen || !(s > 0)} loading={busy} onClick={async () => {
              setBusy(true);
              const ok = await onPick({ foodItemId: chosen!.id, servings: s });
              setBusy(false);
              if (ok) onClose();
            }}>Add</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
