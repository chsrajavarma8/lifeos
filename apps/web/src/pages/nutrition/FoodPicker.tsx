import { useState, type FormEvent } from 'react';
import { formValues } from '../../lib/queries';
import { Field, FormFooter, Modal, cx } from '../../components/ui';
import { FoodSearch, type FoodChoice } from './FoodSearch';

/** Add food to one meal: search the list (instant), your foods and Gemini, or type a custom entry. */
export function FoodPicker({ title, onClose, onPick }: { title: string; onClose: () => void; onPick: (c: FoodChoice, name: string) => Promise<boolean> }) {
  const [mode, setMode] = useState<'list' | 'custom'>('list');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const addCustom = async (f: HTMLFormElement) => {
    const v = formValues(f);
    const c = { name: String(v.name ?? '').trim(), calories: Number(v.calories ?? 0), proteinG: Number(v.proteinG ?? 0), carbsG: Number(v.carbsG ?? 0), fatG: Number(v.fatG ?? 0), fibreG: Number(v.fibreG ?? 0) };
    if (!c.name) { setError('Enter a name'); return; }
    setPending(true); setError(null);
    try { if (await onPick({ custom: c }, c.name)) f.reset(); } finally { setPending(false); }
  };
  return (
    <Modal open onClose={onClose} title={title} description="Values are approximate. You can add several foods; close when done.">
      <div role="group" aria-label="Entry type" className="mb-3 inline-flex rounded-xl border border-line p-0.5">
        {(['list', 'custom'] as const).map((m) => (
          <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}
            className={cx('h-10 rounded-lg px-3 text-sm font-semibold', mode === m ? 'bg-highlight-soft' : 'text-ink-muted')}>
            {m === 'list' ? 'Food list' : 'Custom entry'}
          </button>
        ))}
      </div>
      {mode === 'list' ? <FoodSearch onAdd={async (c, name) => { await onPick(c, name); }} /> : (
        <form noValidate className="space-y-3" onSubmit={async (e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          await addCustom(e.currentTarget);
        }}>
          <Field label="Name"><input name="name" required maxLength={100} /></Field>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Calories (kcal)"><input name="calories" type="number" min={0} required /></Field>
            <Field label="Protein (g)"><input name="proteinG" type="number" min={0} step="0.1" defaultValue={0} /></Field>
            <Field label="Carbs (g)"><input name="carbsG" type="number" min={0} step="0.1" defaultValue={0} /></Field>
            <Field label="Fat (g)"><input name="fatG" type="number" min={0} step="0.1" defaultValue={0} /></Field>
            <Field label="Fibre (g)"><input name="fibreG" type="number" min={0} step="0.1" defaultValue={0} /></Field>
          </div>
          <FormFooter error={error} pending={pending} onCancel={onClose} label="Add" />
        </form>
      )}
    </Modal>
  );
}
