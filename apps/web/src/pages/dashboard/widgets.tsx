import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { DateTime } from 'luxon';
import {
  BatteryLow, BatteryMedium, BatteryFull, BookOpen, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Droplets, Flame,
  Check, Footprints, Frown, Laugh, Meh, Moon, Repeat, Route, Smile, SmilePlus, Sun, Undo2, Wind, Zap,
} from 'lucide-react';
import { addDays, dateRange, startOfWeek, type WeekStart } from '@lifeos/shared';
import { api, useApi, useApiMutation } from '../../lib/queries';
import { Button, InfoTip, cx, useToast } from '../../components/ui';
import { Reveal } from '../../components/motion/Reveal';

/** A dashboard widget: a glass tile with a small title row. */
export function Widget({ to, title, icon, tone, className, info, children, aside, delay = 0 }: {
  to?: string; title: string; icon: ReactNode; tone: string; className?: string; info?: string; children: ReactNode; aside?: ReactNode; delay?: number;
}) {
  const head = (
    <div className="mb-3 flex items-center gap-2">
      <span aria-hidden className={cx('grid size-7 place-items-center rounded-lg', tone)}>{icon}</span>
      <h2 className="text-sm font-semibold text-ink-muted">{to ? <Link to={to} className="hover:text-ink hover:underline">{title}</Link> : title}</h2>
      {info && <InfoTip text={info} />}
      {aside && <span className="ml-auto">{aside}</span>}
    </div>
  );
  return (
    <Reveal as="section" delay={delay} aria-label={title} className={cx('glass flex min-w-0 flex-col !rounded-[1.75rem] p-4 sm:p-5', className)}>
      {head}
      {children}
    </Reveal>
  );
}

export const NoData = ({ hint }: { hint: string }) => (
  <p className="text-sm text-ink-muted"><span className="block text-base font-semibold text-ink">No data yet</span>{hint}</p>
);

export function Meter({ value, color, label }: { value: number | null; color: string; label: string }) {
  if (value === null) return null;
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value)} className="h-2 overflow-hidden rounded-full bg-white/70">
      <div className={cx('bar-fill h-full rounded-full', color)} style={{ width: `${Math.min(100, value)}%` }} />
    </div>
  );
}

// ── Water: eight (or target-based) glasses that fill with an animated wave ──

function Glass({ fill, onClick, label, last }: { fill: number; onClick: () => void; label: string; last: boolean }) {
  const h = Math.round(fill * 100);
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label}
      className={cx('group relative h-16 w-11 rounded-b-2xl rounded-t-md border-2 border-white/90 bg-white/40 shadow-[inset_0_-6px_12px_-8px_rgb(37_99_235/0.35)] transition-transform hover:-translate-y-0.5 focus-visible:-translate-y-0.5 sm:h-20 sm:w-12',
        fill > 0 && 'border-[#93c5fd]')}>
      <span className="absolute inset-0 overflow-hidden rounded-b-[14px] rounded-t-[4px]">
        <span className="water-level absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#2563eb] to-[#60a5fa]" style={{ height: `${h}%` }}>
          {fill > 0 && (
            <svg aria-hidden viewBox="0 0 120 12" preserveAspectRatio="none" className="water-wave absolute -top-2 left-0 h-3 w-[200%] fill-[#60a5fa]">
              <path d="M0 6 Q 15 0 30 6 T 60 6 T 90 6 T 120 6 V12 H0Z" />
            </svg>
          )}
        </span>
      </span>
      {fill === 0 && <span aria-hidden className="absolute inset-0 grid place-items-center text-lg font-bold text-[#2563eb]/40 group-hover:text-[#2563eb]/80">+</span>}
      {last && <span aria-hidden className="absolute -right-1 -top-1 grid size-4 place-items-center rounded-full bg-white text-[#2563eb] opacity-0 shadow group-hover:opacity-100"><Undo2 className="size-3" /></span>}
    </button>
  );
}

interface WaterSummary { consumedMl: number; targetMl: number | null; glasses: number; hasData: boolean; logs: Array<{ id: string; amountMl: number }> }
export interface HabitToday { id: string; name: string; doneToday: boolean; current: number }

/** Starter checklist; only the ones you don't have yet are added. Rename or remove them on the Habits page. */
export const STARTER_HABITS = [
  { name: 'Gym', icon: '🏋️' }, { name: 'Read 10 pages', icon: '📖' }, { name: 'Practise English', icon: '🗣️' },
  { name: 'Make a reel', icon: '🎬' }, { name: 'No spend day', icon: '💰' },
];

function WaterGlasses({ today, glassMl, onChange }: { today: string; glassMl: number; onChange: () => void }) {
  const toast = useToast();
  const w = useApi<WaterSummary>(`/api/health/water/summary?date=${today}`);
  const add = useApiMutation(() => api.post('/api/health/water', { amountMl: glassMl }));
  const undo = useApiMutation((id: string) => api.del(`/api/health/water/${id}`));
  const [pouring, setPouring] = useState<{ i: number; n: number } | null>(null);
  const consumed = w.data?.consumedMl ?? 0;
  const target = w.data?.targetMl ?? null;
  const count = target ? Math.min(12, Math.max(4, Math.round(target / glassMl))) : 8;
  const fullGlasses = consumed / glassMl;
  const busy = add.isPending || undo.isPending;
  const lastLog = w.data?.logs.at(-1);
  const after = () => { void w.refetch(); onChange(); };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <span aria-hidden className="grid size-11 place-items-center rounded-2xl bg-gradient-to-br from-[#60a5fa] to-[#2563eb] text-white shadow-md"><Droplets className="size-6" /></span>
        <p>
          <span className="text-2xl font-extrabold tabular-nums text-ink">{Math.floor(fullGlasses)}<span className="text-base font-semibold text-ink-muted">/{count} glasses</span></span>
          <span className="block text-xs text-ink-muted">{(consumed / 1000).toFixed(2).replace(/\.?0+$/, '')} L{target ? ` of ${(target / 1000).toFixed(1)} L` : ''} · {glassMl} ml a glass{target && consumed >= target ? ' · target reached 🎉' : ''}</span>
        </p>
      </div>
      <div className="mt-4 flex flex-wrap gap-2.5 pt-6" role="group" aria-label="Glasses of water today">
        {Array.from({ length: count }, (_, i) => {
          const fill = Math.max(0, Math.min(1, fullGlasses - i));
          const isLast = lastLog !== undefined && i === Math.ceil(fullGlasses) - 1;
          return (
            <span key={i} className="relative">
              {pouring?.i === i && <span key={pouring.n} aria-hidden className="pour pointer-events-none absolute -top-6 left-1/2 h-12 w-1.5 -translate-x-1/2 rounded-full bg-gradient-to-b from-[#93c5fd] to-[#2563eb]" />}
              <Glass fill={fill} last={isLast}
                label={fill > 0 ? (isLast ? `Glass ${i + 1}: undo the last ${lastLog.amountMl} ml` : `Glass ${i + 1}: done`) : `Pour a glass (${glassMl} ml)`}
                onClick={() => {
                  if (busy) return;
                  if (isLast && lastLog) undo.mutate(lastLog.id, { onSuccess: () => { toast(`Removed ${lastLog.amountMl} ml`); after(); }, onError: (e) => toast(e.message) });
                  else if (fill < 1) {
                    const slot = Math.floor(fullGlasses);
                    setPouring((p) => ({ i: slot, n: (p?.n ?? 0) + 1 }));
                    add.mutate(undefined, { onSuccess: after, onError: (e) => toast(e.message) });
                  }
                }} />
            </span>
          );
        })}
      </div>
    </div>
  );
}

/** Today's habits: the water glasses, then a tick list of every habit due today. */
export function TodayHabitsWidget({ today, glassMl, habits, skipId, onChange, delay }: { today: string; glassMl: number; habits: HabitToday[]; skipId?: string; onChange: () => void; delay?: number }) {
  const toast = useToast();
  const tick = useApiMutation((v: { id: string; completed: boolean }) => api.put(`/api/habits/${v.id}/log`, { date: today, completed: v.completed }));
  const starter = useApiMutation(async () => {
    const have = new Set(habits.map((h) => h.name.toLowerCase()));
    for (const h of STARTER_HABITS) if (!have.has(h.name.toLowerCase())) await api.post('/api/habits', h);
  });
  const [popped, setPopped] = useState<string | null>(null);
  const list = habits.filter((h) => h.id !== skipId);
  const done = list.filter((h) => h.doneToday).length;
  const missing = STARTER_HABITS.filter((s) => !habits.some((h) => h.name.toLowerCase() === s.name.toLowerCase()));
  return (
    <Widget to="/habits" title="Today's habits" icon={<Repeat className="size-4" />} tone="bg-[#dbeafe] text-[#1d4ed8]" className="col-span-2 lg:row-span-2" delay={delay}
      aside={list.length > 0 ? <span className="text-xs tabular-nums text-ink-muted">{done}/{list.length} ticked</span> : undefined}>
      <WaterGlasses today={today} glassMl={glassMl} onChange={onChange} />
      <div className="my-4 h-px bg-white/80" />
      {list.length > 0 && (
        <>
          <Meter value={(done / list.length) * 100} color="bg-health" label="Habits ticked today" />
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {list.map((h) => (
              <li key={h.id}>
                <button type="button" role="checkbox" aria-checked={h.doneToday} disabled={tick.isPending}
                  onClick={() => tick.mutate({ id: h.id, completed: !h.doneToday }, { onSuccess: () => { setPopped(h.id); onChange(); }, onError: (e) => toast(e.message) })}
                  className={cx('flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm transition-colors',
                    h.doneToday ? 'bg-health-soft/90 text-ink' : 'bg-white/60 text-ink hover:bg-white/90')}>
                  <span aria-hidden className={cx('grid size-6 shrink-0 place-items-center rounded-lg border-2 transition-colors', h.doneToday ? 'border-health-strong bg-health-strong text-white' : 'border-ink-faint bg-white', popped === h.id && 'pop')}>
                    {h.doneToday && <Check className="size-4" strokeWidth={3} />}
                  </span>
                  <span className={cx('min-w-0 flex-1 truncate font-medium', h.doneToday && 'text-ink-muted line-through decoration-ink/30')}>{h.name}</span>
                  {h.current > 1 && <span className="flex items-center gap-0.5 text-xs tabular-nums text-highlight-strong"><Flame aria-hidden className="size-3" />{h.current}</span>}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {missing.length > 0 && (
        <div className={cx('flex flex-wrap items-center gap-2', list.length > 0 && 'mt-3')}>
          {list.length === 0 && <p className="w-full text-sm text-ink-muted">No habits due today. Start with a daily checklist:</p>}
          <Button size="sm" variant={list.length ? 'ghost' : 'primary'} disabled={starter.isPending}
            onClick={() => starter.mutate(undefined, { onSuccess: () => { toast('Daily checklist added'); onChange(); }, onError: (e) => toast(e.message) })}>
            {starter.isPending ? 'Adding…' : `Add ${missing.map((m) => m.name).join(', ')}`}
          </Button>
        </div>
      )}
    </Widget>
  );
}

// ── Mood and energy check-in ──

const MOODS = [
  { v: 1, label: 'Very low', Icon: Frown }, { v: 2, label: 'Low', Icon: Meh }, { v: 3, label: 'Okay', Icon: Smile },
  { v: 4, label: 'Good', Icon: SmilePlus }, { v: 5, label: 'Great', Icon: Laugh },
];
const ENERGY = [
  { v: 1, label: 'Drained', Icon: BatteryLow }, { v: 2, label: 'Low', Icon: BatteryLow }, { v: 3, label: 'Steady', Icon: BatteryMedium },
  { v: 4, label: 'Good', Icon: BatteryFull }, { v: 5, label: 'Charged', Icon: Zap },
];

export function MoodWidget({ mood, energy, onChange, delay }: { mood: number | null; energy: number | null; onChange: () => void; delay?: number }) {
  const toast = useToast();
  const log = useApiMutation((v: { mood?: number; energy?: number }) => api.post('/api/health/wellness', v));
  const [popped, setPopped] = useState<string | null>(null);
  const row = (kind: 'mood' | 'energy', items: typeof MOODS, current: number | null) => (
    <div role="radiogroup" aria-label={kind === 'mood' ? 'Mood right now' : 'Energy right now'} className="grid grid-cols-5 gap-1.5">
      {items.map(({ v, label, Icon }) => {
        const on = current === v;
        return (
          <button key={v} type="button" role="radio" aria-checked={on} aria-label={label} title={label} disabled={log.isPending}
            onClick={() => log.mutate({ [kind]: v }, { onSuccess: () => { setPopped(`${kind}${v}`); onChange(); }, onError: (e) => toast(e.message) })}
            className={cx('grid aspect-square place-items-center rounded-2xl transition-colors',
              on ? (kind === 'mood' ? 'bg-highlight text-ink shadow-md' : 'bg-health text-ink shadow-md') : 'bg-white/55 text-ink-muted hover:bg-white/90 hover:text-ink',
              popped === `${kind}${v}` && 'pop')}>
            <Icon aria-hidden className="size-5" />
          </button>
        );
      })}
    </div>
  );
  return (
    <Widget title="Check in" icon={<Smile className="size-4" />} tone="bg-highlight-soft text-highlight-strong" delay={delay}>
      <p className="mb-1.5 text-xs font-semibold text-ink-muted">Mood{mood ? ` · ${MOODS[mood - 1]!.label}` : ''}</p>
      {row('mood', MOODS, mood)}
      <p className="mb-1.5 mt-3 text-xs font-semibold text-ink-muted">Energy{energy ? ` · ${ENERGY[energy - 1]!.label}` : ''}</p>
      {row('energy', ENERGY, energy)}
    </Widget>
  );
}

// ── Reading: pages today toward a daily target (default 20) ──

export function ReadingWidget({ reading, today, onChange, delay }: { reading: { id: string; name: string; target: number; today: number } | null; today: string; onChange: () => void; delay?: number }) {
  const toast = useToast();
  const set = useApiMutation((count: number) => api.put(`/api/habits/${reading!.id}/count`, { date: today, count }));
  const create = useApiMutation(() => api.post('/api/habits', { name: 'Read 20 pages', targetCount: 20, icon: '📖' }));
  if (!reading) {
    return (
      <Widget title="Reading" icon={<BookOpen className="size-4" />} tone="bg-productivity-soft text-productivity-strong" delay={delay}>
        <p className="mb-3 text-sm text-ink-muted">Build a steady reading habit: 20 pages a day.</p>
        <Button size="sm" disabled={create.isPending} onClick={() => create.mutate(undefined, { onSuccess: () => { toast('Reading habit added: 20 pages a day'); onChange(); }, onError: (e) => toast(e.message) })}>Start 20 pages a day</Button>
      </Widget>
    );
  }
  const pct = Math.min(100, (reading.today / reading.target) * 100);
  const bump = (n: number) => set.mutate(Math.max(0, reading.today + n), { onSuccess: onChange, onError: (e) => toast(e.message) });
  return (
    <Widget to="/habits" title="Reading" icon={<BookOpen className="size-4" />} tone="bg-productivity-soft text-productivity-strong" delay={delay}
      aside={reading.today >= reading.target ? <span className="rounded-full bg-health-soft px-2 py-0.5 text-xs font-semibold text-health-strong">Done</span> : undefined}>
      <p><span className="text-3xl font-extrabold tabular-nums text-ink">{reading.today}</span><span className="ml-1 text-sm text-ink-muted">of {reading.target} pages</span></p>
      <div className="my-3"><Meter value={pct} color="bg-productivity" label="Pages read today" /></div>
      <div className="mt-auto flex gap-1.5" role="group" aria-label="Log pages">
        {[1, 5, 10].map((n) => <Button key={n} size="sm" variant="secondary" disabled={set.isPending} onClick={() => bump(n)} aria-label={`Add ${n} pages`}>+{n}</Button>)}
        <Button size="sm" variant="ghost" disabled={set.isPending || reading.today === 0} onClick={() => bump(-1)} aria-label="Remove 1 page">−1</Button>
      </div>
    </Widget>
  );
}

// ── Moves: steps, active energy and distance (from iPhone or manual) ──

export function MovesWidget({ steps, stepsTarget, kcal, km, delay }: { steps: number | null; stepsTarget: number | null; kcal: number | null; km: number | null; delay?: number }) {
  const pct = steps !== null && stepsTarget ? Math.min(100, (steps / stepsTarget) * 100) : null;
  const R = 44, C = 2 * Math.PI * R;
  return (
    <Widget to="/health?tab=walking" title="Moves" icon={<Footprints className="size-4" />} tone="bg-health-soft text-health-strong" delay={delay}>
      {steps === null && kcal === null ? <NoData hint="Import from Apple Health or send from your iPhone (Settings → Health data)." /> : (
        <div className="flex items-center gap-4">
          <div className="relative size-24 shrink-0" role="img" aria-label={pct === null ? `${steps ?? 0} steps` : `${steps} of ${stepsTarget} steps, ${Math.round(pct)}%`}>
            <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
              <circle cx="50" cy="50" r={R} fill="none" stroke="rgb(255 255 255 / 0.7)" strokeWidth="10" />
              {pct !== null && <circle cx="50" cy="50" r={R} fill="none" stroke="#10b981" strokeWidth="10" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C - (pct / 100) * C} className="transition-[stroke-dashoffset] duration-1000 ease-out" />}
            </svg>
            <span aria-hidden className="absolute inset-0 grid place-items-center text-center leading-tight">
              <span><span className="block text-base font-extrabold tabular-nums text-ink">{steps === null ? '–' : steps.toLocaleString('en-IN')}</span><span className="text-[10px] text-ink-muted">steps</span></span>
            </span>
          </div>
          <ul className="space-y-2 text-sm">
            <li className="flex items-center gap-2"><Flame aria-hidden className="size-4 text-[#f97316]" /><span className="font-bold tabular-nums">{kcal === null ? '–' : Math.round(kcal)}</span><span className="text-ink-muted">kcal active</span></li>
            <li className="flex items-center gap-2"><Route aria-hidden className="size-4 text-health-strong" /><span className="font-bold tabular-nums">{km === null ? '–' : km.toFixed(1)}</span><span className="text-ink-muted">km</span></li>
            {stepsTarget && <li className="text-xs text-ink-muted">Goal {stepsTarget.toLocaleString('en-IN')} steps</li>}
          </ul>
        </div>
      )}
    </Widget>
  );
}

// ── Weather (Open-Meteo) ──

interface Weather {
  city: string;
  current: { temperature: number; feelsLike: number; humidity: number; windKmh: number; code: number; text: string; isDay: boolean };
  days: Array<{ date: string; max: number; min: number; code: number; text: string; rainChance: number | null }>;
}
function WeatherIcon({ code, isDay = true, className }: { code: number; isDay?: boolean; className?: string }) {
  const I = code === 0 ? (isDay ? Sun : Moon) : code <= 2 ? CloudSun : code === 3 ? Cloud : code <= 48 ? CloudFog : code <= 57 ? CloudDrizzle : code <= 67 || (code >= 80 && code <= 82) ? CloudRain : code <= 86 ? CloudSnow : CloudLightning;
  return <I aria-hidden className={className} />;
}

export function WeatherWidget({ delay }: { delay?: number }) {
  const w = useApi<Weather>('/api/dashboard/weather', { refetchInterval: 15 * 60_000, retry: 1 });
  const d = w.data;
  return (
    <Widget title={d ? `Weather · ${d.city}` : 'Weather'} icon={<CloudSun className="size-4" />} tone="bg-[#e0f2fe] text-[#0369a1]" delay={delay}>
      {w.isLoading ? <div aria-hidden className="h-24 rounded-2xl bg-white/40"><div className="shimmer h-full rounded-2xl" /></div>
        : !d ? <p className="text-sm text-ink-muted">{w.error?.message ?? 'Weather is unavailable right now.'}</p> : (
        <>
          <div className="flex items-center gap-3">
            <WeatherIcon code={d.current.code} isDay={d.current.isDay} className="size-12 text-[#f59e0b]" />
            <div>
              <p className="text-4xl font-extrabold tabular-nums leading-none text-ink">{d.current.temperature}°</p>
              <p className="text-sm text-ink-muted">{d.current.text}</p>
            </div>
          </div>
          <p className="mt-2 flex flex-wrap gap-x-3 text-xs text-ink-muted">
            <span>Feels {d.current.feelsLike}°</span><span>{d.current.humidity}% humidity</span><span className="flex items-center gap-1"><Wind aria-hidden className="size-3" />{d.current.windKmh} km/h</span>
          </p>
          <ol className="mt-3 grid grid-cols-5 gap-1 text-center text-[11px]">
            {d.days.slice(0, 5).map((x, i) => (
              <li key={x.date} className="rounded-xl bg-white/45 py-1.5" aria-label={`${i === 0 ? 'Today' : DateTime.fromISO(x.date).toFormat('cccc')}: ${x.text}, ${x.max}° high, ${x.min}° low`}>
                <span className="block font-semibold text-ink-muted">{i === 0 ? 'Today' : DateTime.fromISO(x.date).toFormat('ccc')}</span>
                <WeatherIcon code={x.code} className="mx-auto my-0.5 size-4 text-[#0369a1]" />
                <span className="font-bold tabular-nums text-ink">{x.max}°</span> <span className="tabular-nums text-ink-faint">{x.min}°</span>
              </li>
            ))}
          </ol>
          <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" className="mt-2 text-[10px] text-ink-faint hover:underline">Weather data by Open-Meteo.com</a>
        </>
      )}
    </Widget>
  );
}

// ── Year heat map (GitHub style) ──

interface Heat { year: number; today: string; total: number; activeDays: number; days: Array<{ date: string; count: number; level: number }> }
const LEVEL = ['bg-[#e7e3f3]', 'bg-[#ddd6fe]', 'bg-[#a78bfa]', 'bg-[#7c3aed]', 'bg-[#4c1d95]'];

export function HeatmapWidget({ ws, delay }: { ws: WeekStart; delay?: number }) {
  const h = useApi<Heat>('/api/dashboard/heatmap');
  const [table, setTable] = useState(false);
  const d = h.data;
  const byDate = new Map((d?.days ?? []).map((x) => [x.date, x]));
  const year = d?.year ?? new Date().getFullYear();
  const first = startOfWeek(`${year}-01-01`, ws);
  const weeks = Math.ceil((DateTime.fromISO(`${year}-12-31`).diff(DateTime.fromISO(first), 'days').days + 1) / 7);
  const months = Array.from({ length: 12 }, (_, m) => {
    const start = `${year}-${String(m + 1).padStart(2, '0')}-01`;
    const col = Math.floor(DateTime.fromISO(start).diff(DateTime.fromISO(first), 'days').days / 7);
    const total = dateRange(start, DateTime.fromISO(start).endOf('month').toISODate()!).reduce((a, x) => a + (byDate.get(x)?.count ?? 0), 0);
    return { name: DateTime.fromISO(start).toFormat('LLL'), col, total };
  });
  const dayNames = Array.from({ length: 7 }, (_, i) => DateTime.fromISO(addDays(first, i)).toFormat('ccc'));

  return (
    <Widget title={`Your ${year} in activity`} icon={<Zap className="size-4" />} tone="bg-productivity-soft text-productivity-strong" className="col-span-2 lg:col-span-4" delay={delay}
      info="Each square is a day. Darker means more logged: tasks done, habits, water, steps, workouts, meals and notes."
      aside={d ? <span className="text-xs tabular-nums text-ink-muted">{d.total} {d.total === 1 ? 'thing' : 'things'} logged on {d.activeDays} {d.activeDays === 1 ? 'day' : 'days'}</span> : undefined}>
      {h.isLoading ? <div aria-hidden className="h-28 rounded-2xl bg-white/40"><div className="shimmer h-full rounded-2xl" /></div> : !d ? <p className="text-sm text-ink-muted">Couldn't load your year.</p> : (
        <>
          <div className="overflow-x-auto pb-1">
            <div className="grid min-w-[640px] gap-[3px]" style={{ gridTemplateColumns: `1.75rem repeat(${weeks}, minmax(0, 1fr))`, gridTemplateRows: '14px' }}
              role="img" aria-label={`Activity heat map for ${year}: ${d.total} things logged on ${d.activeDays} days.`}>
              <span />
              {months.map((m) => <span key={m.name} aria-hidden className="text-[10px] text-ink-muted" style={{ gridColumn: m.col + 2, gridRow: 1 }}>{m.name}</span>)}
              {dayNames.map((n, i) => <span key={n} aria-hidden className="self-center pr-1 text-right text-[10px] leading-3 text-ink-faint" style={{ gridColumn: 1, gridRow: i + 2 }}>{i % 2 === 1 ? n : ''}</span>)}
              {Array.from({ length: weeks * 7 }, (_, i) => {
                const date = addDays(first, i);
                if (date.slice(0, 4) !== String(year)) return null;
                const cell = byDate.get(date);
                const future = date > d.today;
                return (
                  <span key={date} aria-hidden title={`${DateTime.fromISO(date).toFormat('ccc d LLL')}: ${cell ? `${cell.count} logged` : future ? 'upcoming' : 'nothing logged'}`}
                    className={cx('aspect-square rounded-[3px] transition-colors', future ? 'bg-[#e7e3f3]/45' : LEVEL[cell?.level ?? 0], date === d.today && 'ring-2 ring-productivity-strong ring-offset-1 ring-offset-white/0')}
                    style={{ gridColumn: Math.floor(i / 7) + 2, gridRow: (i % 7) + 2 }} />
                );
              })}
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
            <span className="flex items-center gap-1">Less {LEVEL.map((c, i) => <span key={i} aria-hidden className={cx('size-3 rounded-[3px]', c)} />)} More</span>
            <button type="button" className="ml-auto font-semibold text-productivity-strong hover:underline" aria-expanded={table} onClick={() => setTable((v) => !v)}>{table ? 'Hide table' : 'Show as table'}</button>
          </div>
          {table && (
            <table className="mt-2 w-full max-w-md text-sm">
              <caption className="sr-only">Things logged per month in {year}</caption>
              <thead><tr className="text-left text-xs text-ink-muted"><th scope="col" className="py-1 font-semibold">Month</th><th scope="col" className="py-1 text-right font-semibold">Things logged</th></tr></thead>
              <tbody>{months.map((m) => <tr key={m.name} className="border-t border-white/60"><td className="py-1">{m.name}</td><td className="py-1 text-right tabular-nums">{m.total || 'none'}</td></tr>)}</tbody>
            </table>
          )}
        </>
      )}
    </Widget>
  );
}
