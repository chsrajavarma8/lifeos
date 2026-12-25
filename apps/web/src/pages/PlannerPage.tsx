import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { DateTime } from 'luxon';
import {
  DndContext, KeyboardSensor, PointerSensor, useDraggable, useSensor, useSensors, type DragEndEvent, type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import { CalendarDays, ChevronLeft, ChevronRight, Clock, Edit3, GripVertical, ListTodo, Plus, Sparkles, Star, Trash2, AlertCircle } from 'lucide-react';
import { PRODUCTIVITY_FORMULA, productivityScore, addDays, todayLocal } from '@lifeos/shared';
import { api, formValues, useApi, useApiMutation, useSubmit } from '../lib/queries';
import { useMe } from '../lib/auth';
import type { Occurrence, PlanBlock, Proposal, Task, TaskStatus } from '../lib/types';
import { BLOCK_LABEL, BLOCK_STYLE, CATEGORY_STYLE } from '../lib/calendarStyle';
import { minutes as fmtMin } from '../lib/format';
import { Badge, Button, Card, Empty, ErrorState, Field, FormFooter, Loading, Modal, PageHeader, Ring, SourceBadge, useToast, Select } from '../components/ui';
import { cx } from '../components/ui/cx';
import { MissedTaskDialog, ProposalDialog, TaskDialog } from '../components/planner/PlannerDialogs';

const PX = 1.1; // pixels per minute on the timeline
const STEP = 15; // minutes per drag/keyboard step

const STATUS_LABEL: Record<TaskStatus, string> = { NOT_STARTED: 'Not started', IN_PROGRESS: 'In progress', COMPLETED: 'Completed', POSTPONED: 'Postponed' };

function minutesOfDay(iso: string, date: string, tz: string) {
  return Math.round(DateTime.fromISO(iso).setZone(tz).diff(DateTime.fromISO(date, { zone: tz }).startOf('day'), 'minutes').minutes);
}
const hhmm = (m: number) => `${String(Math.floor((((m % 1440) + 1440) % 1440) / 60)).padStart(2, '0')}:${String(((m % 60) + 60) % 60).padStart(2, '0')}`;

/** Arrow keys move a picked-up block by 15 minutes. */
const keyboardCoordinates: KeyboardCoordinateGetter = (event, { currentCoordinates }) => {
  const d = STEP * PX;
  if (event.code === 'ArrowDown') return { ...currentCoordinates, y: currentCoordinates.y + d };
  if (event.code === 'ArrowUp') return { ...currentCoordinates, y: currentCoordinates.y - d };
  return undefined;
};

function DraggableBlock({ block, top, height, onEdit }: { block: PlanBlock & { startMin: number; endMin: number }; top: number; height: number; onEdit: () => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: block.id });
  const dy = transform ? Math.round(transform.y / PX / STEP) * STEP : 0;
  const done = block.task?.status === 'COMPLETED';
  return (
    <div
      ref={setNodeRef}
      style={{ top, height: Math.max(height, 26), transform: `translateY(${dy * PX}px)` }}
      className={cx('absolute left-12 right-1 flex overflow-hidden rounded-lg border-l-4 text-ink shadow-sm sm:left-16', BLOCK_STYLE[block.kind] ?? 'bg-white', isDragging && 'z-20 ring-2 ring-productivity-strong', done && 'opacity-60')}
    >
      <button
        type="button"
        {...listeners}
        {...attributes}
        aria-label={`Move ${block.title}, ${hhmm(block.startMin)} to ${hhmm(block.endMin)}. Press space, then up or down arrows to move by 15 minutes.`}
        className="flex w-6 shrink-0 cursor-grab touch-none items-start justify-center pt-1 text-ink-muted active:cursor-grabbing"
      >
        <GripVertical aria-hidden className="size-4" />
      </button>
      <div className="min-w-0 flex-1 py-0.5 pr-1">
        <p className={cx('truncate text-xs font-semibold', done && 'line-through')}>{block.title}</p>
        {height >= 36 && <p className="text-[11px] text-ink-muted tabular-nums">{hhmm(block.startMin + dy)}–{hhmm(block.endMin + dy)} · {BLOCK_LABEL[block.kind]}</p>}
      </div>
      <button type="button" onClick={onEdit} aria-label={`Edit time of ${block.title}`} className="px-1.5 text-ink-muted hover:text-ink">
        <Edit3 aria-hidden className="size-3.5" />
      </button>
    </div>
  );
}

function BlockDialog({ block, date, onClose }: { block: (PlanBlock & { startMin: number; endMin: number }) | null; date: string; onClose: () => void }) {
  const toast = useToast();
  const save = useSubmit((body: unknown) => (block ? api.patch(`/api/plans/blocks/${block.id}`, body) : api.post('/api/plans/blocks', body)));
  const del = useApiMutation(() => api.del(`/api/plans/blocks/${block!.id}`));
  return (
    <Modal open onClose={onClose} title={block ? 'Edit block' : 'Add a block'} description="Blocks can't overlap; you'll be told if the time is taken.">
      <form noValidate className="space-y-4" onSubmit={async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const v = formValues(e.currentTarget);
        if (await save.submit(block ? { startTime: v.startTime, durationMin: v.durationMin, title: v.title } : { ...v, date })) { toast('Saved'); onClose(); }
      }}>
        <Field label="Title" error={save.fields.title}><input name="title" defaultValue={block?.title ?? ''} required /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Start" error={save.fields.startTime}><input name="startTime" type="time" step={300} defaultValue={block ? hhmm(block.startMin) : '18:00'} required /></Field>
          <Field label="Length (minutes)" error={save.fields.durationMin}><input name="durationMin" type="number" min={5} step={5} defaultValue={block ? block.endMin - block.startMin : 30} required /></Field>
        </div>
        {!block && (
          <Field label="Type"><Select name="kind" defaultValue="STUDY">{['STUDY', 'WORK', 'FITNESS', 'MEAL', 'BREAK', 'PERSONAL', 'TASK'].map((k) => <option key={k} value={k}>{BLOCK_LABEL[k]}</option>)}</Select></Field>
        )}
        <div className="flex items-center justify-between">
          {block ? <Button variant="ghost" onClick={async () => { await del.mutateAsync(undefined); toast('Block removed'); onClose(); }}><Trash2 aria-hidden className="size-4" />Remove</Button> : <span />}
        </div>
        <FormFooter error={save.error} pending={save.pending} onCancel={onClose} />
      </form>
    </Modal>
  );
}

function Timeline({ date, tz }: { date: string; tz: string }) {
  const blocks = useApi<PlanBlock[]>(`/api/plans/blocks?from=${date}&to=${date}`);
  const events = useApi<Occurrence[]>(`/api/calendar/events?from=${date}&to=${date}`);
  const toast = useToast();
  const [editing, setEditing] = useState<(PlanBlock & { startMin: number; endMin: number }) | 'new' | null>(null);
  const move = useApiMutation(({ id, startTime }: { id: string; startTime: string }) => api.patch(`/api/plans/blocks/${id}`, { startTime }));
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: keyboardCoordinates }));
  const scrollRef = useRef<HTMLDivElement>(null);

  const items = useMemo(() => (blocks.data ?? []).map((b) => ({ ...b, startMin: minutesOfDay(b.startAt, date, tz), endMin: minutesOfDay(b.endAt, date, tz) })), [blocks.data, date, tz]);
  const timed = (events.data ?? []).filter((e) => !e.allDay).map((e) => ({ ...e, startMin: Math.max(0, minutesOfDay(e.start, date, tz)), endMin: Math.min(1440, minutesOfDay(e.end, date, tz)) }));
  const allDay = (events.data ?? []).filter((e) => e.allDay);
  const first = Math.min(6 * 60, ...items.map((i) => i.startMin), ...timed.map((e) => e.startMin));
  const startHour = Math.max(0, Math.floor(first / 60));
  const top = (m: number) => (m - startHour * 60) * PX;

  useEffect(() => { scrollRef.current?.scrollTo({ top: Math.max(0, top(8 * 60)) }); }, [date]); // eslint-disable-line react-hooks/exhaustive-deps

  async function onDragEnd(e: DragEndEvent) {
    const b = items.find((x) => x.id === e.active.id);
    const dy = Math.round(e.delta.y / PX / STEP) * STEP;
    if (!b || dy === 0) return;
    try {
      await move.mutateAsync({ id: b.id, startTime: hhmm(b.startMin + dy) });
      toast(`Moved to ${hhmm(b.startMin + dy)}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not move that block');
    }
  }

  return (
    <Card title="Timeline" icon={<Clock className="size-5" />} accent="productivity" action={<Button size="sm" variant="secondary" onClick={() => setEditing('new')}><Plus aria-hidden className="size-4" />Block</Button>}>
      {allDay.length > 0 && (
        <ul className="mb-3 flex flex-wrap gap-2">{allDay.map((e) => <li key={e.key}><Badge tone="highlight">{e.title}</Badge></li>)}</ul>
      )}
      {blocks.isLoading || events.isLoading ? <Loading /> : blocks.isError ? <ErrorState onRetry={() => void blocks.refetch()} /> : (
        <>
          {items.length === 0 && timed.length === 0 && (
            <Empty className="mb-3" title="Nothing planned yet" body="Use “Plan my day” to get a proposed schedule you can review, or add a block yourself." />
          )}
          <div ref={scrollRef} className="max-h-[70vh] overflow-y-auto rounded-xl border border-line bg-white/60">
            <DndContext sensors={sensors} onDragEnd={onDragEnd} accessibility={{ screenReaderInstructions: { draggable: 'To move a block, press space to pick it up, use the up and down arrow keys to move it by 15 minutes, then press space to drop it, or escape to cancel.' } }}>
              <div className="relative" style={{ height: (24 - startHour) * 60 * PX }}>
                {Array.from({ length: 24 - startHour }, (_, i) => (
                  <div key={i} className="absolute inset-x-0 border-t border-line/70" style={{ top: i * 60 * PX }}>
                    <span className="absolute left-1 top-0.5 text-[11px] tabular-nums text-ink-muted">{String(startHour + i).padStart(2, '0')}:00</span>
                  </div>
                ))}
                {timed.map((e) => (
                  <div key={e.key} className={cx('absolute left-12 right-1 rounded-lg border-l-4 px-2 py-0.5 text-ink opacity-90 sm:left-16', CATEGORY_STYLE[e.category]?.cls ?? 'bg-slate-100')}
                    style={{ top: top(e.startMin), height: Math.max((e.endMin - e.startMin) * PX, 22), backgroundImage: 'repeating-linear-gradient(135deg, transparent 0 8px, rgb(255 255 255 / .45) 8px 12px)' }}>
                    <p className="truncate text-xs font-semibold">{e.title}</p>
                    <p className="text-[11px] text-ink-muted">{hhmm(e.startMin)}–{hhmm(e.endMin)} · {e.kind === 'class' ? 'Class' : 'Calendar'}</p>
                  </div>
                ))}
                {items.map((b) => <DraggableBlock key={b.id} block={b} top={top(b.startMin)} height={(b.endMin - b.startMin) * PX} onEdit={() => setEditing(b)} />)}
              </div>
            </DndContext>
          </div>
          <p className="mt-2 text-xs text-ink-muted">Drag a block by its handle, or focus the handle and use Space + arrow keys. Striped items come from your calendar and can't be moved here.</p>
        </>
      )}
      {editing && <BlockDialog block={editing === 'new' ? null : editing} date={date} onClose={() => setEditing(null)} />}
    </Card>
  );
}

function TaskRow({ t, onEdit }: { t: Task; onEdit: () => void }) {
  const toast = useToast();
  const update = useApiMutation((body: object) => api.patch(`/api/tasks/${t.id}`, body));
  const del = useApiMutation(() => api.del(`/api/tasks/${t.id}`));
  // Optimistic: the checkbox flips at once; it rolls back if saving fails.
  // Tied to the status it was set against, so it stops applying once the server's status changes.
  const [optimistic, setOptimistic] = useState<{ value: boolean; base: TaskStatus } | null>(null);
  const done = optimistic && optimistic.base === t.status ? optimistic.value : t.status === 'COMPLETED';
  return (
    <li className="flex items-center gap-3 py-2">
      <input type="checkbox" checked={done} aria-label={`Mark “${t.title}” ${done ? 'not done' : 'done'}`} className="size-5 shrink-0 accent-[#6d28d9]"
        onChange={(e) => {
          const next = e.target.checked;
          setOptimistic({ value: next, base: t.status });
          update.mutate({ status: next ? 'COMPLETED' : 'NOT_STARTED' }, { onError: (err) => { setOptimistic(null); toast(err.message); } });
        }} />
      <div className="min-w-0 flex-1">
        <p className={cx('truncate text-sm font-medium text-ink', done && 'text-ink-muted line-through')}>
          {t.topRank && <span className="mr-1 font-bold text-productivity-strong">#{t.topRank}</span>}{t.title}
        </p>
        <p className="text-xs text-ink-muted">
          {t.estimateMin ? `${fmtMin(t.estimateMin)} · ` : ''}{['', 'High', 'Medium', 'Low'][t.priority]} priority
          {t.postponedFrom && ` · moved from ${DateTime.fromISO(t.postponedFrom).toFormat('d LLL')}`}
        </p>
      </div>
      <SourceBadge source={t.source} />
      <label className="sr-only" htmlFor={`st-${t.id}`}>Status of {t.title}</label>
      <span className="hidden sm:inline-flex">
        <Select id={`st-${t.id}`} value={t.status} onChange={(e) => update.mutate({ status: e.target.value })} className="h-8 rounded-lg border border-line bg-white px-2 text-xs font-medium text-ink">
          {Object.entries(STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
      </span>
      <button type="button" onClick={onEdit} aria-label={`Edit ${t.title}`} className="rounded-lg p-1.5 text-ink-muted hover:bg-white hover:text-ink"><Edit3 aria-hidden className="size-4" /></button>
      <button type="button" aria-label={`Delete ${t.title}`} className="rounded-lg p-1.5 text-ink-muted hover:bg-danger-soft hover:text-danger"
        onClick={async () => { await del.mutateAsync(undefined); toast('Task deleted'); }}>
        <Trash2 aria-hidden className="size-4" />
      </button>
    </li>
  );
}

export function PlannerPage() {
  const me = useMe();
  const tz = me.data?.profile.timeZone ?? 'Asia/Kolkata';
  const today = todayLocal(tz);
  const [params, setParams] = useSearchParams();
  const date = params.get('date') ?? today;
  const setDate = (d: string) => setParams((p) => { p.set('date', d); p.delete('propose'); return p; });
  const tasks = useApi<Task[]>(`/api/tasks?from=${date}&to=${date}`);
  const undated = useApi<Task[]>('/api/tasks?undated=true');
  const missed = useApi<Task[]>('/api/tasks/missed');
  const pending = useApi<Proposal[]>('/api/plans/proposals?status=PENDING');
  const [taskDialog, setTaskDialog] = useState<Task | 'new' | null>(null);
  const [missedTask, setMissedTask] = useState<Task | null>(null);
  const [proposalId, setProposalId] = useState<string | null>(null);
  const propose = useSubmit(async (body: { kind: 'DAY' | 'WEEK'; date: string }) => {
    const p = await api.post<Proposal>('/api/plans/propose', body);
    setProposalId(p.id);
  });
  const quickAdd = useSubmit((body: unknown) => api.post('/api/tasks', body));
  const autoProposed = useRef(false);

  // Coming from onboarding: propose the week straight away.
  useEffect(() => {
    if (params.get('propose') === 'week' && !autoProposed.current) {
      autoProposed.current = true;
      void propose.submit({ kind: 'WEEK', date: today });
    }
  }, [params, today]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = tasks.data ?? [];
  const top = list.filter((t) => t.topRank).sort((a, b) => a.topRank! - b.topRank!);
  const score = productivityScore(list);
  const pendingHere = (pending.data ?? []).filter((p) => p.rangeStart <= date && p.rangeEnd >= date);
  const dt = DateTime.fromISO(date);

  return (
    <div>
      <PageHeader
        title="Daily Planner"
        description="Your priorities, to-dos and a timeline for the day. Generated plans are proposals until you approve them."
        actions={<>
          <Button variant="secondary" loading={propose.pending} onClick={() => void propose.submit({ kind: 'DAY', date })} disabled={date < today}><Sparkles aria-hidden className="size-4" />Plan my day</Button>
          <Button variant="secondary" loading={propose.pending} onClick={() => void propose.submit({ kind: 'WEEK', date: date < today ? today : date })}><CalendarDays aria-hidden className="size-4" />Plan my week</Button>
          <Button onClick={() => setTaskDialog('new')}><Plus aria-hidden className="size-4" />Add task</Button>
        </>}
      />
      <nav aria-label="Choose day" className="mb-6 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}><ChevronLeft aria-hidden className="size-4" /></Button>
        <label className="sr-only" htmlFor="planner-date">Date</label>
        <input id="planner-date" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="h-9 rounded-xl border border-line bg-white px-3 text-sm" />
        <Button size="sm" variant="secondary" aria-label="Next day" onClick={() => setDate(addDays(date, 1))}><ChevronRight aria-hidden className="size-4" /></Button>
        {date !== today && <Button size="sm" variant="ghost" onClick={() => setDate(today)}>Today</Button>}
        <p className="ml-1 text-sm font-semibold text-ink">{dt.toFormat('cccc d LLLL')}{date === today && ' · Today'}</p>
      </nav>

      {propose.error && <div className="mb-4"><ErrorState message={propose.error} /></div>}
      {pendingHere.map((p) => (
        <div key={p.id} className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-productivity/50 bg-productivity-soft px-4 py-3 text-sm text-ink">
          <Sparkles aria-hidden className="size-4" /><span className="flex-1">A proposed plan (“{p.title}”) is waiting for your review.</span>
          <Button size="sm" onClick={() => setProposalId(p.id)}>Review</Button>
        </div>
      ))}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="space-y-6">
          <Card title="Top three priorities" icon={<Star className="size-5" />} accent="highlight">
            {top.length === 0 ? <Empty title="No priorities picked" body="Mark up to three tasks as top priorities for this day." /> : (
              <ol className="space-y-2">{top.map((t) => (
                <li key={t.id} className="panel flex items-center gap-3 px-3 py-2">
                  <span className="flex size-7 items-center justify-center rounded-full bg-highlight text-sm font-bold text-ink">{t.topRank}</span>
                  <span className={cx('flex-1 text-sm font-medium', t.status === 'COMPLETED' && 'line-through text-ink-muted')}>{t.title}</span>
                  <Badge>{STATUS_LABEL[t.status]}</Badge>
                </li>
              ))}</ol>
            )}
          </Card>

          <Card title="To-do" icon={<ListTodo className="size-5" />} accent="productivity" info={PRODUCTIVITY_FORMULA}
            action={score !== null ? <Ring value={score} label="Productivity" size={44} thickness={6} className="[&_[data-caption]]:hidden" /> : undefined}>
            <form className="mb-3 flex gap-2" onSubmit={async (e) => {
              e.preventDefault();
              const f = e.currentTarget;
              const title = String(new FormData(f).get('title') ?? '').trim();
              if (title && (await quickAdd.submit({ title, date }))) f.reset();
            }}>
              <label htmlFor="quick-task" className="sr-only">New task for this day</label>
              <input id="quick-task" name="title" placeholder="Add a task for this day…" maxLength={200} className="h-10 flex-1 rounded-xl border border-line bg-white px-3 text-sm" />
              <Button type="submit" size="sm" className="h-10" loading={quickAdd.pending}>Add</Button>
            </form>
            {quickAdd.error && <ErrorState message={quickAdd.error} />}
            {tasks.isLoading ? <Loading /> : tasks.isError ? <ErrorState onRetry={() => void tasks.refetch()} /> : list.length === 0 ? (
              <Empty title="No tasks for this day" body="Add one above. Tasks without a day stay in your undated list." />
            ) : <ul className="divide-y divide-line">{list.map((t) => <TaskRow key={t.id} t={t} onEdit={() => setTaskDialog(t)} />)}</ul>}
            {(undated.data?.length ?? 0) > 0 && (
              <details className="mt-4">
                <summary className="cursor-pointer text-sm font-semibold text-ink">Undated tasks ({undated.data!.length})</summary>
                <ul className="mt-2 divide-y divide-line">{undated.data!.map((t) => <TaskRow key={t.id} t={t} onEdit={() => setTaskDialog(t)} />)}</ul>
              </details>
            )}
          </Card>

          {(missed.data?.length ?? 0) > 0 && (
            <Card title="Didn't happen yet" icon={<AlertCircle className="size-5" />}>
              <p className="mb-3 text-sm text-ink-muted">These slipped past their day. Nothing has been moved; choose what suits you.</p>
              <ul className="space-y-2">{missed.data!.map((t) => (
                <li key={t.id} className="panel flex items-center gap-3 px-3 py-2">
                  <span className="flex-1 text-sm"><span className="font-medium text-ink">{t.title}</span><span className="block text-xs text-ink-muted">Planned for {DateTime.fromISO(t.date!).toFormat('ccc d LLL')}</span></span>
                  <Button size="sm" variant="secondary" onClick={() => setMissedTask(t)}>Choose next step</Button>
                </li>
              ))}</ul>
            </Card>
          )}
        </div>
        <Timeline date={date} tz={tz} />
      </div>

      {taskDialog && <TaskDialog open onClose={() => setTaskDialog(null)} task={taskDialog === 'new' ? null : taskDialog} defaultDate={date} />}
      <MissedTaskDialog task={missedTask} onClose={() => setMissedTask(null)} />
      <ProposalDialog proposalId={proposalId} onClose={() => setProposalId(null)} />
    </div>
  );
}
