import { useState, type FormEvent } from 'react';
import { Flame, Pause, Pencil, Play, Plus, Trash2, Trophy } from 'lucide-react';
import { DateTime } from 'luxon';
import { HABITS_FORMULA, todayLocal } from '@lifeos/shared';
import { useMe } from '../lib/auth';
import { api, formValues, useApi, useApiMutation, useSubmit } from '../lib/queries';
import { WEEKDAYS } from '../lib/constants';
import { pct } from '../lib/format';
import { Button, Card, CheckboxGroup, InfoTip, Empty, ErrorState, Field, FormFooter, Loading, Modal, PageHeader, Stat, useToast } from '../components/ui';
import { cx } from '../components/ui/cx';

interface HabitDay { date: string; scheduled: boolean; paused: boolean; completed: boolean; future: boolean }
interface HabitRow {
  id: string; name: string; description: string | null; icon: string | null; daysOfWeek: number[]; targetCount: number; startDate: string;
  pausedNow: boolean; current: number; longest: number; completion: number | null; days: HabitDay[];
  pattern: Array<{ weekday: number; percent: number | null; scheduled: number }>; insight: string | null; scheduledToday: boolean; doneToday: boolean; source: string;
}
interface Report { from: string; to: string; today: string; habits: HabitRow[] }

/** Examples are only suggestions; nothing is added unless you choose it. */
const EXAMPLES = ['Drink a glass of water after waking', 'Read 10 pages', 'Walk 20 minutes', 'Stretch for 5 minutes', 'No phone in bed', 'Plan tomorrow'];

function HabitDialog({ habit, open, onClose, preset }: { habit: HabitRow | null; open: boolean; onClose: () => void; preset?: string }) {
  const save = useSubmit((b: unknown) => (habit ? api.patch(`/api/habits/${habit.id}`, b) : api.post('/api/habits', b)));
  const toast = useToast();
  return (
    <Modal open={open} onClose={onClose} title={habit ? 'Edit habit' : 'New habit'}>
      <form noValidate className="space-y-4" onSubmit={async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (await save.submit(formValues(e.currentTarget))) { toast(habit ? 'Habit updated' : 'Habit added'); onClose(); }
      }}>
        <Field label="Name" error={save.fields.name}><input name="name" required maxLength={80} defaultValue={habit?.name ?? preset ?? ''} /></Field>
        <Field label="Why it matters" optional><input name="description" maxLength={500} defaultValue={habit?.description ?? ''} /></Field>
        <CheckboxGroup name="daysOfWeek" legend="Days" numeric options={WEEKDAYS.map((w, i) => ({ value: i + 1, label: w }))}
          defaultValue={habit?.daysOfWeek ?? [1, 2, 3, 4, 5, 6, 7]} hint={save.fields.daysOfWeek} />
        <FormFooter error={save.error ?? save.fields._} pending={save.pending} onCancel={onClose} label={habit ? 'Save' : 'Add habit'} />
      </form>
    </Modal>
  );
}

function cellClass(d: HabitDay) {
  if (d.future) return 'bg-transparent border border-dashed border-line';
  if (!d.scheduled) return 'bg-surface';
  if (d.paused) return 'bg-surface bg-[repeating-linear-gradient(45deg,transparent,transparent_3px,rgb(148_163_184/0.35)_3px,rgb(148_163_184/0.35)_4px)]';
  return d.completed ? 'bg-fitness' : 'bg-white border border-line';
}
function cellLabel(d: HabitDay) {
  const when = DateTime.fromISO(d.date).toFormat('cccc d LLL');
  if (d.future) return `${when}: upcoming`;
  if (!d.scheduled) return `${when}: not scheduled`;
  if (d.paused) return `${when}: paused`;
  return `${when}: ${d.completed ? 'done' : 'not done'}`;
}

function HabitCard({ h, today, onEdit }: { h: HabitRow; today: string; onEdit: () => void }) {
  const toast = useToast();
  const log = useApiMutation((v: { date: string; completed: boolean }) => api.put(`/api/habits/${h.id}/log`, v));
  const pause = useApiMutation(() => api.post(`/api/habits/${h.id}/${h.pausedNow ? 'resume' : 'pause'}`));
  const del = useApiMutation(() => api.del(`/api/habits/${h.id}`));
  const [optimistic, setOptimistic] = useState<{ value: boolean; base: boolean } | null>(null);
  const doneToday = optimistic && optimistic.base === h.doneToday ? optimistic.value : h.doneToday;
  const week = h.days.slice(-7);
  const [confirmDelete, setConfirmDelete] = useState(false);

  function toggle(date: string, completed: boolean) {
    if (date === today) setOptimistic({ value: completed, base: h.doneToday });
    log.mutate({ date, completed }, { onError: (e) => { setOptimistic(null); toast(e.message); } });
  }

  return (
    <Card as="article" title={h.name} accent={h.pausedNow ? 'none' : 'fitness'}
      action={
        <div className="flex gap-1">
          <button type="button" aria-label={`Edit ${h.name}`} onClick={onEdit} className="rounded-lg p-1.5 text-ink-muted hover:bg-surface hover:text-ink"><Pencil aria-hidden className="size-4" /></button>
          <button type="button" aria-label={h.pausedNow ? `Resume ${h.name}` : `Pause ${h.name}`} onClick={() => pause.mutate(undefined)} className="rounded-lg p-1.5 text-ink-muted hover:bg-surface hover:text-ink">
            {h.pausedNow ? <Play aria-hidden className="size-4" /> : <Pause aria-hidden className="size-4" />}
          </button>
          <button type="button" aria-label={`Delete ${h.name}`} onClick={() => setConfirmDelete(true)} className="rounded-lg p-1.5 text-ink-muted hover:bg-surface hover:text-danger"><Trash2 aria-hidden className="size-4" /></button>
        </div>
      }>
      {h.description && <p className="-mt-2 mb-3 text-sm text-ink-muted">{h.description}</p>}
      <div className="flex flex-wrap items-center gap-4">
        {h.pausedNow ? (
          <p className="rounded-lg bg-surface px-3 py-2 text-sm">Paused. Your streak is kept while paused.</p>
        ) : h.scheduledToday ? (
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-line px-3 py-2 text-sm font-semibold has-[:checked]:border-fitness has-[:checked]:bg-fitness-soft">
            <input type="checkbox" className="size-5 accent-[var(--color-fitness-strong)]" checked={doneToday} onChange={(e) => toggle(today, e.target.checked)} />
            {doneToday ? 'Done today' : 'Mark done today'}
          </label>
        ) : <p className="text-sm text-ink-muted">Not scheduled today</p>}
        <div className="flex gap-4 text-sm">
          <span className="flex items-center gap-1"><Flame aria-hidden className="size-4 text-highlight-strong" /><strong>{h.current}</strong> day streak</span>
          <span className="flex items-center gap-1 text-ink-muted"><Trophy aria-hidden className="size-4" />best {h.longest}</span>
        </div>
      </div>
      <div className="mt-4">
        <p className="mb-1 text-xs font-semibold text-ink-muted">This week</p>
        <ol className="grid grid-cols-7 gap-1.5">{week.map((d) => (
          <li key={d.date} className="text-center">
            <span className="block text-[11px] text-ink-muted" aria-hidden>{DateTime.fromISO(d.date).toFormat('ccc')}</span>
            {d.scheduled && !d.paused && !d.future ? (
              <button type="button" aria-pressed={d.completed} aria-label={cellLabel(d)} onClick={() => toggle(d.date, !d.completed)}
                className={cx('mx-auto mt-0.5 block size-8 rounded-lg', cellClass(d))} />
            ) : <span role="img" aria-label={cellLabel(d)} className={cx('mx-auto mt-0.5 block size-8 rounded-lg', cellClass(d))} />}
          </li>
        ))}</ol>
      </div>
      <details className="mt-4">
        <summary className="cursor-pointer text-sm font-semibold">Last 30 days and patterns</summary>
        <div className="mt-3 grid grid-cols-10 gap-1" role="list" aria-label="Last 30 days">
          {h.days.map((d) => <span key={d.date} role="listitem" aria-label={cellLabel(d)} title={cellLabel(d)} className={cx('aspect-square rounded', cellClass(d))} />)}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Stat label="Completion (30 days)" value={pct(h.completion)} />
          <Stat label="Scheduled" value={h.daysOfWeek.length === 7 ? 'Every day' : h.daysOfWeek.map((n) => WEEKDAYS[n - 1]).join(', ')} />
        </div>
        {h.insight && <p className="mt-3 rounded-xl bg-highlight-soft px-3 py-2 text-sm">{h.insight}</p>}
      </details>
      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title={`Delete “${h.name}”?`} description="This removes the habit and all its ticks. Pausing keeps your history instead."
        footer={<><Button variant="ghost" onClick={() => setConfirmDelete(false)}>Cancel</Button><Button variant="danger" onClick={() => del.mutate(undefined)}>Delete</Button></>}>
        {null}
      </Modal>
    </Card>
  );
}

export function HabitsPage() {
  const me = useMe();
  const today = todayLocal(me.data?.profile.timeZone ?? 'Asia/Kolkata');
  const rep = useApi<Report>('/api/habits/report');
  const [dialog, setDialog] = useState<{ habit: HabitRow | null; preset?: string } | null>(null);
  const habits = rep.data?.habits ?? [];
  const dueToday = habits.filter((h) => h.scheduledToday);
  const doneToday = dueToday.filter((h) => h.doneToday).length;

  return (
    <div className="space-y-6">
      <PageHeader title="Habits" description="Small things, done on the days you choose. Missing a day is fine. Pausing keeps your streak."
        actions={<Button onClick={() => setDialog({ habit: null })}><Plus aria-hidden className="size-4" />New habit</Button>} />
      {rep.isLoading ? <Loading /> : rep.isError ? <ErrorState onRetry={() => void rep.refetch()} /> : habits.length === 0 ? (
        <Card title="Start with one habit">
          <Empty title="No habits yet" body="Pick one small habit to begin. These are only ideas; nothing is added unless you choose it." />
          <div className="mt-4 flex flex-wrap gap-2">{EXAMPLES.map((ex) => <Button key={ex} variant="secondary" size="sm" onClick={() => setDialog({ habit: null, preset: ex })}>{ex}</Button>)}</div>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat label="Done today" value={dueToday.length ? `${doneToday} of ${dueToday.length}` : <span className="text-sm">Nothing due</span>} />
            <Stat label="Best current streak" value={`${Math.max(...habits.map((h) => h.current))} days`} />
            <div className="col-span-2 flex items-center gap-2 rounded-2xl border border-line bg-white px-4 text-sm text-ink-muted sm:col-span-1">Completion counts scheduled days only <InfoTip text={HABITS_FORMULA} /></div>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">{habits.map((h) => <HabitCard key={h.id} h={h} today={today} onEdit={() => setDialog({ habit: h })} />)}</div>
        </>
      )}
      {dialog && <HabitDialog open habit={dialog.habit} preset={dialog.preset} onClose={() => setDialog(null)} />}
    </div>
  );
}
