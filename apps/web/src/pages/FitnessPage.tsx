import { useSearchParams } from 'react-router';
import { Bed, Dumbbell, Play } from 'lucide-react';
import { CALORIES_FORMULA, todayLocal } from '@lifeos/shared';
import { useMe } from '../lib/auth';
import { api, useApi, useApiMutation } from '../lib/queries';
import { fmtDate, minutes } from '../lib/format';
import { Badge, Button, Card, Empty, ErrorState, Loading, PageHeader, SourceBadge, Stat, TabPanel, Tabs, useToast } from '../components/ui';
import type { Summary } from './fitness/types';
import { WorkoutLogger } from './fitness/WorkoutLogger';
import { RoutinesTab } from './fitness/Routines';
import { PlanTab } from './fitness/PlanTab';
import { LibraryTab, RecordsTab } from './fitness/RecordsTab';

const TABS = [
  { key: 'today', label: 'Workouts' },
  { key: 'routines', label: 'Routines' },
  { key: 'plan', label: 'Plan' },
  { key: 'records', label: 'Records' },
  { key: 'library', label: 'Exercises' },
] as const;
type TabKey = (typeof TABS)[number]['key'];

function Overview({ today, open }: { today: string; open: (id: string) => void }) {
  const toast = useToast();
  const sum = useApi<Summary>('/api/fitness/summary');
  const start = useApiMutation((body: object) => api.post<{ id: string }>('/api/fitness/workouts', body));
  if (sum.isLoading) return <Loading />;
  if (!sum.data) return <ErrorState onRetry={() => void sum.refetch()} />;
  const s = sum.data;
  const go = (body: object) => start.mutate({ date: today, ...body }, { onSuccess: (w) => open(w.id), onError: (e) => toast(e.message) });
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="space-y-6">
        <Card title="This week" icon={<Dumbbell className="size-5" />} accent="fitness">
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Workouts done" value={s.target ? `${s.doneThisWeek} of ${s.target}` : String(s.doneThisWeek)} sub={s.target ? undefined : 'Set a weekly target in Settings'} />
            <Stat label="Rest days logged" value={String(s.restDaysThisWeek)} />
          </div>
        </Card>
        <Card title="Today">
          {s.inProgress && (
            <div className="mb-4 flex items-center gap-3 rounded-xl bg-fitness-soft px-3 py-2">
              <p className="flex-1 text-sm"><strong>{s.inProgress.title}</strong> is in progress.</p>
              <Button size="sm" onClick={() => open(s.inProgress!.id)}>Continue</Button>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {s.todaysRoutines.map((r) => <Button key={r.id} onClick={() => go({ routineId: r.id })} loading={start.isPending}><Play aria-hidden className="size-4" />Start {r.name}</Button>)}
            <Button variant="secondary" onClick={() => go({ title: 'Workout' })}>Start empty workout</Button>
            <Button variant="ghost" onClick={() => start.mutate({ date: today, isRestDay: true }, { onSuccess: () => toast('Rest day logged. Recovery counts.') })}><Bed aria-hidden className="size-4" />Log rest day</Button>
          </div>
        </Card>
      </div>
      <Card title="Recent workouts" info={CALORIES_FORMULA}>
        {s.recent.length === 0 ? <Empty body="No workouts yet. Start one from a routine or an empty workout." /> : (
          <ul className="divide-y divide-line text-sm">{s.recent.map((w) => (
            <li key={w.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <span className="w-24 text-ink-muted">{fmtDate(w.date)}</span>
              <button type="button" className="flex-1 text-left font-medium hover:underline disabled:no-underline" disabled={w.isRestDay} onClick={() => open(w.id)}>{w.title}</button>
              {!w.isRestDay && <span className="text-ink-muted">{w._count.sets} sets{w.durationMin ? ` · ${minutes(w.durationMin)}` : ''}</span>}
              {w.status !== 'COMPLETED' && <Badge>{w.status === 'PLANNED' ? 'In progress' : 'Skipped'}</Badge>}
              {w.caloriesEst !== null && <Badge tone="estimated">≈{w.caloriesEst} kcal · Estimated</Badge>}
              <SourceBadge source={w.source} />
            </li>
          ))}</ul>
        )}
      </Card>
    </div>
  );
}

export function FitnessPage() {
  const me = useMe();
  const today = todayLocal(me.data?.profile.timeZone ?? 'Asia/Kolkata');
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t.key === params.get('tab'))?.key ?? 'today') as TabKey;
  const workout = params.get('workout');
  const start = useApiMutation((routineId: string) => api.post<{ id: string }>('/api/fitness/workouts', { date: today, routineId }));
  const open = (id: string) => setParams({ tab: 'today', workout: id });
  return (
    <div className="space-y-6">
      <PageHeader title="Fitness" description="Routines, workouts with a rest timer, personal records and an approved weekly plan." />
      <Tabs label="Fitness sections" items={[...TABS]} value={tab} onChange={(k) => setParams({ tab: k }, { replace: true })} />
      <TabPanel id={tab}>
        {tab === 'today' && (workout ? <WorkoutLogger key={workout} id={workout} onClose={() => setParams({ tab: 'today' })} /> : <Overview today={today} open={open} />)}
        {tab === 'routines' && <RoutinesTab onStart={(id) => start.mutate(id, { onSuccess: (w) => open(w.id) })} />}
        {tab === 'plan' && <PlanTab />}
        {tab === 'records' && <RecordsTab />}
        {tab === 'library' && <LibraryTab />}
      </TabPanel>
    </div>
  );
}
