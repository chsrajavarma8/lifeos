import { useState, type FormEvent } from 'react';
import { CalendarClock, Check, Clock, Scissors, Trash2, X } from 'lucide-react';
import { DateTime } from 'luxon';
import { SCHEDULER_RULES } from '@lifeos/shared';
import { api, formValues, useApi, useSubmit } from '../../lib/queries';
import type { Proposal, Task } from '../../lib/types';
import { BLOCK_LABEL, BLOCK_STYLE } from '../../lib/calendarStyle';
import { minutes } from '../../lib/format';
import { Badge, Button, ErrorState, Field, FormFooter, InfoTip, Loading, Modal, useToast, Select } from '../ui';
import { cx } from '../ui/cx';

/** Create or edit a task. */
export function TaskDialog({ open, onClose, task, defaultDate }: { open: boolean; onClose: () => void; task?: Task | null; defaultDate?: string }) {
  const toast = useToast();
  const s = useSubmit((body: Record<string, unknown>) => (task ? api.patch(`/api/tasks/${task.id}`, body) : api.post('/api/tasks', body)));
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    if (await s.submit({ ...v, topRank: v.topRank ?? null })) {
      toast(task ? 'Task updated' : 'Task added');
      onClose();
    }
  }
  return (
    <Modal open={open} onClose={onClose} title={task ? 'Edit task' : 'Add task'}>
      <form noValidate onSubmit={onSubmit} className="space-y-4">
        <Field label="Title" error={s.fields.title}><input name="title" defaultValue={task?.title ?? ''} required maxLength={200} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Day" optional error={s.fields.date} hint="Leave empty for an undated to-do."><input name="date" type="date" defaultValue={task?.date ?? defaultDate ?? ''} /></Field>
          <Field label="Estimate (minutes)" optional error={s.fields.estimateMin}><input name="estimateMin" type="number" min={5} max={720} step={5} defaultValue={task?.estimateMin ?? ''} /></Field>
          <Field label="Priority"><Select name="priority" data-type="number" defaultValue={task?.priority ?? 2}><option value={1}>High</option><option value={2}>Medium</option><option value={3}>Low</option></Select></Field>
          <Field label="Top priority slot" optional hint="Up to three per day."><Select name="topRank" data-type="number" defaultValue={task?.topRank ?? ''}><option value="">None</option><option value={1}>#1</option><option value={2}>#2</option><option value={3}>#3</option></Select></Field>
          <Field label="Status"><Select name="status" defaultValue={task?.status ?? 'NOT_STARTED'}><option value="NOT_STARTED">Not started</option><option value="IN_PROGRESS">In progress</option><option value="COMPLETED">Completed</option><option value="POSTPONED">Postponed</option></Select></Field>
          <Field label="Category" optional><input name="category" defaultValue={task?.category ?? ''} maxLength={40} placeholder="e.g. College" /></Field>
        </div>
        <Field label="Notes" optional><textarea name="notes" rows={3} defaultValue={task?.notes ?? ''} /></Field>
        <FormFooter error={s.error} pending={s.pending} onCancel={onClose} label={task ? 'Save changes' : 'Add task'} />
      </form>
    </Modal>
  );
}

/** Shows the exact changes of a proposal; nothing becomes active until Approve. */
export function ProposalDialog({ proposalId, onClose }: { proposalId: string | null; onClose: () => void }) {
  const p = useApi<Proposal>(proposalId ? `/api/plans/proposals/${proposalId}` : null);
  const toast = useToast();
  const approve = useSubmit(() => api.post(`/api/plans/proposals/${proposalId}/approve`));
  const reject = useSubmit(() => api.post(`/api/plans/proposals/${proposalId}/reject`));
  const days = p.data?.payload.days ?? [];
  const placed = days.reduce((n, d) => n + d.blocks.filter((b) => !b.locked).length, 0);
  return (
    <Modal open={!!proposalId} onClose={onClose} title={p.data?.title ?? 'Proposed plan'} description="Review every block. Nothing changes until you press Approve."
      footer={p.data?.status === 'PENDING' ? (
        <>
          <Button variant="secondary" loading={reject.pending} onClick={async () => { if (await reject.submit(undefined)) { toast('Plan rejected'); onClose(); } }}><X aria-hidden className="size-4" />Reject</Button>
          <Button loading={approve.pending} onClick={async () => { if (await approve.submit(undefined)) { toast('Plan approved and added to your day'); onClose(); } }}><Check aria-hidden className="size-4" />Approve {placed} blocks</Button>
        </>
      ) : undefined}>
      {p.isLoading ? <Loading /> : !p.data ? <ErrorState onRetry={() => void p.refetch()} /> : (
        <div className="space-y-5">
          <div className="flex items-start gap-2 text-sm text-ink-muted">
            <span>How this plan was made</span><InfoTip text={SCHEDULER_RULES} />
          </div>
          {p.data.status !== 'PENDING' && <Badge>{p.data.status.toLowerCase()}</Badge>}
          {p.data.payload.assumedHours && <p className="rounded-xl bg-highlight-soft px-3 py-2 text-sm text-ink">Wake-up and bedtime aren't set, so 07:00–23:00 was assumed. Set them in Settings → Routine.</p>}
          {(approve.error || reject.error) && <ErrorState message={approve.error ?? reject.error ?? ''} />}
          {days.map((d) => (
            <section key={d.date} aria-label={DateTime.fromISO(d.date).toFormat('cccc d LLLL')}>
              <h3 className="mb-2 flex items-baseline justify-between text-sm font-bold text-ink">
                {DateTime.fromISO(d.date).toFormat('cccc d LLL')}
                <span className="text-xs font-medium text-ink-muted">{minutes(d.freeMinutes)} left free</span>
              </h3>
              {d.blocks.length === 0 ? <p className="text-sm text-ink-muted">Nothing to schedule.</p> : (
                <ul className="space-y-1">
                  {d.blocks.map((b, i) => (
                    <li key={i} className={cx('flex items-center gap-3 rounded-lg border-l-4 px-3 py-1.5 text-sm text-ink', BLOCK_STYLE[b.kind] ?? 'bg-white')}>
                      <span className="w-24 shrink-0 font-mono text-xs tabular-nums">{b.start}–{b.end}</span>
                      <span className="flex-1 truncate">{b.title}</span>
                      <span className="text-xs text-ink-muted">{b.locked ? 'Fixed' : BLOCK_LABEL[b.kind]}</span>
                    </li>
                  ))}
                </ul>
              )}
              {d.unscheduled.length > 0 && (
                <div className="mt-2 rounded-xl border border-line bg-white p-3">
                  <p className="text-xs font-semibold text-ink">Not scheduled</p>
                  <ul className="mt-1 space-y-0.5 text-xs text-ink-muted">
                    {d.unscheduled.map((u, i) => <li key={i}><span className="text-ink">{u.title}</span>: {u.reason}</li>)}
                  </ul>
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </Modal>
  );
}

interface MissedOptions { task: Task; shorterMinutes: number; slots: Array<{ date: string; startTime: string; endTime: string }> }

/** Kind choices for a missed task: never moves it automatically. */
export function MissedTaskDialog({ task, onClose }: { task: Task | null; onClose: () => void }) {
  const opts = useApi<MissedOptions>(task ? `/api/tasks/${task.id}/missed-options` : null);
  const toast = useToast();
  const act = useSubmit((body: unknown) => api.post(`/api/tasks/${task!.id}/missed`, body));
  const [postponeDate, setPostponeDate] = useState('');
  async function run(body: unknown, msg: string) {
    if (await act.submit(body)) { toast(msg); onClose(); }
  }
  return (
    <Modal open={!!task} onClose={onClose} title={task ? `“${task.title}”` : ''} description="This didn't happen as planned, and that's fine. Pick one realistic next step.">
      {opts.isLoading ? <Loading /> : !opts.data ? <ErrorState onRetry={() => void opts.refetch()} /> : (
        <div className="space-y-3">
          {act.error && <ErrorState message={act.error} />}
          <button type="button" className="panel flex w-full items-center gap-3 p-3 text-left hover:bg-white" onClick={() => run({ action: 'shorter', minutes: opts.data!.shorterMinutes }, 'Short version added to today')}>
            <Scissors aria-hidden className="size-5 text-productivity-strong" />
            <span><span className="block text-sm font-semibold text-ink">Do a shorter version today</span><span className="text-xs text-ink-muted">{opts.data.shorterMinutes} minutes in your next free slot</span></span>
          </button>
          {opts.data.slots.length > 0 && (
            <div className="panel p-3">
              <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink"><Clock aria-hidden className="size-4" />Pick a free slot</p>
              <div className="flex flex-wrap gap-2">
                {opts.data.slots.map((s) => (
                  <Button key={`${s.date}${s.startTime}`} size="sm" variant="secondary" onClick={() => run({ action: 'slot', date: s.date, startTime: s.startTime }, 'Scheduled')}>
                    {DateTime.fromISO(s.date).toFormat('ccc d')} · {s.startTime}–{s.endTime}
                  </Button>
                ))}
              </div>
            </div>
          )}
          <form className="panel flex flex-wrap items-end gap-2 p-3" onSubmit={(e) => { e.preventDefault(); if (postponeDate) void run({ action: 'postpone', date: postponeDate }, 'Postponed'); }}>
            <Field label="Postpone to" className="flex-1"><input type="date" value={postponeDate} onChange={(e) => setPostponeDate(e.target.value)} required /></Field>
            <Button type="submit" variant="secondary" disabled={!postponeDate}><CalendarClock aria-hidden className="size-4" />Postpone</Button>
          </form>
          <button type="button" className="flex w-full items-center gap-3 rounded-xl p-3 text-left text-sm hover:bg-danger-soft" onClick={() => run({ action: 'drop' }, 'Task dropped')}>
            <Trash2 aria-hidden className="size-5 text-danger" /><span><span className="block font-semibold text-ink">Drop it</span><span className="text-xs text-ink-muted">Not every task needs doing. This deletes it.</span></span>
          </button>
        </div>
      )}
    </Modal>
  );
}

