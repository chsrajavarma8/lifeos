import { useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { api, useApi, useApiMutation, useSubmit } from '../../lib/queries';
import { WEEKDAYS } from '../../lib/constants';
import { Button, Card, Empty, Field, FormFooter, Loading, Modal, useToast, Select } from '../../components/ui';
import { secs, type Exercise, type Routine } from './types';

interface Row { exerciseId: string; targetSets: number | null; targetReps: number | null; targetWeightKg: number | null; targetDurationSec: number | null; restSec: number | null }

function RoutineDialog({ routine, onClose }: { routine: Routine | null; onClose: () => void }) {
  const lib = useApi<Exercise[]>('/api/fitness/exercises');
  const toast = useToast();
  const [name, setName] = useState(routine?.name ?? '');
  const [days, setDays] = useState<number[]>(routine?.daysOfWeek ?? []);
  const [rows, setRows] = useState<Row[]>(routine?.exercises.map((e) => ({ exerciseId: e.exerciseId, targetSets: e.targetSets, targetReps: e.targetReps, targetWeightKg: e.targetWeightKg, targetDurationSec: e.targetDurationSec, restSec: e.restSec })) ?? []);
  const [pick, setPick] = useState('');
  const save = useSubmit((b: unknown) => (routine ? api.patch(`/api/fitness/routines/${routine.id}`, b) : api.post('/api/fitness/routines', b)));
  const byId = new Map((lib.data ?? []).map((e) => [e.id, e]));
  const num = (v: string) => (v === '' ? null : Number(v));
  const set = (i: number, k: keyof Row, v: string) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: num(v) } : r)));
  const move = (i: number, d: -1 | 1) => setRows((rs) => { const c = [...rs]; const [x] = c.splice(i, 1); c.splice(i + d, 0, x!); return c; });

  return (
    <Modal open onClose={onClose} title={routine ? 'Edit routine' : 'New routine'}>
      <form noValidate className="space-y-4" onSubmit={async (e: FormEvent) => {
        e.preventDefault();
        if (await save.submit({ name, daysOfWeek: days, exercises: rows })) { toast('Routine saved'); onClose(); }
      }}>
        <Field label="Name" error={save.fields.name}><input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required /></Field>
        <fieldset>
          <legend className="text-sm font-medium">Days (optional)</legend>
          <div className="mt-2 flex flex-wrap gap-2">{WEEKDAYS.map((w, i) => (
            <label key={w} className="flex min-h-10 items-center gap-1.5 rounded-lg border border-line px-2.5 text-sm has-[:checked]:border-fitness-strong has-[:checked]:bg-fitness-soft">
              <input type="checkbox" checked={days.includes(i + 1)} onChange={(e) => setDays((d) => (e.target.checked ? [...d, i + 1].sort() : d.filter((x) => x !== i + 1)))} />{w}
            </label>
          ))}</div>
        </fieldset>
        <ol className="space-y-3">{rows.map((r, i) => {
          const ex = byId.get(r.exerciseId);
          const timed = ex?.measure === 'time' || ex?.category === 'CARDIO';
          return (
            <li key={`${r.exerciseId}-${i}`} className="rounded-xl border border-line p-3">
              <div className="mb-2 flex items-center gap-1">
                <span className="flex-1 text-sm font-semibold">{ex?.name ?? 'Exercise'}</span>
                <button type="button" aria-label={`Move ${ex?.name} up`} disabled={i === 0} onClick={() => move(i, -1)} className="rounded p-1.5 disabled:opacity-30"><ArrowUp aria-hidden className="size-4" /></button>
                <button type="button" aria-label={`Move ${ex?.name} down`} disabled={i === rows.length - 1} onClick={() => move(i, 1)} className="rounded p-1.5 disabled:opacity-30"><ArrowDown aria-hidden className="size-4" /></button>
                <button type="button" aria-label={`Remove ${ex?.name}`} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} className="rounded p-1.5 text-ink-muted hover:text-danger"><Trash2 aria-hidden className="size-4" /></button>
              </div>
              <div className="grid grid-cols-4 gap-2">
                <Field label="Sets"><input type="number" min={1} max={20} value={r.targetSets ?? ''} onChange={(e) => set(i, 'targetSets', e.target.value)} /></Field>
                {timed
                  ? <Field label="Seconds" className="col-span-2"><input type="number" min={1} value={r.targetDurationSec ?? ''} onChange={(e) => set(i, 'targetDurationSec', e.target.value)} /></Field>
                  : <><Field label="Reps"><input type="number" min={1} value={r.targetReps ?? ''} onChange={(e) => set(i, 'targetReps', e.target.value)} /></Field>
                    <Field label="kg" optional><input type="number" min={0} step="0.5" value={r.targetWeightKg ?? ''} onChange={(e) => set(i, 'targetWeightKg', e.target.value)} /></Field></>}
                <Field label="Rest (s)"><input type="number" min={0} max={900} value={r.restSec ?? ''} onChange={(e) => set(i, 'restSec', e.target.value)} /></Field>
              </div>
            </li>
          );
        })}</ol>
        <div className="flex items-end gap-2">
          <Field label="Add exercise" className="flex-1">
            <Select value={pick} onChange={(e) => setPick(e.target.value)}><option value="">Choose…</option>{(lib.data ?? []).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</Select>
          </Field>
          <Button variant="secondary" disabled={!pick} onClick={() => { setRows((rs) => [...rs, { exerciseId: pick, targetSets: 3, targetReps: 10, targetWeightKg: null, targetDurationSec: null, restSec: 60 }]); setPick(''); }}>Add</Button>
        </div>
        <FormFooter error={save.error ?? save.fields._} pending={save.pending} onCancel={onClose} label="Save routine" />
      </form>
    </Modal>
  );
}

export function RoutinesTab({ onStart }: { onStart: (routineId: string) => void }) {
  const routines = useApi<Routine[]>('/api/fitness/routines');
  const del = useApiMutation((id: string) => api.del(`/api/fitness/routines/${id}`));
  const [edit, setEdit] = useState<Routine | null | 'new'>(null);
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button onClick={() => setEdit('new')}><Plus aria-hidden className="size-4" />New routine</Button></div>
      {routines.isLoading ? <Loading /> : (routines.data ?? []).length === 0 ? (
        <Card title="Routines"><Empty title="No routines yet" body="Build your own, or generate a plan on the Plan tab and approve it." /></Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">{routines.data!.map((r) => (
          <Card key={r.id} as="article" title={r.name} accent="fitness" action={
            <div className="flex gap-1">
              <button type="button" aria-label={`Edit ${r.name}`} onClick={() => setEdit(r)} className="rounded-lg p-1.5 text-ink-muted hover:bg-surface"><Pencil aria-hidden className="size-4" /></button>
              <button type="button" aria-label={`Delete ${r.name}`} onClick={() => del.mutate(r.id)} className="rounded-lg p-1.5 text-ink-muted hover:text-danger"><Trash2 aria-hidden className="size-4" /></button>
            </div>}>
            {r.daysOfWeek.length > 0 && <p className="-mt-2 mb-2 text-xs text-ink-muted">{r.daysOfWeek.map((d) => WEEKDAYS[d - 1]).join(', ')}</p>}
            <ul className="space-y-1 text-sm">{r.exercises.map((e) => (
              <li key={e.id} className="flex justify-between gap-2"><span>{e.exercise.name}</span>
                <span className="tabular-nums text-ink-muted">{e.targetSets ?? '–'} × {e.targetDurationSec ? secs(e.targetDurationSec) : e.targetReps ?? '–'}{e.targetWeightKg ? ` @ ${e.targetWeightKg} kg` : ''}</span></li>
            ))}</ul>
            <Button className="mt-4" onClick={() => onStart(r.id)}><Play aria-hidden className="size-4" />Start this routine</Button>
          </Card>
        ))}</div>
      )}
      {edit && <RoutineDialog routine={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}
