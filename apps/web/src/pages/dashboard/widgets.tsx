import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { DateTime } from 'luxon';
import {
  Apple, BookOpen, Check, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Droplets, Footprints, HeartPulse, ListChecks, ListTodo, Minus, Moon, Pencil, Plus, Route, Sun, Wind,
} from 'lucide-react';
import { api } from '../../lib/queries';
import { useTodaySaver } from '../../lib/todaySaver';
import { Button, Dropdown, InfoTip, cx, useToast } from '../../components/ui';

/** A dashboard card: 12px padding, a 16px title, and the same height as the others in its row. */
export function Widget({ to, title, icon, tone, className, info, children, aside }: {
  to?: string; title: string; icon: ReactNode; tone: string; className?: string; info?: string; children: ReactNode; aside?: ReactNode;
}) {
  return (
    <section aria-label={title} className={cx('glass flex h-full min-w-0 flex-col !rounded-2xl p-3 text-sm', className)}>
      <div className="mb-3 flex min-h-8 items-center gap-2">
        <span aria-hidden className={cx('grid size-8 shrink-0 place-items-center rounded-lg [&>svg]:size-4', tone)}>{icon}</span>
        <h2 className="truncate text-base font-semibold text-ink">{to ? <Link to={to} className="hover:underline">{title}</Link> : title}</h2>
        {info && <InfoTip text={info} />}
        {aside && <span className="ml-auto shrink-0">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

export const NoData = ({ hint }: { hint: string }) => (
  <p className="text-sm text-ink-muted"><span className="block font-semibold text-ink">No data yet</span>{hint}</p>
);

/** A progress bar drawn with a transform (no layout work while it animates). */
export function Meter({ value, color, label }: { value: number | null; color: string; label: string }) {
  if (value === null) return null;
  const v = Math.max(0, Math.min(100, value));
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)} className="h-2 overflow-hidden rounded-full bg-white/70">
      <div className={cx('h-full origin-left rounded-full transition-transform duration-300 ease-out', color)} style={{ transform: `scaleX(${v / 100})` }} />
    </div>
  );
}

// ── Water ──

export interface DashWater { hasData: boolean; consumedMl: number; targetMl: number | null; glassMl: number }
const litres = (ml: number) => `${(ml / 1000).toFixed(2).replace(/\.?0+$/, '')} L`;

/** Big − and + buttons, a fill that rises at once on each tap, saved in one batch after you stop tapping. */
export function WaterWidget({ date, water }: { date: string; water: DashWater }) {
  const saver = useTodaySaver();
  const ml = saver.water(date, water.consumedMl);
  const target = water.targetMl;
  const goal = target ?? water.glassMl * 8;
  const pct = Math.min(1, ml / goal);
  const glasses = Math.round((ml / water.glassMl) * 10) / 10;
  const change = (by: number) => saver.setWater(date, water.consumedMl, Math.max(0, ml + by));
  return (
    <Widget title="Water" icon={<Droplets />} tone="bg-[#dbeafe] text-[#1d4ed8]" to="/health?tab=water"
      aside={target && ml >= target ? <span className="rounded-full bg-health-soft px-2 py-0.5 text-xs font-semibold text-health-strong">Goal reached</span> : undefined}>
      <div className="flex flex-1 items-center gap-3">
        <button type="button" onClick={() => change(-water.glassMl)} disabled={ml === 0} aria-label={`Remove a glass (${water.glassMl} ml)`}
          className="grid size-12 shrink-0 place-items-center rounded-2xl border border-white/80 bg-white/70 text-ink shadow-sm transition-transform active:scale-95 disabled:opacity-40">
          <Minus aria-hidden className="size-6" />
        </button>
        <div className="relative min-h-24 min-w-0 flex-1 self-stretch overflow-hidden rounded-2xl border-2 border-white/90 bg-white/45"
          role="meter" aria-label="Water today" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={ml} aria-valuetext={`${litres(ml)} of ${litres(goal)}`}>
          <div aria-hidden className="water-fill absolute inset-0 origin-bottom bg-gradient-to-t from-[#2563eb] to-[#60a5fa]" style={{ transform: `scaleY(${pct})` }} />
          <div className="relative grid h-full place-items-center text-center">
            <p aria-live="polite">
              <span className={cx('block text-2xl font-extrabold tabular-nums', pct > 0.55 ? 'text-white' : 'text-ink')}>{litres(ml)}</span>
              <span className={cx('text-xs font-medium', pct > 0.35 ? 'text-white/90' : 'text-ink-muted')}>
                {target ? `of ${litres(target)}` : 'no goal set'} · {glasses} {glasses === 1 ? 'glass' : 'glasses'}
              </span>
            </p>
          </div>
        </div>
        <button type="button" onClick={() => change(water.glassMl)} aria-label={`Add a glass (${water.glassMl} ml)`}
          className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[#2563eb] text-white shadow-md transition-transform active:scale-95">
          <Plus aria-hidden className="size-6" />
        </button>
      </div>
      <p className="mt-2 text-xs text-ink-muted">{water.glassMl} ml a glass{target ? '' : ' · set a daily goal in Settings'}</p>
    </Widget>
  );
}

// ── Activities checklist ──

/** Suggested daily activities; only the ones you don't have yet are offered. */
export const STARTER_ACTIVITIES = [
  { name: 'Walking', icon: '🚶' }, { name: 'Stretching', icon: '🤸' }, { name: 'Yoga', icon: '🧘' }, { name: 'Strength training', icon: '🏋️' },
  { name: 'Cycling', icon: '🚴' }, { name: 'Meditation', icon: '🕯️' }, { name: 'Household work', icon: '🧹' }, { name: 'Sleep on time', icon: '😴' },
  { name: 'Gym', icon: '💪' }, { name: 'Practise English', icon: '🗣️' }, { name: 'Make a reel', icon: '🎬' }, { name: 'No spend day', icon: '💰' },
];
export interface DashCheck { id: string; name: string; icon: string | null; done: boolean }

export function ChecklistWidget({ date, items, allNames, onAdded }: { date: string; items: DashCheck[]; allNames: string[]; onAdded: () => void }) {
  const saver = useTodaySaver();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const have = new Set(allNames.map((n) => n.toLowerCase()));
  const missing = STARTER_ACTIVITIES.filter((s) => !have.has(s.name.toLowerCase()));
  const shown = items.map((h) => ({ ...h, done: saver.habit(date, h.id, { done: h.done }).done }));
  const done = shown.filter((h) => h.done).length;
  const add = async (names: string[]) => {
    setAdding(true);
    try {
      for (const s of STARTER_ACTIVITIES.filter((x) => names.includes(x.name))) await api.post('/api/habits', s);
      toast(names.length === 1 ? `Added ${names[0]}` : `Added ${names.length} activities`);
      onAdded();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not add'); } finally { setAdding(false); }
  };
  return (
    <Widget to="/habits" title="Activities" icon={<ListChecks />} tone="bg-health-soft text-health-strong"
      aside={shown.length > 0 ? <span className="text-xs tabular-nums text-ink-muted">{done}/{shown.length} done</span> : undefined}>
      {shown.length === 0 ? <p className="mb-3 text-ink-muted">No activities for today yet. Add the usual ones in one tap.</p> : (
        <ul className="grid flex-1 content-start gap-1.5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          {shown.map((h) => (
            <li key={h.id}>
              <button type="button" role="checkbox" aria-checked={h.done}
                onClick={() => saver.setHabit(date, h.id, { done: items.find((x) => x.id === h.id)!.done }, { done: !h.done })}
                className={cx('flex min-h-10 w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition-colors', h.done ? 'bg-health-soft/90' : 'bg-white/60 hover:bg-white/90')}>
                <span aria-hidden className={cx('grid size-5 shrink-0 place-items-center rounded-md border-2 transition-colors', h.done ? 'border-health-strong bg-health-strong text-white' : 'border-ink-faint bg-white')}>
                  {h.done && <Check className="size-3.5" strokeWidth={3} />}
                </span>
                <span className={cx('min-w-0 flex-1 truncate font-medium text-ink', h.done && 'text-ink-muted line-through decoration-ink/30')}>{h.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {missing.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Dropdown label="Add an activity" value={'' as string}
            options={[{ value: '', label: 'Add an activity' }, ...missing.map((m) => ({ value: m.name, label: `${m.icon} ${m.name}` }))]}
            onChange={(v) => { if (v) void add([v]); }} />
          {missing.length > 1 && <Button size="sm" variant={shown.length ? 'ghost' : 'primary'} disabled={adding} onClick={() => void add(missing.map((m) => m.name))}>{adding ? 'Adding…' : `Add all ${missing.length}`}</Button>}
        </div>
      )}
    </Widget>
  );
}

// ── Reading: pages today toward a goal (default 5, changeable) ──

export const DEFAULT_READING_PAGES = 5;
export interface DashReading { id: string; name: string; target: number; pages: number }

export function ReadingWidget({ date, reading, onChanged }: { date: string; reading: DashReading | null; onChanged: () => void }) {
  const saver = useTodaySaver();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [goal, setGoal] = useState(String(reading?.target ?? DEFAULT_READING_PAGES));
  const [busy, setBusy] = useState(false);
  if (!reading) {
    return (
      <Widget title="Reading" icon={<BookOpen />} tone="bg-productivity-soft text-productivity-strong">
        <p className="mb-3 text-ink-muted">Read a few pages every day. Start with {DEFAULT_READING_PAGES}; change the goal any time.</p>
        <Button size="sm" className="mt-auto self-start" disabled={busy} onClick={async () => {
          setBusy(true);
          try { await api.post('/api/habits', { name: `Read ${DEFAULT_READING_PAGES} pages`, targetCount: DEFAULT_READING_PAGES, icon: '📖' }); onChanged(); }
          catch (e) { toast(e instanceof Error ? e.message : 'Could not add'); } finally { setBusy(false); }
        }}>Start {DEFAULT_READING_PAGES} pages a day</Button>
      </Widget>
    );
  }
  const pages = saver.habit(date, reading.id, { count: reading.pages }).count;
  const set = (n: number) => saver.setHabit(date, reading.id, { count: reading.pages }, { count: Math.max(0, Math.min(1000, n)) });
  const saveGoal = async () => {
    const n = Math.round(Number(goal));
    if (!(n >= 2 && n <= 50)) { toast('Pick a goal from 2 to 50 pages'); return; }
    setBusy(true);
    try { await api.patch(`/api/habits/${reading.id}`, { targetCount: n, name: `Read ${n} pages` }); setEditing(false); onChanged(); }
    catch (e) { toast(e instanceof Error ? e.message : 'Could not save'); } finally { setBusy(false); }
  };
  return (
    <Widget title="Reading" icon={<BookOpen />} tone="bg-productivity-soft text-productivity-strong"
      aside={pages >= reading.target ? <span className="rounded-full bg-health-soft px-2 py-0.5 text-xs font-semibold text-health-strong">Done</span> : undefined}>
      <p><span className="text-3xl font-extrabold tabular-nums text-ink">{pages}</span><span className="ml-1 text-ink-muted">of {reading.target} pages</span></p>
      <div className="my-3"><Meter value={(pages / reading.target) * 100} color="bg-productivity" label="Pages read today" /></div>
      <div className="mt-auto flex flex-wrap items-center gap-1.5" role="group" aria-label="Log pages">
        <Button size="sm" variant="secondary" disabled={pages === 0} onClick={() => set(pages - 1)} aria-label="Remove 1 page"><Minus aria-hidden className="size-4" /></Button>
        <Button size="sm" variant="secondary" onClick={() => set(pages + 1)} aria-label="Add 1 page">+1</Button>
        <Button size="sm" variant="secondary" onClick={() => set(pages + 5)} aria-label="Add 5 pages">+5</Button>
        {editing ? (
          <form className="ml-auto flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); void saveGoal(); }}>
            <label className="sr-only" htmlFor="reading-goal">Pages a day</label>
            <input id="reading-goal" type="number" inputMode="numeric" min={2} max={50} value={goal} onChange={(e) => setGoal(e.target.value)} className="!h-10 !w-16 text-right" />
            <Button size="sm" type="submit" disabled={busy}>Save</Button>
          </form>
        ) : (
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => { setGoal(String(reading.target)); setEditing(true); }} aria-label="Change the daily page goal">
            <Pencil aria-hidden className="size-3.5" />Goal
          </Button>
        )}
      </div>
    </Widget>
  );
}

// ── Today's food ──

const SLOT_LABEL: Record<string, string> = { BREAKFAST: 'Breakfast', MORNING_SNACK: 'Morning snack', LUNCH: 'Lunch', EVENING_SNACK: 'Evening snack', DINNER: 'Dinner' };
export interface DashFood {
  slots: Array<{ slot: string; time: string | null; planned: boolean; items: Array<{ id: string; name: string; calories: number }> }>;
  totals: { calories: number; proteinG: number } | null; calorieTarget: number | null;
}

export function FoodWidget({ food, timeZone, className }: { food: DashFood; timeZone: string; className?: string }) {
  return (
    <Widget to="/nutrition" title="Food today" icon={<Apple />} tone="bg-highlight-soft text-highlight-strong" className={className}
      aside={food.totals ? <span className="text-xs tabular-nums text-ink-muted"><span className="font-bold text-ink">{Math.round(food.totals.calories)}</span>{food.calorieTarget ? `/${food.calorieTarget}` : ''} kcal · estimated</span> : undefined}>
      {food.slots.length === 0 ? (
        <div className="flex flex-1 flex-col items-start gap-2">
          <NoData hint="Log what you eat or plan the day with Gemini." />
          <Link to="/nutrition" className="mt-auto inline-flex h-10 items-center rounded-xl bg-highlight-soft/80 px-3 font-semibold text-ink hover:bg-highlight-soft">Add food</Link>
        </div>
      ) : (
        <>
          <ul className="grid flex-1 content-start gap-x-4 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-1">
            {food.slots.map((s) => (
              <li key={s.slot} className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                  {s.time && <span className="tabular-nums">{DateTime.fromISO(s.time).setZone(timeZone).toFormat('HH:mm')}</span>}
                  {SLOT_LABEL[s.slot]}{s.planned && <span className="rounded bg-productivity-soft px-1 text-[11px] text-productivity-strong">Planned</span>}
                  <span className="ml-auto tabular-nums">{Math.round(s.items.reduce((a, i) => a + i.calories, 0))} kcal</span>
                </p>
                <p className="truncate text-ink" title={s.items.map((i) => i.name).join(', ')}>{s.items.map((i) => i.name).join(', ')}</p>
              </li>
            ))}
          </ul>
          {food.totals && food.calorieTarget && <div className="mt-3"><Meter value={(food.totals.calories / food.calorieTarget) * 100} color="bg-highlight" label="Calories against target" /></div>}
        </>
      )}
    </Widget>
  );
}

// ── Weather (Open-Meteo, cached on the server for 4 hours) ──

export type DashWeather =
  | { error?: undefined; city: string; fetchedAt: string; stale?: boolean; current: { temperature: number; feelsLike: number; humidity: number; windKmh: number; code: number; text: string; isDay: boolean };
      days: Array<{ date: string; max: number; min: number; code: number; text: string; rainChance: number | null }> }
  | { error: string };

function WeatherIcon({ code, isDay = true, className }: { code: number; isDay?: boolean; className?: string }) {
  const I = code === 0 ? (isDay ? Sun : Moon) : code <= 2 ? CloudSun : code === 3 ? Cloud : code <= 48 ? CloudFog : code <= 57 ? CloudDrizzle : code <= 67 || (code >= 80 && code <= 82) ? CloudRain : code <= 86 ? CloudSnow : CloudLightning;
  return <I aria-hidden className={className} />;
}

export function WeatherWidget({ weather, timeZone }: { weather: DashWeather; timeZone: string }) {
  if (weather.error !== undefined) {
    return <Widget title="Weather" icon={<CloudSun />} tone="bg-[#e0f2fe] text-[#0369a1]"><p className="text-ink-muted">{weather.error}</p></Widget>;
  }
  const d = weather;
  return (
    <Widget title={`Weather · ${d.city}`} icon={<CloudSun />} tone="bg-[#e0f2fe] text-[#0369a1]"
      aside={<span className="text-[11px] text-ink-faint" title="Refreshed every 4 hours">{d.stale ? 'Last known · ' : ''}{DateTime.fromISO(d.fetchedAt).setZone(timeZone).toFormat('HH:mm')}</span>}>
      <div className="flex items-center gap-3">
        <WeatherIcon code={d.current.code} isDay={d.current.isDay} className="size-10 shrink-0 text-[#f59e0b]" />
        <div className="min-w-0">
          <p className="text-3xl font-extrabold tabular-nums leading-none text-ink">{d.current.temperature}°</p>
          <p className="truncate text-ink-muted">{d.current.text}</p>
        </div>
        <p className="ml-auto text-right text-xs text-ink-muted">Feels {d.current.feelsLike}°<br />{d.current.humidity}% humidity<br /><span className="inline-flex items-center gap-1"><Wind aria-hidden className="size-3" />{d.current.windKmh} km/h</span></p>
      </div>
      <ol className="mt-3 grid grid-cols-5 gap-1 text-center text-[11px]">
        {d.days.slice(0, 5).map((x, i) => (
          <li key={x.date} className="rounded-lg bg-white/45 py-1" aria-label={`${i === 0 ? 'Today' : DateTime.fromISO(x.date).toFormat('cccc')}: ${x.text}, ${x.max}° high, ${x.min}° low`}>
            <span className="block font-semibold text-ink-muted">{i === 0 ? 'Today' : DateTime.fromISO(x.date).toFormat('ccc')}</span>
            <WeatherIcon code={x.code} className="mx-auto my-0.5 size-4 text-[#0369a1]" />
            <span className="font-bold tabular-nums text-ink">{x.max}°</span> <span className="tabular-nums text-ink-faint">{x.min}°</span>
          </li>
        ))}
      </ol>
      <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" className="mt-auto pt-2 text-[10px] text-ink-faint hover:underline">Weather data by Open-Meteo.com</a>
    </Widget>
  );
}

// ── Small 7-day bars (one hue, drawn with transforms; values in the label and tooltips) ──

function WeekBars({ days, label, unit, color, target }: { days: Array<{ date: string; value: number | null }>; label: string; unit: string; color: string; target?: number | null }) {
  const max = Math.max(1, target ?? 0, ...days.map((d) => d.value ?? 0));
  const text = days.map((d) => `${DateTime.fromISO(d.date).toFormat('ccc')} ${d.value === null ? 'no data' : `${d.value.toLocaleString('en-IN')} ${unit}`}`).join(', ');
  return (
    <div role="img" aria-label={`${label}: ${text}`} className="mt-auto pt-2">
      <div aria-hidden className="flex h-12 items-end gap-1">
        {days.map((d, i) => (
          <div key={d.date} className="flex h-full flex-1 items-end rounded-md bg-white/50" title={`${DateTime.fromISO(d.date).toFormat('ccc d')}: ${d.value === null ? 'no data' : `${d.value.toLocaleString('en-IN')} ${unit}`}`}>
            <div className={cx('w-full origin-bottom rounded-md transition-transform duration-300', color, i === days.length - 1 ? 'opacity-100' : 'opacity-60')}
              style={{ height: '100%', transform: `scaleY(${d.value ? Math.max(0.04, d.value / max) : 0})` }} />
          </div>
        ))}
      </div>
      <div aria-hidden className="mt-1 flex gap-1 text-center text-[10px] text-ink-faint">
        {days.map((d, i) => <span key={d.date} className="flex-1">{i === days.length - 1 ? 'Today' : DateTime.fromISO(d.date).toFormat('ccccc')}</span>)}
      </div>
    </div>
  );
}

// ── Steps ──

export interface DashSteps { today: number | null; target: number | null; km: number | null; kcal: number | null; activeMinutes: number | null; week: Array<{ date: string; steps: number | null }> }

export function StepsWidget({ date, steps, onChanged }: { date: string; steps: DashSteps; onChanged: () => void }) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const n = Math.round(Number(value));
    if (!(n >= 0 && n <= 150000) || value.trim() === '') { toast('Enter steps from 0 to 150,000'); return; }
    setBusy(true);
    try { await api.put('/api/health/steps', { date, steps: n }); setEditing(false); onChanged(); toast('Steps saved'); }
    catch (e) { toast(e instanceof Error ? e.message : 'Could not save'); } finally { setBusy(false); }
  };
  const pct = steps.today !== null && steps.target ? (steps.today / steps.target) * 100 : null;
  return (
    <Widget to="/health?tab=walking" title="Steps" icon={<Footprints />} tone="bg-fitness-soft text-fitness-strong"
      aside={pct !== null && pct >= 100 ? <span className="rounded-full bg-health-soft px-2 py-0.5 text-xs font-semibold text-health-strong">Goal reached</span> : undefined}>
      {steps.today === null ? <NoData hint="Send steps from your iPhone (Settings → iPhone) or type today's total." /> : (
        <>
          <p><span className="text-3xl font-extrabold tabular-nums text-ink">{steps.today.toLocaleString('en-IN')}</span><span className="ml-1 text-ink-muted">{steps.target ? `of ${steps.target.toLocaleString('en-IN')}` : 'steps'}</span></p>
          {pct !== null && <div className="my-2"><Meter value={pct} color="bg-fitness" label="Steps against goal" /></div>}
          <p className="flex flex-wrap gap-x-3 text-xs text-ink-muted">
            {steps.km !== null && <span>{steps.km} km</span>}
            {steps.kcal !== null && <span>{Math.round(steps.kcal)} kcal active</span>}
            {steps.activeMinutes !== null && <span>{steps.activeMinutes} active min</span>}
          </p>
        </>
      )}
      <WeekBars days={steps.week.map((d) => ({ date: d.date, value: d.steps }))} label="Steps, last 7 days" unit="steps" color="bg-fitness-strong" target={steps.target} />
      {editing ? (
        <form className="mt-2 flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <label className="sr-only" htmlFor="steps-today">Steps today</label>
          <input id="steps-today" type="number" inputMode="numeric" min={0} max={150000} value={value} onChange={(e) => setValue(e.target.value)} placeholder="Total steps" className="!h-10 min-w-0 flex-1" />
          <Button size="sm" type="submit" disabled={busy}>Save</Button>
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
        </form>
      ) : (
        <Button size="sm" variant="ghost" className="mt-2 self-start" onClick={() => { setValue(steps.today === null ? '' : String(steps.today)); setEditing(true); }}>
          <Pencil aria-hidden className="size-3.5" />Enter steps
        </Button>
      )}
    </Widget>
  );
}

// ── Walking ──

export interface DashWalking {
  sessions: Array<{ id: string; type: string; start: string; durationMin: number; distanceKm: number | null; kcal: number | null }>;
  week: Array<{ date: string; km: number | null }>;
}
const ACTIVITY_LABEL: Record<string, string> = { WALK: 'Walk', RUN: 'Run', CYCLE: 'Cycle', SWIM: 'Swim', SPORT: 'Sport', OTHER: 'Activity' };

export function WalkingWidget({ date, walking, timeZone, onChanged }: { date: string; walking: DashWalking; timeZone: string; onChanged: () => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [mins, setMins] = useState('30');
  const [km, setKm] = useState('');
  const [busy, setBusy] = useState(false);
  const totalMin = walking.sessions.reduce((a, s) => a + s.durationMin, 0);
  const totalKm = walking.sessions.reduce((a, s) => a + (s.distanceKm ?? 0), 0);
  const log = async () => {
    const m = Math.round(Number(mins));
    const k = km.trim() === '' ? null : Number(km);
    if (!(m >= 1 && m <= 1440)) { toast('Enter minutes from 1 to 1440'); return; }
    if (k !== null && !(k >= 0 && k <= 300)) { toast('Enter a distance from 0 to 300 km'); return; }
    setBusy(true);
    try { await api.post('/api/health/activities', { date, type: 'WALK', durationMin: m, distanceKm: k }); setOpen(false); setKm(''); onChanged(); toast('Walk logged'); }
    catch (e) { toast(e instanceof Error ? e.message : 'Could not save'); } finally { setBusy(false); }
  };
  return (
    <Widget to="/health?tab=walking" title="Walking" icon={<Route />} tone="bg-health-soft text-health-strong"
      aside={walking.sessions.length > 0 ? <span className="text-xs tabular-nums text-ink-muted">{walking.sessions.length} today</span> : undefined}>
      {walking.sessions.length === 0 ? <NoData hint="No walks logged today. Log one below." /> : (
        <>
          <p><span className="text-3xl font-extrabold tabular-nums text-ink">{totalMin}</span><span className="ml-1 text-ink-muted">min{totalKm > 0 ? ` · ${Math.round(totalKm * 10) / 10} km` : ''}</span></p>
          <ul className="mt-1 space-y-0.5 text-xs text-ink-muted">
            {walking.sessions.slice(-3).map((s) => (
              <li key={s.id} className="flex gap-2"><span className="tabular-nums">{DateTime.fromISO(s.start).setZone(timeZone).toFormat('HH:mm')}</span><span>{ACTIVITY_LABEL[s.type] ?? 'Activity'} {s.durationMin} min{s.distanceKm ? ` · ${s.distanceKm} km` : ''}{s.kcal ? ` · ~${s.kcal} kcal` : ''}</span></li>
            ))}
          </ul>
        </>
      )}
      <WeekBars days={walking.week.map((d) => ({ date: d.date, value: d.km }))} label="Walking distance, last 7 days" unit="km" color="bg-health-strong" />
      {open ? (
        <form className="mt-2 flex flex-wrap items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); void log(); }}>
          <label className="flex items-center gap-1"><span className="sr-only">Minutes</span><input type="number" inputMode="numeric" min={1} max={1440} value={mins} onChange={(e) => setMins(e.target.value)} className="!h-10 !w-16 text-right" />min</label>
          <label className="flex items-center gap-1"><span className="sr-only">Distance in km</span><input type="number" inputMode="decimal" min={0} max={300} step="0.1" value={km} onChange={(e) => setKm(e.target.value)} placeholder="km" className="!h-10 !w-16 text-right" /></label>
          <Button size="sm" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
          <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
        </form>
      ) : (
        <Button size="sm" variant="ghost" className="mt-2 self-start" onClick={() => setOpen(true)}><Plus aria-hidden className="size-4" />Log a walk</Button>
      )}
    </Widget>
  );
}

// ── To-do list (today's tasks) ──

export interface DashTask { id: string; title: string; done: boolean; priority: number }

/** Ticks and new tasks show at once; the server confirms in the background, and a failure is undone. */
export function TodoWidget({ date, tasks, setTasks, onChanged }: { date: string; tasks: DashTask[]; setTasks: (fn: (t: DashTask[]) => DashTask[]) => void; onChanged: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState('');
  const done = tasks.filter((t) => t.done).length;
  const toggle = async (t: DashTask) => {
    setTasks((xs) => xs.map((x) => (x.id === t.id ? { ...x, done: !t.done } : x)));
    try { await api.patch(`/api/tasks/${t.id}`, { status: t.done ? 'NOT_STARTED' : 'COMPLETED' }); }
    catch (e) { setTasks((xs) => xs.map((x) => (x.id === t.id ? { ...x, done: t.done } : x))); toast(e instanceof Error ? e.message : 'Could not save'); }
  };
  const add = async () => {
    const text = title.trim();
    if (!text) return;
    const temp = `new-${Date.now()}`;
    setTasks((xs) => [...xs, { id: temp, title: text, done: false, priority: 2 }]);
    setTitle('');
    try {
      const t = await api.post<{ id: string }>('/api/tasks', { title: text, date });
      setTasks((xs) => xs.map((x) => (x.id === temp ? { ...x, id: t.id } : x)));
      onChanged();
    } catch (e) { setTasks((xs) => xs.filter((x) => x.id !== temp)); setTitle(text); toast(e instanceof Error ? e.message : 'Could not add'); }
  };
  return (
    <Widget to="/planner" title="To-do" icon={<ListTodo />} tone="bg-productivity-soft text-productivity-strong"
      aside={tasks.length > 0 ? <span className="text-xs tabular-nums text-ink-muted">{done}/{tasks.length} done</span> : undefined}>
      {tasks.length === 0 ? <p className="mb-2 text-ink-muted">Nothing on today's list. Add a task below.</p> : (
        <ul className="mb-2 max-h-56 flex-1 space-y-1 overflow-y-auto pr-0.5">
          {tasks.map((t) => (
            <li key={t.id}>
              <button type="button" role="checkbox" aria-checked={t.done} disabled={t.id.startsWith('new-')} onClick={() => void toggle(t)}
                className={cx('flex min-h-10 w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition-colors', t.done ? 'bg-productivity-soft/80' : 'bg-white/60 hover:bg-white/90')}>
                <span aria-hidden className={cx('grid size-5 shrink-0 place-items-center rounded-full border-2 transition-colors', t.done ? 'border-productivity-strong bg-productivity-strong text-white' : 'border-ink-faint bg-white')}>
                  {t.done && <Check className="size-3.5" strokeWidth={3} />}
                </span>
                <span className={cx('min-w-0 flex-1 truncate font-medium text-ink', t.done && 'text-ink-muted line-through decoration-ink/30')}>{t.title}</span>
                {t.priority === 3 && !t.done && <span className="rounded bg-highlight-soft px-1 text-[11px] font-semibold text-highlight-strong">High</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="mt-auto flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <label className="sr-only" htmlFor="todo-new">New task for today</label>
        <input id="todo-new" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Add a task" className="!h-10 min-w-0 flex-1" />
        <Button size="sm" type="submit" disabled={!title.trim()} aria-label="Add task"><Plus aria-hidden className="size-4" /></Button>
      </form>
    </Widget>
  );
}

// ── Health tracker: today's goals at a glance ──

export interface DashHealth { weightKg: number | null; weighedAt: string | null; bmi: number | null; weekWaterMl: Array<{ date: string; ml: number | null }> }

export function HealthWidget({ date, water, steps, checklist, food, health, className }: {
  date: string; water: DashWater; steps: DashSteps; checklist: DashCheck[]; food: DashFood; health: DashHealth; className?: string;
}) {
  const saver = useTodaySaver();
  const ml = saver.water(date, water.consumedMl);
  const doneCount = checklist.filter((h) => saver.habit(date, h.id, { done: h.done }).done).length;
  const kcal = food.totals?.calories ?? null;
  const rows: Array<{ label: string; value: string; pct: number | null; color: string }> = [
    !water.hasData && ml === 0
      ? { label: 'Water', value: 'No data yet', pct: null, color: 'bg-[#3b82f6]' }
      : { label: 'Water', value: water.targetMl ? `${litres(ml)} of ${litres(water.targetMl)}` : litres(ml), pct: water.targetMl ? (ml / water.targetMl) * 100 : null, color: 'bg-[#3b82f6]' },
    { label: 'Steps', value: steps.today === null ? 'No data yet' : `${steps.today.toLocaleString('en-IN')}${steps.target ? ` of ${steps.target.toLocaleString('en-IN')}` : ''}`, pct: steps.today !== null && steps.target ? (steps.today / steps.target) * 100 : null, color: 'bg-fitness-strong' },
    { label: 'Activities', value: checklist.length ? `${doneCount} of ${checklist.length}` : 'None today', pct: checklist.length ? (doneCount / checklist.length) * 100 : null, color: 'bg-health-strong' },
    { label: 'Food', value: kcal === null ? 'No data yet' : `${Math.round(kcal)}${food.calorieTarget ? ` of ${food.calorieTarget}` : ''} kcal`, pct: kcal !== null && food.calorieTarget ? (kcal / food.calorieTarget) * 100 : null, color: 'bg-highlight-strong' },
  ];
  const met = rows.filter((r) => r.pct !== null && r.pct >= 100 && r.label !== 'Food').length;
  return (
    <Widget to="/health" title="Health tracker" icon={<HeartPulse />} tone="bg-[#fce7f3] text-[#be185d]" className={className}
      aside={<span className="text-xs tabular-nums text-ink-muted">{met} of 3 goals met</span>}>
      <ul className="grid flex-1 content-start gap-2">
        {rows.map((r) => (
          <li key={r.label}>
            <p className="mb-1 flex justify-between gap-2 text-xs"><span className="font-semibold text-ink">{r.label}</span><span className="tabular-nums text-ink-muted">{r.value}</span></p>
            {r.pct === null ? <div aria-hidden className="h-2 rounded-full bg-white/70" /> : <Meter value={r.pct} color={r.color} label={`${r.label}: ${r.value}`} />}
          </li>
        ))}
      </ul>
      <p className="mt-3 flex flex-wrap gap-x-3 text-xs text-ink-muted">
        {health.weightKg !== null ? <span>Weight <b className="text-ink">{health.weightKg} kg</b>{health.weighedAt ? ` · ${DateTime.fromISO(health.weighedAt).toFormat('d LLL')}` : ''}</span> : <span>No weight logged yet</span>}
        {health.bmi !== null && <span>BMI <b className="text-ink">{health.bmi}</b></span>}
        <span>Calories are estimates</span>
      </p>
    </Widget>
  );
}
