import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { api, formValues, useApi, useSubmit } from '../../lib/queries';
import { fmtDate } from '../../lib/format';
import { Button, Card, Empty, Field, FormFooter, Loading, Modal, Badge, useToast, Select } from '../../components/ui';
import { TrendChart } from '../../components/charts/TrendChart';
import { CATEGORY_LABEL, secs, type Exercise, type PersonalBest } from './types';

export function RecordsTab() {
  const recs = useApi<PersonalBest[]>('/api/fitness/records');
  const [sel, setSel] = useState<string | null>(null);
  const chosen = sel ?? recs.data?.find((r) => r.heaviestKg)?.exerciseId ?? null;
  const hist = useApi<Array<{ date: string; topWeightKg: number | null; totalReps: number }>>(chosen ? `/api/fitness/exercises/${chosen}/history` : null);
  const chosenName = recs.data?.find((r) => r.exerciseId === chosen)?.name;
  if (recs.isLoading) return <Loading />;
  if (!recs.data?.length) return <Card title="Personal records"><Empty body="Finish a workout to see your records here." /></Card>;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="Personal records" info="Estimated 1-rep max uses the Epley formula: weight × (1 + reps ÷ 30). It is an estimate.">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-ink-muted"><tr><th scope="col" className="py-2">Exercise</th><th scope="col">Best</th><th scope="col">Est. 1RM</th><th scope="col"><span className="sr-only">Chart</span></th></tr></thead>
            <tbody>{recs.data.map((r) => (
              <tr key={r.exerciseId} className="border-t border-line">
                <td className="py-2 font-medium">{r.name}</td>
                <td className="tabular-nums">{r.heaviestKg ? `${r.heaviestKg} kg` : r.mostReps ? `${r.mostReps} reps` : r.longestSec ? secs(r.longestSec) : '–'}
                  {(r.dates.heaviestKg ?? r.dates.mostReps) && <span className="block text-xs text-ink-muted">{fmtDate(r.dates.heaviestKg ?? r.dates.mostReps!, 'd LLL yyyy')}</span>}</td>
                <td className="tabular-nums">{r.best1RM ? `${r.best1RM} kg` : '–'}</td>
                <td>{r.heaviestKg ? <Button size="sm" variant="ghost" aria-pressed={chosen === r.exerciseId} onClick={() => setSel(r.exerciseId)}>Progress</Button> : null}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </Card>
      <Card title={chosenName ? `${chosenName}: top weight per session` : 'Progress'} accent="fitness">
        {!chosen ? <Empty body="Log weighted sets to see progress." /> : hist.isLoading ? <Loading /> : (
          <TrendChart kind="line" color="aqua" label={`${chosenName} top weight`} data={(hist.data ?? []).map((h) => ({ date: h.date, value: h.topWeightKg }))} format={(v) => `${v} kg`} />
        )}
      </Card>
    </div>
  );
}

export function LibraryTab() {
  const toast = useToast();
  const [cat, setCat] = useState('');
  const [q, setQ] = useState('');
  const lib = useApi<Exercise[]>(`/api/fitness/exercises?${new URLSearchParams({ ...(cat ? { category: cat } : {}), ...(q ? { q } : {}) })}`);
  const [open, setOpen] = useState(false);
  const create = useSubmit((b: unknown) => api.post('/api/fitness/exercises', b));
  return (
    <Card title="Exercise library" action={<Button size="sm" onClick={() => setOpen(true)}><Plus aria-hidden className="size-4" />Add your own</Button>}>
      <div className="mb-4 flex flex-wrap gap-3">
        <Field label="Search" className="min-w-40 flex-1"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} /></Field>
        <Field label="Muscle group"><Select value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All</option>{Object.entries(CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
      </div>
      {lib.isLoading ? <Loading /> : (lib.data ?? []).length === 0 ? <Empty body="No exercises match." /> : (
        <ul className="divide-y divide-line">{lib.data!.map((e) => (
          <li key={e.id} className="py-2.5">
            <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">{e.name}<Badge>{CATEGORY_LABEL[e.category]}</Badge><Badge>{e.equipment ?? 'Bodyweight'}</Badge>{!e.builtIn && <Badge tone="fitness">Yours</Badge>}</p>
            {e.description && <p className="mt-0.5 text-sm text-ink-muted">{e.description}</p>}
          </li>
        ))}</ul>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Add an exercise">
        <form noValidate className="space-y-4" onSubmit={async (e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          if (await create.submit(formValues(e.currentTarget))) { toast('Exercise added'); setOpen(false); }
        }}>
          <Field label="Name" error={create.fields.name}><input name="name" required maxLength={80} /></Field>
          <Field label="Muscle group"><Select name="category" defaultValue="FULL_BODY">{Object.entries(CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Equipment" optional hint="Leave empty for bodyweight"><input name="equipment" maxLength={60} /></Field>
          <Field label="Measured by"><Select name="measure" defaultValue="reps"><option value="reps">Reps</option><option value="time">Time</option><option value="distance">Distance</option></Select></Field>
          <Field label="How to do it" optional><textarea name="description" rows={3} maxLength={1000} /></Field>
          <FormFooter error={create.error} pending={create.pending} onCancel={() => setOpen(false)} label="Add exercise" />
        </form>
      </Modal>
    </Card>
  );
}
