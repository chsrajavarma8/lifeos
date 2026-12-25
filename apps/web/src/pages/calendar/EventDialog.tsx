import { useState, type FormEvent } from 'react';
import { DateTime } from 'luxon';
import { Trash2 } from 'lucide-react';
import { buildRRule, parseRecurrence, EVENT_CATEGORIES, type Freq } from '@lifeos/shared';
import { api, formValues, useApi, useApiMutation, useSubmit } from '../../lib/queries';
import { CATEGORY_STYLE } from '../../lib/calendarStyle';
import { WEEKDAYS } from '../../lib/constants';
import { Button, CheckboxGroup, ErrorState, Field, FormFooter, Loading, Modal, Toggle, useToast, Select } from '../../components/ui';

interface RawEvent {
  id: string; title: string; description: string | null; location: string | null; category: string; allDay: boolean;
  startAt: string; endAt: string; startDate: string | null; endDate: string | null; recurrence: string[]; isBusy: boolean; timeZone: string | null; source: string;
}

/** Create or edit a local calendar event, including simple repeats. */
export function EventDialog({ eventId, defaultDate, defaultTime, tz, onClose }: { eventId: string | null; defaultDate: string; defaultTime?: string; tz: string; onClose: () => void }) {
  const raw = useApi<RawEvent>(eventId ? `/api/calendar/raw/${eventId}` : null);
  if (eventId && raw.isLoading) return <Modal open onClose={onClose} title="Event"><Loading /></Modal>;
  if (eventId && !raw.data) return <Modal open onClose={onClose} title="Event"><ErrorState onRetry={() => void raw.refetch()} /></Modal>;
  return <EventForm ev={raw.data ?? null} defaultDate={defaultDate} defaultTime={defaultTime} tz={tz} onClose={onClose} />;
}

function EventForm({ ev, defaultDate, defaultTime, tz, onClose }: { ev: RawEvent | null; defaultDate: string; defaultTime?: string; tz: string; onClose: () => void }) {
  const t0 = defaultTime ?? '10:00';
  const t1 = `${String(Math.min(23, Number(t0.slice(0, 2)) + 1)).padStart(2, '0')}:${t0.slice(3)}`;
  const toast = useToast();
  const zone = ev?.timeZone ?? tz;
  const [allDay, setAllDay] = useState(ev?.allDay ?? false);
  const rec = parseRecurrence(ev?.recurrence ?? []).rule;
  const [freq, setFreq] = useState<Freq | ''>(rec?.freq ?? '');
  const save = useSubmit((body: unknown) => (ev ? api.patch(`/api/calendar/events/${ev.id}`, body) : api.post('/api/calendar/events', body)));
  const del = useApiMutation(() => api.del(`/api/calendar/events/${ev!.id}`));
  const start = ev ? DateTime.fromISO(ev.startAt).setZone(zone) : null;
  const end = ev ? DateTime.fromISO(ev.endAt).setZone(zone) : null;
  const startDate = ev?.allDay && ev.startDate ? ev.startDate : start?.toISODate() ?? defaultDate;
  const lastDate = ev?.allDay && ev.endDate ? DateTime.fromISO(ev.endDate).minus({ days: 1 }).toISODate()! : startDate;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const recurrence = freq
      ? [buildRRule({ freq, interval: Math.max(1, Number(v.interval ?? 1)), byDay: freq === 'WEEKLY' ? ((v.byDay as number[]) ?? []) : [], until: (v.until as string) || undefined })]
      : [];
    const body = {
      title: v.title, description: v.description, location: v.location, category: v.category, allDay, isBusy: v.isBusy,
      date: v.date, ...(allDay ? { endDate: v.endDate ?? v.date } : { startTime: v.startTime, endTime: v.endTime }), recurrence,
    };
    if (await save.submit(body)) { toast(ev ? 'Event updated' : 'Event added'); onClose(); }
  }

  return (
    <Modal open onClose={onClose} title={ev ? 'Edit event' : 'Add event'} description="Saved in LIFEOS only. Nothing is sent to Google.">
      <form noValidate onSubmit={onSubmit} className="space-y-4">
        <Field label="Title" error={save.fields.title}><input name="title" defaultValue={ev?.title ?? ''} required maxLength={200} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category"><Select name="category" defaultValue={ev?.category ?? 'PERSONAL'}>{EVENT_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_STYLE[c]!.label}</option>)}</Select></Field>
          <div className="flex items-end pb-2"><Toggle label="All day" checked={allDay} onChange={setAllDay} /></div>
          <Field label={allDay ? 'First day' : 'Date'} error={save.fields.date}><input name="date" type="date" defaultValue={startDate} required /></Field>
          {allDay ? (
            <Field label="Last day"><input name="endDate" type="date" defaultValue={lastDate} /></Field>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Starts" error={save.fields.startTime}><input name="startTime" type="time" defaultValue={start?.toFormat('HH:mm') ?? t0} /></Field>
              <Field label="Ends" hint="Earlier than start = next day."><input name="endTime" type="time" defaultValue={end?.toFormat('HH:mm') ?? t1} /></Field>
            </div>
          )}
          <Field label="Repeats"><Select value={freq} onChange={(e) => setFreq(e.target.value as Freq | '')}>
            <option value="">Does not repeat</option><option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option><option value="YEARLY">Yearly</option></Select></Field>
          {freq && <Field label="Repeat until" optional><input name="until" type="date" defaultValue={rec?.until ?? ''} /></Field>}
          {freq && <Field label="Every" hint="1 = every time, 2 = every other"><input name="interval" type="number" min={1} max={30} defaultValue={rec?.interval ?? 1} /></Field>}
        </div>
        {freq === 'WEEKLY' && <CheckboxGroup name="byDay" numeric legend="On these days" options={WEEKDAYS.map((d, i) => ({ value: i + 1, label: d }))} defaultValue={rec?.byDay.length ? rec.byDay : [DateTime.fromISO(startDate).weekday]} />}
        <Field label="Location" optional><input name="location" defaultValue={ev?.location ?? ''} maxLength={300} /></Field>
        <Field label="Notes" optional><textarea name="description" rows={2} defaultValue={ev?.description ?? ''} /></Field>
        <Toggle name="isBusy" label="Busy time" hint="Busy events are avoided by the planner." defaultChecked={ev?.isBusy ?? true} />
        <div className="flex items-center justify-between gap-2">
          {ev ? <Button variant="ghost" onClick={async () => { await del.mutateAsync(undefined); toast('Event deleted'); onClose(); }}><Trash2 aria-hidden className="size-4" />Delete{ev.recurrence.length ? ' all repeats' : ''}</Button> : <span />}
        </div>
        <FormFooter error={save.error} pending={save.pending} onCancel={onClose} />
      </form>
    </Modal>
  );
}
