import { Link } from 'react-router';
import { DateTime } from 'luxon';
import { Sparkles } from 'lucide-react';
import type { WorkoutPlan } from '@lifeos/shared';
import { api, useApi, useApiMutation } from '../../lib/queries';
import { Button, Card, Empty, Loading, useToast } from '../../components/ui';
import { secs } from './types';

interface Proposal { id: string; title: string; status: string; payload: WorkoutPlan }

export function PlanTab() {
  const toast = useToast();
  const req = useApi<{ missing: string[] }>('/api/fitness/plan/requirements');
  const prop = useApi<Proposal | null>('/api/fitness/plan/proposal');
  const propose = useApiMutation(() => api.post<Proposal>('/api/fitness/plan/propose'));
  const approve = useApiMutation((id: string) => api.post<{ routines: number }>(`/api/fitness/plan/proposals/${id}/approve`));
  const reject = useApiMutation((id: string) => api.post(`/api/fitness/plan/proposals/${id}/reject`));
  if (req.isLoading || prop.isLoading) return <Loading />;
  const missing = req.data?.missing ?? [];
  const p = prop.data;

  return (
    <div className="space-y-6">
      {missing.length > 0 ? (
        <Card title="A plan needs a few answers first" accent="fitness">
          <p className="text-sm text-ink-muted">LIFEOS only suggests a workout plan once it knows enough to keep it safe and suitable:</p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">{missing.map((m) => <li key={m}>{m}</li>)}</ul>
          <Link to="/settings?tab=fitness" className="mt-4 inline-flex h-11 items-center rounded-xl bg-fitness px-4 text-sm font-semibold text-ink">Answer in Settings</Link>
        </Card>
      ) : !p ? (
        <Card title="Workout plan" accent="fitness">
          <Empty title="No plan proposed" body="Generate a weekly plan from your level, goal, equipment, experience and recovery needs. Nothing changes until you approve it." />
          <Button className="mt-4" loading={propose.isPending} onClick={() => propose.mutate(undefined, { onError: (e) => toast(e.message) })}><Sparkles aria-hidden className="size-4" />Propose a plan</Button>
        </Card>
      ) : (
        <Card title={p.title} accent="fitness">
          <p className="-mt-2 mb-4 text-sm text-ink-muted">Waiting for your approval. Approving creates one routine per training day and replaces routines from any earlier approved plan. Routines you made yourself are kept.</p>
          <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{p.payload.days.map((d) => (
            <li key={d.weekday} className="rounded-xl border border-line p-3">
              <p className="text-sm font-semibold">{DateTime.fromObject({ weekday: d.weekday as 1 }).toFormat('cccc')} · {d.title}</p>
              {d.rest ? <p className="mt-1 text-sm text-ink-muted">Rest and recovery. A walk or light stretching is fine.</p> : (
                <ul className="mt-2 space-y-1 text-sm">{d.exercises.map((e) => (
                  <li key={e.exerciseId} className="flex justify-between gap-2"><span>{e.name}</span><span className="tabular-nums text-ink-muted">{e.sets} × {e.reps ?? (e.durationSec ? secs(e.durationSec) : '')}</span></li>
                ))}</ul>
              )}
            </li>
          ))}</ol>
          <ul className="mt-4 space-y-1 text-sm text-ink-muted">{p.payload.notes.map((n) => <li key={n}>• {n}</li>)}</ul>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => reject.mutate(p.id)}>Reject</Button>
            <Button variant="secondary" onClick={() => propose.mutate(undefined)}>Propose again</Button>
            <Button loading={approve.isPending} onClick={() => approve.mutate(p.id, { onSuccess: (r) => toast(`Plan approved: ${r.routines} routines created`) })}>Approve plan</Button>
          </div>
        </Card>
      )}
    </div>
  );
}
