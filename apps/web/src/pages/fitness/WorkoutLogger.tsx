import { useEffect, useMemo, useState } from 'react';
import { Check, Plus, Timer, Trash2, Trophy, X } from 'lucide-react';
import { api, useApi, useApiMutation } from '../../lib/queries';
import { Button, Card, ErrorState, Field, Loading, useToast, Select } from '../../components/ui';
import { cx } from '../../components/ui/cx';
import { secs, type Exercise, type WorkoutDetail, type WorkoutSet } from './types';

/** Rest timer: counts down, announces the end politely, can be skipped. */
function RestTimer({ until, total, onDone }: { until: number; total: number; onDone: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  useEffect(() => {
    if (left === 0) {
      const t = setTimeout(onDone, 1500);
      return () => clearTimeout(t);
    }
  }, [left, onDone]);
  return (
    <div className="sticky top-2 z-10 flex items-center gap-3 rounded-2xl border border-fitness bg-fitness-soft px-4 py-3 shadow-sm">
      <Timer aria-hidden className="size-5" />
      <div className="flex-1">
        <p className="text-sm font-semibold" aria-live={left === 0 ? 'assertive' : 'off'}>{left === 0 ? 'Rest done: next set' : `Rest ${secs(left)}`}</p>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white" aria-hidden>
          <div className="h-full bg-fitness-strong transition-[width] duration-300" style={{ width: `${(left / total) * 100}%` }} />
        </div>
      </div>
      <Button size="sm" variant="ghost" onClick={onDone}><X aria-hidden className="size-4" />Skip rest</Button>
    </div>
  );
}

function SetRow({ s, n, onTick, onDelete, rest }: { s: WorkoutSet; n: number; onTick: (s: WorkoutSet, v: Partial<WorkoutSet>) => void; onDelete: () => void; rest: boolean }) {
  const [reps, setReps] = useState(s.reps?.toString() ?? '');
  const [kg, setKg] = useState(s.weightKg?.toString() ?? '');
  const [sec, setSec] = useState(s.durationSec?.toString() ?? '');
  const timed = s.exercise.measure === 'time';
  const vals = () => ({ reps: reps === '' ? null : Number(reps), weightKg: kg === '' ? null : Number(kg), durationSec: sec === '' ? null : Number(sec) });
  return (
    <li className={cx('grid grid-cols-[2rem_1fr_1fr_auto_auto] items-end gap-2 py-1.5', s.completed && 'opacity-80')}>
      <span className="pb-3 text-sm font-semibold text-ink-muted">{n}</span>
      {timed ? (
        <Field label="Seconds" className="col-span-2"><input type="number" min={0} inputMode="numeric" value={sec} onChange={(e) => setSec(e.target.value)} disabled={rest} /></Field>
      ) : (
        <>
          <Field label="Reps"><input type="number" min={0} inputMode="numeric" value={reps} onChange={(e) => setReps(e.target.value)} disabled={rest} /></Field>
          <Field label="kg" optional><input type="number" min={0} step="0.5" inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value)} disabled={rest} /></Field>
        </>
      )}
      <button type="button" aria-pressed={s.completed} aria-label={`${s.completed ? 'Undo' : 'Complete'} set ${n} of ${s.exercise.name}`}
        onClick={() => onTick(s, { ...vals(), completed: !s.completed })}
        className={cx('mb-0.5 grid size-11 place-items-center rounded-xl border', s.completed ? 'border-fitness-strong bg-fitness text-ink' : 'border-line bg-white hover:bg-surface')}>
        <Check aria-hidden className="size-5" />
      </button>
      <button type="button" aria-label={`Delete set ${n}`} onClick={onDelete} className="mb-0.5 grid size-11 place-items-center rounded-xl text-ink-muted hover:text-danger"><Trash2 aria-hidden className="size-4" /></button>
    </li>
  );
}

export function WorkoutLogger({ id, onClose }: { id: string; onClose: () => void }) {
  const toast = useToast();
  const w = useApi<WorkoutDetail>(`/api/fitness/workouts/${id}`);
  const lib = useApi<Exercise[]>('/api/fitness/exercises');
  const [rest, setRest] = useState<{ until: number; total: number } | null>(null);
  const [adding, setAdding] = useState('');
  const patchSet = useApiMutation((v: { id: string; body: object }) => api.patch<{ newRecord: boolean }>(`/api/fitness/sets/${v.id}`, v.body));
  const addSet = useApiMutation((body: object) => api.post<{ newRecord: boolean }>(`/api/fitness/workouts/${id}/sets`, body));
  const delSet = useApiMutation((sid: string) => api.del(`/api/fitness/sets/${sid}`));
  const finish = useApiMutation((status: 'COMPLETED' | 'SKIPPED') => api.patch(`/api/fitness/workouts/${id}`, { status }));

  const groups = useMemo(() => {
    const m = new Map<string, WorkoutSet[]>();
    for (const s of w.data?.sets ?? []) m.set(s.exerciseId, [...(m.get(s.exerciseId) ?? []), s]);
    return [...m.entries()];
  }, [w.data]);

  if (w.isLoading) return <Loading />;
  if (!w.data) return <ErrorState onRetry={() => void w.refetch()} />;
  const done = w.data.status !== 'PLANNED';

  async function tick(s: WorkoutSet, body: Partial<WorkoutSet>) {
    try {
      const r = await patchSet.mutateAsync({ id: s.id, body });
      if (body.completed) {
        if (r.newRecord) toast(`New personal record: ${s.exercise.name}!`);
        const total = w.data!.restByExercise[s.exerciseId] ?? 60;
        if (total > 0) setRest({ until: Date.now() + total * 1000, total });
      }
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not save'); }
  }
  async function add(exerciseId: string, from?: WorkoutSet) {
    try {
      await addSet.mutateAsync({ exerciseId, reps: from?.reps ?? null, weightKg: from?.weightKg ?? null, durationSec: from?.durationSec ?? null, completed: false });
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not add'); }
  }

  return (
    <Card title={w.data.title} accent="fitness" action={<Button size="sm" variant="ghost" onClick={onClose}>Close</Button>}>
      {rest && !done && <RestTimer key={rest.until} until={rest.until} total={rest.total} onDone={() => setRest(null)} />}
      {done && <p className="mb-3 rounded-xl bg-surface px-3 py-2 text-sm">This workout is {w.data.status === 'COMPLETED' ? 'finished' : 'skipped'}.{w.data.caloriesEst !== null ? ` About ${w.data.caloriesEst} kcal (estimated).` : ''}</p>}
      {groups.length === 0 && <p className="text-sm text-ink-muted">No exercises yet. Add one below.</p>}
      <div className="space-y-5">
        {groups.map(([exId, sets]) => {
          const pb = w.data!.bests[exId];
          return (
            <section key={exId} aria-label={sets[0]!.exercise.name}>
              <h3 className="flex flex-wrap items-center gap-2 font-semibold">{sets[0]!.exercise.name}
                {pb && (pb.heaviestKg || pb.mostReps) && <span className="flex items-center gap-1 text-xs font-medium text-ink-muted"><Trophy aria-hidden className="size-3.5" />Best {pb.heaviestKg ? `${pb.heaviestKg} kg` : `${pb.mostReps} reps`}</span>}
              </h3>
              <ol>{sets.map((s, i) => <SetRow key={s.id} s={s} n={i + 1} rest={done} onTick={(x, v) => void tick(x, v)} onDelete={() => delSet.mutate(s.id)} />)}</ol>
              {!done && <Button size="sm" variant="ghost" onClick={() => void add(exId, sets.at(-1))}><Plus aria-hidden className="size-4" />Add set</Button>}
            </section>
          );
        })}
      </div>
      {!done && (
        <>
          <div className="mt-5 flex items-end gap-2 border-t border-line pt-4">
            <Field label="Add exercise" className="flex-1">
              <Select value={adding} onChange={(e) => setAdding(e.target.value)}>
                <option value="">Choose…</option>
                {(lib.data ?? []).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </Select>
            </Field>
            <Button variant="secondary" disabled={!adding} onClick={() => { void add(adding); setAdding(''); }}>Add</Button>
          </div>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => finish.mutate('SKIPPED', { onSuccess: onClose })}>Mark skipped</Button>
            <Button onClick={() => finish.mutate('COMPLETED', { onSuccess: () => { toast('Workout saved. Nice work.'); onClose(); } })} loading={finish.isPending}>Finish workout</Button>
          </div>
          <p className="mt-2 text-right text-xs text-ink-muted">Sets you didn’t tick are not saved when you finish.</p>
        </>
      )}
    </Card>
  );
}
