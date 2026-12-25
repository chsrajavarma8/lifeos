import { useMemo, useState } from 'react';
import { DateTime } from 'luxon';
import { ChevronLeft, ChevronRight, MapPin, Plus, Repeat } from 'lucide-react';
import { addDays, dateRange, startOfWeek, weekdayOrder, type LocalDate, type WeekStart } from '@lifeos/shared';
import { useApi } from '../../lib/queries';
import type { Occurrence, Preferences, Source } from '../../lib/types';
import { CATEGORY_STYLE } from '../../lib/calendarStyle';
import { Badge, Button, Empty, ErrorState, Loading, Modal, SourceBadge } from '../../components/ui';
import { cx } from '../../components/ui/cx';
import { EventDialog } from './EventDialog';

const ISO_SHORT = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const ISO_LONG = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const styleOf = (o: Occurrence) => CATEGORY_STYLE[o.category] ?? CATEGORY_STYLE.PERSONAL!;
const timeLabel = (o: Occurrence, tz: string) =>
  o.allDay ? 'All day' : `${DateTime.fromISO(o.start).setZone(tz).toFormat('HH:mm')}–${DateTime.fromISO(o.end).setZone(tz).toFormat('HH:mm')}`;

/** Compact chip inside a month cell (tablet and up). */
function Chip({ o, tz }: { o: Occurrence; tz: string }) {
  const s = styleOf(o);
  return (
    <span className={cx('flex w-full items-center gap-1 truncate rounded-md px-1.5 py-0.5 text-left text-[11px] leading-4 text-ink', o.allDay && cx(s.cls, 'border-l-[3px]'))}>
      {!o.allDay && <span aria-hidden className={cx('size-1.5 shrink-0 rounded-full', s.dot)} />}
      {!o.allDay && <span className="shrink-0 tabular-nums text-ink-muted">{DateTime.fromISO(o.start).setZone(tz).toFormat('HH:mm')}</span>}
      <span className="truncate font-medium">{o.title}</span>
    </span>
  );
}

export function CalendarViews({ tz, today }: { tz: string; today: LocalDate }) {
  const prefs = useApi<Preferences>('/api/settings/preferences');
  const ws: WeekStart = prefs.data?.weekStart === 1 ? 1 : 7;
  const [month, setMonth] = useState<LocalDate>(today.slice(0, 7) + '-01');
  const [selected, setSelected] = useState<LocalDate>(today);
  const [dialog, setDialog] = useState<{ id: string | null; date: LocalDate } | null>(null);
  const [detail, setDetail] = useState<Occurrence | null>(null);

  const from = startOfWeek(month, ws);
  const to = addDays(from, 41); // always 6 rows
  const events = useApi<Occurrence[]>(`/api/calendar/events?from=${from}&to=${to}`);
  const byDate = useMemo(() => {
    const m = new Map<string, Occurrence[]>();
    for (const o of events.data ?? []) {
      const last = o.allDay && o.endDate ? o.endDate : o.date;
      for (const d of dateRange(o.date < from ? from : o.date, last > to ? to : last)) m.set(d, [...(m.get(d) ?? []), o]);
    }
    for (const list of m.values()) list.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));
    return m;
  }, [events.data, from, to]);

  const go = (months: number) => setMonth(DateTime.fromISO(month).plus({ months }).toISODate()!);
  const goToday = () => { setMonth(today.slice(0, 7) + '-01'); setSelected(today); };
  const open = (o: Occurrence) => (o.kind === 'event' && o.editable ? setDialog({ id: o.id, date: o.date }) : setDetail(o));
  const pick = (d: LocalDate) => { setSelected(d); if (d.slice(0, 7) !== month.slice(0, 7)) setMonth(d.slice(0, 7) + '-01'); };
  const dayItems = byDate.get(selected) ?? [];
  const sel = DateTime.fromISO(selected);

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <section aria-label="Month calendar" className="glass min-w-0 overflow-hidden !rounded-3xl">
        <header className="flex flex-wrap items-center gap-2 border-b border-white/70 p-3 sm:p-4">
          <h2 className="text-xl font-extrabold text-ink sm:text-2xl" aria-live="polite">{DateTime.fromISO(month).toFormat('LLLL yyyy')}</h2>
          <div className="ml-auto flex items-center gap-1">
            <Button size="sm" variant="ghost" aria-label="Previous month" onClick={() => go(-1)}><ChevronLeft aria-hidden className="size-4" /></Button>
            <Button size="sm" variant="secondary" onClick={goToday}>Today</Button>
            <Button size="sm" variant="ghost" aria-label="Next month" onClick={() => go(1)}><ChevronRight aria-hidden className="size-4" /></Button>
          </div>
        </header>

        <div className="grid grid-cols-7 bg-white/35">
          {weekdayOrder(ws).map((wd) => (
            <div key={wd} className={cx('py-2 text-center text-xs font-semibold', wd >= 6 ? 'text-productivity-strong' : 'text-ink-muted')}>
              <abbr title={ISO_LONG[wd]} className="no-underline">{ISO_SHORT[wd]}</abbr>
            </div>
          ))}
        </div>

        {events.isLoading ? <div className="p-6"><Loading /></div> : events.isError ? <div className="p-6"><ErrorState message={events.error.message} onRetry={() => void events.refetch()} /></div> : (
          <div className="grid grid-cols-7">
            {dateRange(from, to).map((d, i) => {
              const inMonth = d.slice(0, 7) === month.slice(0, 7);
              const items = byDate.get(d) ?? [];
              const dt = DateTime.fromISO(d);
              const isToday = d === today;
              const isSel = d === selected;
              return (
                <button key={d} type="button" onClick={() => pick(d)} aria-pressed={isSel}
                  className={cx('flex min-h-14 flex-col items-center gap-1 border-white/60 p-1 text-left transition-colors hover:bg-white/50 sm:min-h-[6.5rem] sm:items-stretch sm:p-1.5',
                    i % 7 !== 0 && 'border-l', i >= 7 && 'border-t', !inMonth && 'bg-white/10', isSel && '!bg-white/75 ring-2 ring-inset ring-productivity-strong/50')}>
                  <span className={cx('grid size-7 place-items-center rounded-full text-sm font-semibold tabular-nums',
                    isToday ? 'bg-productivity-strong text-white' : inMonth ? 'text-ink' : 'text-ink-faint')}>
                    {/* The visible day number is part of the spoken name (voice control can say "click 29"). */}
                    <span className="sr-only">{dt.toFormat('cccc')} </span>{dt.day}
                    <span className="sr-only"> {dt.toFormat('LLLL')}{isToday ? ', today' : ''}, {items.length ? `${items.length} ${items.length === 1 ? 'event' : 'events'}` : 'no events'}</span>
                  </span>
                  {/* Phones: dots. Larger screens: chips. */}
                  <span aria-hidden className="flex gap-0.5 sm:hidden">{items.slice(0, 3).map((o) => <span key={o.key} className={cx('size-1.5 rounded-full', styleOf(o).dot)} />)}</span>
                  <span aria-hidden className="hidden space-y-0.5 sm:block">
                    {items.slice(0, 3).map((o) => <Chip key={o.key} o={o} tz={tz} />)}
                    {items.length > 3 && <span className="block px-1.5 text-[11px] font-semibold text-productivity-strong">+{items.length - 3} more</span>}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* The selected day */}
      <aside aria-label={`Events on ${sel.toFormat('cccc d LLLL')}`} className="glass self-start !rounded-3xl p-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-white text-center leading-none shadow-sm">
            <span><span className="block text-[11px] font-bold text-danger">{sel.toFormat('ccc')}</span><span className="block text-2xl font-extrabold text-ink">{sel.day}</span></span>
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-bold text-ink">{selected === today ? 'Today' : sel.toFormat('cccc')}</p>
            <p className="whitespace-nowrap text-sm text-ink-muted">{sel.toFormat('d LLL yyyy')}</p>
          </div>
          <Button size="sm" className="ml-auto" onClick={() => setDialog({ id: null, date: selected })}><Plus aria-hidden className="size-4" />Add event</Button>
        </div>
        <div className="mt-4">
          {dayItems.length === 0 ? <Empty title="Nothing on this day" body="Add an event, or pick another day." /> : (
            <ul className="space-y-2">{dayItems.map((o) => (
              <li key={o.key}>
                <button type="button" onClick={() => open(o)} className={cx('w-full rounded-xl border-l-[3px] px-3 py-2 text-left text-sm', styleOf(o).cls)}>
                  <span className="flex items-center gap-2">
                    <span className="flex-1 font-semibold">{o.title}</span>
                    {o.recurring && <Repeat aria-label="Repeats" className="size-3.5 opacity-60" />}
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                    <span className="tabular-nums">{timeLabel(o, tz)}</span>
                    {o.location && <span className="flex items-center gap-1"><MapPin aria-hidden className="size-3" />{o.location}</span>}
                    {o.source !== 'manual' && <SourceBadge source={o.source as Source} />}
                  </span>
                </button>
              </li>
            ))}</ul>
          )}
        </div>
        <ul className="mt-4 flex flex-wrap gap-x-3 gap-y-1.5 border-t border-white/70 pt-3 text-xs text-ink-muted" aria-label="Categories">
          {Object.entries(CATEGORY_STYLE).map(([k, s]) => <li key={k} className="flex items-center gap-1.5"><span aria-hidden className={cx('size-2 rounded-full', s.dot)} />{s.label}</li>)}
        </ul>
      </aside>

      <Modal open={detail !== null} onClose={() => setDetail(null)} title={detail?.title ?? ''}
        description={detail ? `${DateTime.fromISO(detail.date).toFormat('cccc d LLLL yyyy')} · ${timeLabel(detail, tz)}` : undefined}>
        {detail && (
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-2"><SourceBadge source={detail.source as Source} />{detail.calendar && <Badge>{detail.calendar}</Badge>}<Badge>{styleOf(detail).label}</Badge></div>
            {detail.location && <p className="flex items-center gap-1.5"><MapPin aria-hidden className="size-4" />{detail.location}</p>}
            {detail.description && <p className="whitespace-pre-wrap text-ink-muted">{detail.description}</p>}
            <p className="text-xs text-ink-muted">{detail.source === 'google' ? 'This event comes from Google Calendar and is read-only here. Change it in Google Calendar; the next sync brings the change in.' : detail.source === 'device' ? 'This event comes from your iPhone Calendar and is read-only here. Change it on your iPhone; the next Shortcut run brings the change in.' : detail.kind === 'class' ? 'Classes are managed in Study.' : 'Important dates are managed in Settings.'}</p>
          </div>
        )}
      </Modal>
      {dialog && <EventDialog eventId={dialog.id} defaultDate={dialog.date} tz={tz} onClose={() => setDialog(null)} />}
    </div>
  );
}
