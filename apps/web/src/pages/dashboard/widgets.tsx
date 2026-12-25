import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { DateTime } from 'luxon';
import {
  Apple, BookOpen, Check, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, CalendarClock, Droplets, Footprints, HeartPulse, ListChecks, ListTodo, Minus, Moon, Pencil, Plus, Route, Sun, Wind,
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
      <div className="mb-2 flex min-h-7 items-center gap-2">
        <span aria-hidden className={cx('grid size-7 shrink-0 place-items-center rounded-lg [&>svg]:size-4', tone)}>{icon}</span>
        <h2 className="truncate text-sm font-semibold text-ink">{to ? <Link to={to} className="hover:underline">{title}</Link> : title}</h2>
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

/** A progress ring (SVG stroke; animates the dash offset only). `pct` null = no data, track only. */
export function Ring({ pct, color, size = 76, stroke = 8, label, decorative, children }: { pct: number | null; color: string; size?: number; stroke?: number; label: string; decorative?: boolean; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = pct === null ? 0 : Math.max(0, Math.min(100, pct));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}
      {...(decorative ? { 'aria-hidden': true } : { role: 'meter', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(v) })}>
      <svg aria-hidden width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth={stroke} />
        {pct !== null && v > 0 && (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
            strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} className="ring-progress" />
        )}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center leading-tight">{children}</div>
    </div>
  );
}

// ── Water ──

export interface DashWater { hasData: boolean; consumedMl: number; targetMl: number | null; glassMl: number }
const litres = (ml: number) => `${(ml / 1000).toFixed(2).replace(/\.?0+$/, '')} L`;

/** A drinking glass that fills (with a gentle wave) at once on each tap; saved in one batch after you stop tapping. */
const GLASS = 'M8 6 H82 L73 112 Q72 120 64 120 H26 Q18 120 17 112 Z';
const WAVE = 'M0 6 q11.25 -6 22.5 0 q11.25 6 22.5 0 q11.25 -6 22.5 0 q11.25 6 22.5 0 q11.25 -6 22.5 0 q11.25 6 22.5 0 q11.25 -6 22.5 0 q11.25 6 22.5 0 L180 160 L0 160 Z';
function WaterGlass({ pct }: { pct: number }) {
  // The glass interior runs from y=6 (top) to y=120 (bottom); the water surface sits at 120 - pct * 108.
  const y = 120 - Math.min(1, pct) * 108 - 6;
  return (
    <svg aria-hidden viewBox="0 0 90 124" className="h-28 w-auto shrink-0 drop-shadow-sm">
      <defs>
        <clipPath id="glass-clip"><path d={GLASS} /></clipPath>
        <linearGradient id="water-grad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#60a5fa" /><stop offset="1" stopColor="#1d4ed8" /></linearGradient>
      </defs>
      <path d={GLASS} fill="rgba(255,255,255,0.55)" />
      <g clipPath="url(#glass-clip)">
        <g className="water-level" style={{ transform: `translateY(${pct > 0 ? y : 130}px)` }}>
          <path d={WAVE} fill="#93c5fd" opacity="0.7" className="water-wave water-wave-back" />
          <path d={WAVE} fill="url(#water-grad)" className="water-wave" transform="translate(0 3)" />
        </g>
      </g>
      <path d={GLASS} fill="none" stroke="rgba(255,255,255,0.95)" strokeWidth="3" strokeLinejoin="round" />
      <path d="M16 14 L24 104" stroke="rgba(255,255,255,0.8)" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function WaterWidget({ date, water }: { date: string; water: DashWater }) {
  const saver = useTodaySaver();
  const ml = saver.water(date, water.consumedMl);
  const target = water.targetMl;
  const goal = target ?? water.glassMl * 8;
  const pct = ml / goal;
  const glasses = Math.round((ml / water.glassMl) * 10) / 10;
  const change = (by: number) => saver.setWater(date, water.consumedMl, Math.max(0, ml + by));
  return (
    <Widget title="Water" icon={<Droplets />} tone="bg-[#dbeafe] text-[#1d4ed8]" to="/health?tab=water"
      aside={target && ml >= target ? <span className="rounded-full bg-health-soft px-2 py-0.5 text-xs font-semibold text-health-strong">Goal reached</span> : undefined}>
      <div className="flex flex-1 items-center justify-center gap-3">
        <button type="button" onClick={() => change(-water.glassMl)} disabled={ml === 0} aria-label={`Remove a glass (${water.glassMl} ml)`}
          className="grid size-10 shrink-0 place-items-center rounded-full border border-white/80 bg-white/70 text-ink shadow-sm transition-transform active:scale-95 disabled:opacity-40">
          <Minus aria-hidden className="size-5" />
        </button>
        <div className="flex items-center gap-3" role="meter" aria-label="Water today" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={ml} aria-valuetext={`${litres(ml)} of ${litres(goal)}`}>
          <WaterGlass pct={pct} />
          <p aria-live="polite" className="min-w-0">
            <span className="block text-2xl font-extrabold tabular-nums text-ink">{litres(ml)}</span>
            <span className="block text-xs text-ink-muted">{target ? `of ${litres(target)}` : 'no goal set'}</span>
            <span className="block text-xs text-ink-muted">{glasses} {glasses === 1 ? 'glass' : 'glasses'}</span>
          </p>
        </div>
        <button type="button" onClick={() => change(water.glassMl)} aria-label={`Add a glass (${water.glassMl} ml)`}
          className="grid size-10 shrink-0 place-items-center rounded-full bg-[#2563eb] text-white shadow-md transition-transform active:scale-95">
          <Plus aria-hidden className="size-5" />
        </button>
      </div>
      <p className="mt-1 text-xs text-ink-muted">{water.glassMl} ml a glass{target ? '' : ' · set a daily goal in Settings'}</p>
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
        <ul className="scroll-thin grid max-h-[162px] grid-cols-2 content-start gap-1.5 overflow-y-auto pr-1">
          {shown.map((h) => (
            <li key={h.id}>
              <button type="button" role="checkbox" aria-checked={h.done} title={h.name}
                onClick={() => saver.setHabit(date, h.id, { done: items.find((x) => x.id === h.id)!.done }, { done: !h.done })}
                className={cx('flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-xs transition-colors', h.done ? 'bg-health-soft/90' : 'bg-white/60 hover:bg-white/90')}>
                <span aria-hidden className={cx('grid size-4 shrink-0 place-items-center rounded border-2 transition-colors', h.done ? 'border-health-strong bg-health-strong text-white' : 'border-ink-faint bg-white')}>
                  {h.done && <Check className="size-3" strokeWidth={3} />}
                </span>
                <span className={cx('min-w-0 flex-1 truncate font-medium text-ink', h.done && 'text-ink-muted line-through decoration-ink/30')}>{h.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {missing.length > 0 && (
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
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

/** Every food item today, one row each: time, name, kcal (estimated). */
function FoodItemRows({ food, timeZone, className }: { food: DashFood; timeZone: string; className?: string }) {
  const rows = food.slots.flatMap((s) => s.items.map((it) => ({ ...it, slot: s.slot, planned: s.planned, time: s.time })));
  return (
    <ul className={cx('space-y-1', className)}>
      {rows.map((r) => (
        <li key={r.id} className="flex items-center gap-2 rounded-lg bg-white/55 px-2 py-1 text-xs">
          <span className="w-10 shrink-0 font-semibold tabular-nums text-ink-muted" title={SLOT_LABEL[r.slot]}>{r.time ? DateTime.fromISO(r.time).setZone(timeZone).toFormat('HH:mm') : '–'}</span>
          <span className="min-w-0 flex-1 truncate font-medium text-ink" title={`${SLOT_LABEL[r.slot]}: ${r.name}`}>{r.name}</span>
          {r.planned && <span title="From your meal plan" className="size-1.5 shrink-0 rounded-full bg-productivity-strong"><span className="sr-only">Planned</span></span>}
          <span className="shrink-0 tabular-nums text-ink-muted">{Math.round(r.calories)} kcal</span>
        </li>
      ))}
    </ul>
  );
}

export function FoodWidget({ food, timeZone, className }: { food: DashFood; timeZone: string; className?: string }) {
  return (
    <Widget to="/nutrition" title="Food today" info="Calories are estimated" icon={<Apple />} tone="bg-highlight-soft text-highlight-strong" className={className}
      aside={food.totals ? <span className="text-xs tabular-nums text-ink-muted"><span className="font-bold text-ink">{Math.round(food.totals.calories)}</span>{food.calorieTarget ? `/${food.calorieTarget}` : ''} kcal</span> : undefined}>
      {food.slots.length === 0 ? (
        <div className="flex flex-1 flex-col items-start gap-2">
          <NoData hint="Log what you eat or plan the day with Gemini." />
          <Link to="/nutrition" className="mt-auto inline-flex h-10 items-center rounded-xl bg-highlight-soft/80 px-3 font-semibold text-ink hover:bg-highlight-soft">Add food</Link>
        </div>
      ) : (
        <>
          <FoodItemRows food={food} timeZone={timeZone} className="scroll-thin max-h-[180px] overflow-y-auto pr-1" />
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
      <div aria-hidden className="flex h-9 items-end gap-1">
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

const polar = (cx: number, cy: number, r: number, minutes: number) => {
  const a = (minutes / 1440) * 2 * Math.PI - Math.PI / 2;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
};
function arc(cx: number, cy: number, r: number, from: number, to: number) {
  const [x1, y1] = polar(cx, cy, r, from);
  const [x2, y2] = polar(cx, cy, r, Math.max(from + 6, to));
  return `M${x1.toFixed(2)} ${y1.toFixed(2)} A${r} ${r} 0 ${to - from > 720 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

/** Midnight at the top, noon at the bottom; each walk is a green arc from its start to its end. */
function WalkClock({ sessions, timeZone, totalMin, totalKm }: { sessions: DashWalking['sessions']; timeZone: string; totalMin: number; totalKm: number }) {
  const S = 132, C = S / 2, R = 54;
  const now = DateTime.now().setZone(timeZone);
  const nowMin = now.hour * 60 + now.minute;
  const [hx1, hy1] = polar(C, C, R - 13, nowMin);
  const [hx2, hy2] = polar(C, C, R + 8, nowMin);
  const desc = sessions.length === 0 ? 'No walks today' : sessions.map((s) => {
    const t = DateTime.fromISO(s.start).setZone(timeZone);
    return `${t.toFormat('HH:mm')} for ${s.durationMin} minutes`;
  }).join(', ');
  return (
    <svg viewBox={`0 0 ${S} ${S}`} className="size-[132px] shrink-0" role="img" aria-label={`Walking clock, 24 hours: ${desc}`}>
      <circle cx={C} cy={C} r={R + 9} fill="rgba(255,255,255,0.65)" />
      <circle cx={C} cy={C} r={R} fill="none" stroke="rgba(15,23,42,0.08)" strokeWidth={10} />
      {Array.from({ length: 24 }, (_, h) => {
        const [x1, y1] = polar(C, C, R + 7, h * 60);
        const [x2, y2] = polar(C, C, R + (h % 6 === 0 ? 3 : 5), h * 60);
        return <line key={h} x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgba(15,23,42,0.35)" strokeWidth={h % 6 === 0 ? 1.6 : 0.8} />;
      })}
      {[[0, '0'], [360, '6'], [720, '12'], [1080, '18']].map(([m, t]) => {
        const [x, y] = polar(C, C, R - 15, m as number);
        return <text key={t} x={x} y={y + 3} textAnchor="middle" fontSize="8" fill="rgba(15,23,42,0.45)">{t}</text>;
      })}
      {sessions.map((s) => {
        const t = DateTime.fromISO(s.start).setZone(timeZone);
        const from = t.hour * 60 + t.minute;
        return <path key={s.id} d={arc(C, C, R, from, Math.min(1439, from + s.durationMin))} fill="none" stroke="#059669" strokeWidth={10} strokeLinecap="round" />;
      })}
      {/* Now: a short hand across the ring, so it never covers the total in the middle. */}
      <line x1={hx1} y1={hy1} x2={hx2} y2={hy2} stroke="#dc2626" strokeWidth={2} strokeLinecap="round" />
      <text x={C} y={C - 6} textAnchor="middle" fontSize="17" fontWeight="800" fill="#0f172a">{sessions.length ? totalMin : '–'}</text>
      <text x={C} y={C + 8} textAnchor="middle" fontSize="8" fill="rgba(15,23,42,0.6)">{sessions.length ? 'min walked' : 'no walks yet'}</text>
      {totalKm > 0 && <text x={C} y={C + 19} textAnchor="middle" fontSize="8" fill="rgba(15,23,42,0.6)">{Math.round(totalKm * 10) / 10} km</text>}
    </svg>
  );
}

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
      <div className="flex flex-1 items-center gap-3">
        <WalkClock sessions={walking.sessions} timeZone={timeZone} totalMin={totalMin} totalKm={totalKm} />
        <ul className="scroll-thin max-h-[132px] min-w-0 flex-1 space-y-1 overflow-y-auto text-xs text-ink-muted">
          {walking.sessions.length === 0 && <li>No walks logged today.</li>}
          {walking.sessions.map((s) => {
            const t = DateTime.fromISO(s.start).setZone(timeZone);
            return (
              <li key={s.id} className="rounded-lg bg-white/60 px-2 py-1">
                <span className="font-semibold tabular-nums text-ink">{t.toFormat('HH:mm')}–{t.plus({ minutes: s.durationMin }).toFormat('HH:mm')}</span>
                <span className="block">{ACTIVITY_LABEL[s.type] ?? 'Activity'} {s.durationMin} min{s.distanceKm ? ` · ${s.distanceKm} km` : ''}</span>
              </li>
            );
          })}
        </ul>
      </div>
      {open ? (
        <form className="mt-2 flex flex-wrap items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); void log(); }}>
          <label className="flex items-center gap-1"><span className="sr-only">Minutes</span><input type="number" inputMode="numeric" min={1} max={1440} value={mins} onChange={(e) => setMins(e.target.value)} className="!h-10 !w-16 text-right" />min</label>
          <label className="flex items-center gap-1"><span className="sr-only">Distance in km</span><input type="number" inputMode="decimal" min={0} max={300} step="0.1" value={km} onChange={(e) => setKm(e.target.value)} placeholder="km" className="!h-10 !w-16 text-right" /></label>
          <Button size="sm" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
          <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
        </form>
      ) : (
        <Button size="sm" variant="ghost" className="mt-1 self-start" onClick={() => setOpen(true)}><Plus aria-hidden className="size-4" />Log a walk</Button>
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
        <ul className="scroll-thin mb-2 max-h-[162px] space-y-1.5 overflow-y-auto pr-1">
          {tasks.map((t) => (
            <li key={t.id}>
              <button type="button" role="checkbox" aria-checked={t.done} disabled={t.id.startsWith('new-')} onClick={() => void toggle(t)}
                className={cx('flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-xs transition-colors', t.done ? 'bg-productivity-soft/80' : 'bg-white/60 hover:bg-white/90')}>
                <span aria-hidden className={cx('grid size-4 shrink-0 place-items-center rounded-full border-2 transition-colors', t.done ? 'border-productivity-strong bg-productivity-strong text-white' : 'border-ink-faint bg-white')}>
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

/** Label / value pairs for the detail cards. */
function Facts({ rows }: { rows: Array<[string, string]> }) {
  return (
    <dl className="grid grid-cols-2 gap-1.5">
      {rows.map(([k, v]) => <div key={k} className="rounded-lg bg-slate-50 px-2 py-1.5"><dt className="text-[11px] text-ink-muted">{k}</dt><dd className="text-sm font-semibold tabular-nums text-ink">{v}</dd></div>)}
    </dl>
  );
}

/** One horizontal bar per day, the value written beside it; empty days say "No data". */
function DayBars({ title, rows, color, target }: { title: string; rows: Array<{ label: string; value: number | null; text: (v: number) => string }>; color: string; target: number | null }) {
  const max = Math.max(1, target ?? 0, ...rows.map((r) => r.value ?? 0));
  return (
    <div className="mt-2.5">
      <h3 className="mb-1 text-xs font-semibold text-ink">{title}</h3>
      <ul className="space-y-0.5">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-2 text-xs">
            <span className="w-12 shrink-0 text-[11px] text-ink-muted">{r.label}</span>
            <span aria-hidden className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><span className={cx('block h-full origin-left rounded-full', color)} style={{ transform: `scaleX(${r.value ? r.value / max : 0})` }} /></span>
            <span className="w-16 shrink-0 text-right text-[11px] tabular-nums text-ink">{r.value === null ? 'No data' : r.text(r.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * A small card that springs out of the ring it belongs to (above it, or below when there is no room), with a
 * pointer at the ring. Mouse: opens on hover and stays while the pointer is on the ring or the card. Keyboard:
 * opens on focus. Touch: tap the ring; tap elsewhere or Esc closes. Transform and opacity only.
 */
function RingCard(props: { anchor: HTMLElement | null; open: boolean; id: string; title: string; onKeep: () => void; onLeave: () => void; onClose: () => void; children: ReactNode }) {
  // Mounted fresh on each open, so it always starts from its closed pose and springs out.
  return props.open && props.anchor ? <RingCardBody {...props} key={props.title} anchor={props.anchor} /> : null;
}

function RingCardBody({ anchor, id, title, onKeep, onLeave, onClose, children }: {
  anchor: HTMLElement; id: string; title: string; onKeep: () => void; onLeave: () => void; onClose: () => void; children: ReactNode;
}) {
  const card = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; arrow: number; below: boolean } | null>(null);
  const [shown, setShown] = useState(false);
  useLayoutEffect(() => {
    const place = () => {
      const a = anchor.getBoundingClientRect();
      const w = card.current?.offsetWidth ?? 280;
      const h = card.current?.offsetHeight ?? 240;
      const below = a.top - h - 12 < 8;
      const left = Math.min(Math.max(8, a.left + a.width / 2 - w / 2), window.innerWidth - w - 8);
      setPos({ top: below ? a.bottom + 10 : a.top - h - 10, left, arrow: a.left + a.width / 2 - left, below });
    };
    place();
    const raf = requestAnimationFrame(() => { place(); setShown(true); });
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [anchor]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const outside = (e: PointerEvent) => { const t = e.target as Node; if (!card.current?.contains(t) && !anchor.contains(t)) onClose(); };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', outside);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('pointerdown', outside); };
  }, [anchor, onClose]);
  return createPortal(
    <div ref={card} id={id} role="tooltip" onPointerEnter={onKeep} onPointerLeave={onLeave}
      data-state={shown && pos ? 'open' : 'closed'} data-side={pos?.below ? 'bottom' : 'top'}
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, ['--arrow' as string]: `${pos?.arrow ?? 140}px` }}
      className="ring-card fixed z-[60] w-[min(18rem,calc(100vw-16px))] rounded-2xl border border-slate-200 bg-white p-3 text-ink shadow-xl">
      <span aria-hidden className="ring-card-arrow" />
      <p className="mb-2 flex items-baseline justify-between gap-2"><span className="text-sm font-semibold">{title}</span><span className="text-[11px] text-ink-muted">Today</span></p>
      <div className="scroll-thin max-h-72 overflow-y-auto">{children}</div>
    </div>,
    document.body,
  );
}

export function HealthWidget({ date, water, steps, checklist, food, health, timeZone, className }: {
  date: string; water: DashWater; steps: DashSteps; checklist: DashCheck[]; food: DashFood; health: DashHealth; timeZone: string; className?: string;
}) {
  const saver = useTodaySaver();
  const ml = saver.water(date, water.consumedMl);
  const doneCount = checklist.filter((h) => saver.habit(date, h.id, { done: h.done }).done).length;
  const kcal = food.totals?.calories ?? null;
  const noWater = !water.hasData && ml === 0;
  const rings: Array<{ label: string; pct: number | null; centre: string; sub: string; color: string }> = [
    {
      label: 'Water', color: '#3b82f6',
      pct: noWater || !water.targetMl ? null : (ml / water.targetMl) * 100,
      centre: noWater ? '–' : water.targetMl ? `${Math.round((ml / water.targetMl) * 100)}%` : litres(ml),
      sub: noWater ? 'No data yet' : water.targetMl ? `${litres(ml)} of ${litres(water.targetMl)}` : litres(ml),
    },
    {
      label: 'Steps', color: '#6366f1',
      pct: steps.today !== null && steps.target ? (steps.today / steps.target) * 100 : null,
      centre: steps.today === null ? '–' : steps.target ? `${Math.round((steps.today / steps.target) * 100)}%` : steps.today.toLocaleString('en-IN'),
      sub: steps.today === null ? 'No data yet' : `${steps.today.toLocaleString('en-IN')}${steps.target ? ` of ${steps.target.toLocaleString('en-IN')}` : ' steps'}`,
    },
    {
      label: 'Activities', color: '#059669',
      pct: checklist.length ? (doneCount / checklist.length) * 100 : null,
      centre: checklist.length ? `${doneCount}/${checklist.length}` : '–',
      sub: checklist.length ? `${doneCount} of ${checklist.length} done` : 'None today',
    },
    {
      label: 'Food', color: '#d97706',
      pct: kcal !== null && food.calorieTarget ? (kcal / food.calorieTarget) * 100 : null,
      centre: kcal === null ? '–' : food.calorieTarget ? `${Math.round((kcal / food.calorieTarget) * 100)}%` : `${Math.round(kcal)}`,
      sub: kcal === null ? 'No data yet' : `${Math.round(kcal)}${food.calorieTarget ? ` of ${food.calorieTarget}` : ''} kcal`,
    },
  ];
  const met = rings.filter((r) => r.pct !== null && r.pct >= 100 && r.label !== 'Food').length;
  const [open, setOpen] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const cardId = useId();
  const timer = useRef<number | undefined>(undefined);
  const lastPointer = useRef<string>('mouse');
  const show = (label: string, el: HTMLElement, delay = 0) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { setAnchor(el); setOpen(label); }, delay);
  };
  const hide = (delay = 0) => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setOpen(null), delay); };
  const keep = () => window.clearTimeout(timer.current);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const day = (d: string) => (d === date ? 'Today' : DateTime.fromISO(d).toFormat('ccc d'));
  const detail = (label: string): ReactNode => {
    if (label === 'Water') return (
      <>
        <Facts rows={[['Today', noWater ? 'No data yet' : litres(ml)], ['Daily goal', water.targetMl ? litres(water.targetMl) : 'Not set'], ['Glasses', noWater ? '–' : `${Math.round((ml / water.glassMl) * 10) / 10} of ${water.glassMl} ml`], ['Left to drink', water.targetMl && !noWater ? litres(Math.max(0, water.targetMl - ml)) : '–']]} />
        <DayBars title="Last 7 days" color="bg-[#3b82f6]" target={water.targetMl} rows={health.weekWaterMl.map((d) => ({ label: day(d.date), value: d.date === date && !noWater ? ml : d.ml, text: (v) => litres(v) }))} />
      </>
    );
    if (label === 'Steps') return (
      <>
        <Facts rows={[['Today', steps.today === null ? 'No data yet' : `${steps.today.toLocaleString('en-IN')} steps`], ['Daily goal', steps.target ? steps.target.toLocaleString('en-IN') : 'Not set'], ['Distance', steps.km === null ? '–' : `${steps.km} km`], ['Active energy', steps.kcal === null ? '–' : `${Math.round(steps.kcal)} kcal`], ['Active minutes', steps.activeMinutes === null ? '–' : `${steps.activeMinutes} min`]]} />
        <DayBars title="Last 7 days" color="bg-[#6366f1]" target={steps.target} rows={steps.week.map((d) => ({ label: day(d.date), value: d.steps, text: (v) => v.toLocaleString('en-IN') }))} />
      </>
    );
    if (label === 'Activities') {
      const shown = checklist.map((h) => ({ ...h, done: saver.habit(date, h.id, { done: h.done }).done }));
      if (!shown.length) return <p className="text-sm text-ink-muted">No activities scheduled today. Add them on the Activities card.</p>;
      return (
        <>
          <Facts rows={[['Done', `${doneCount} of ${shown.length}`], ['Left', String(shown.length - doneCount)]]} />
          <ul className="mt-3 grid gap-1 sm:grid-cols-2">
            {shown.map((h) => (
              <li key={h.id} className={cx('flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm', h.done ? 'bg-health-soft/80 text-ink-muted line-through decoration-ink/30' : 'bg-white/70 text-ink')}>
                <span aria-hidden className={cx('grid size-4 shrink-0 place-items-center rounded border-2', h.done ? 'border-health-strong bg-health-strong text-white' : 'border-ink-faint')}>{h.done && <Check className="size-3" strokeWidth={3} />}</span>
                <span className="min-w-0 truncate">{h.name}</span><span className="sr-only">{h.done ? ' (done)' : ' (not done)'}</span>
              </li>
            ))}
          </ul>
        </>
      );
    }
    return (
      <>
        <Facts rows={[['Eaten', kcal === null ? 'No data yet' : `${Math.round(kcal)} kcal`], ['Daily target', food.calorieTarget ? `${food.calorieTarget} kcal` : 'Not set'], ['Protein', food.totals ? `${Math.round(food.totals.proteinG)} g` : '–']]} />
        {food.slots.length > 0 && <FoodItemRows food={food} timeZone={timeZone} className="mt-3" />}
        <p className="mt-2 text-xs text-ink-muted">Calories are estimates.</p>
      </>
    );
  };
  return (
    <Widget to="/health" title="Health tracker" icon={<HeartPulse />} tone="bg-[#fce7f3] text-[#be185d]" className={className}
      aside={<span className="text-xs tabular-nums text-ink-muted">{met} of 3 goals met</span>}>
      <ul className="grid flex-1 grid-cols-2 content-center gap-3 sm:grid-cols-4">
        {rings.map((r) => (
          <li key={r.label}>
            <button type="button" aria-expanded={open === r.label} aria-describedby={open === r.label ? cardId : undefined}
              onPointerDown={(e) => { lastPointer.current = e.pointerType; }}
              onPointerEnter={(e) => { if (e.pointerType === 'mouse') show(r.label, e.currentTarget, 120); }}
              onPointerLeave={(e) => { if (e.pointerType === 'mouse') hide(180); }}
              onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) show(r.label, e.currentTarget); }}
              onBlur={() => hide(120)}
              onClick={(e) => { if (lastPointer.current !== 'mouse') { if (open === r.label) setOpen(null); else show(r.label, e.currentTarget); } }}
              className="flex w-full flex-col items-center rounded-xl py-1 text-center transition-[background-color,transform] hover:bg-white/50 active:scale-95">
              {/* The button's name is its visible text (label, then value); the ring itself is decoration here. */}
              <Ring pct={r.pct} color={r.color} label="" decorative>
                <span aria-hidden className="text-sm font-extrabold tabular-nums text-ink">{r.centre}</span>
              </Ring>
              <span className="mt-1 text-xs font-semibold text-ink">{r.label}</span>
              <span className="text-[11px] tabular-nums text-ink-muted">{r.sub}</span>
              <span className="sr-only">, show details</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-2 flex flex-wrap gap-x-3 text-xs text-ink-muted">
        {health.weightKg !== null ? <span>Weight <b className="text-ink">{health.weightKg} kg</b>{health.weighedAt ? ` · ${DateTime.fromISO(health.weighedAt).toFormat('d LLL')}` : ''}</span> : <span>No weight logged yet</span>}
        {health.bmi !== null && <span>BMI <b className="text-ink">{health.bmi}</b></span>}
        <span>Calories are estimates</span>
      </p>
      <RingCard anchor={anchor} open={open !== null} id={cardId} title={open ?? ''} onKeep={keep} onLeave={() => hide(180)} onClose={() => setOpen(null)}>
        {open && detail(open)}
      </RingCard>
    </Widget>
  );
}

// ── Timetable: today's calendar events, classes and important dates ──

export interface DashTimetableItem { key: string; kind: 'event' | 'class' | 'important'; title: string; start: string; end: string; allDay: boolean; location: string | null }

export function TimetableWidget({ items, timeZone, className }: { items: DashTimetableItem[]; timeZone: string; className?: string }) {
  const now = DateTime.now();
  const timed = items.filter((i) => !i.allDay);
  const allDay = items.filter((i) => i.allDay);
  const next = timed.find((i) => DateTime.fromISO(i.end) > now);
  return (
    <Widget to="/calendar" title="Timetable" icon={<CalendarClock />} tone="bg-[#ede9fe] text-[#6d28d9]" className={className}
      aside={items.length > 0 ? <span className="text-xs tabular-nums text-ink-muted">{items.length} today</span> : undefined}>
      {items.length === 0 ? <NoData hint="Nothing on your calendar today. Add events or classes in Calendar." /> : (
        <ol className="scroll-thin max-h-[210px] space-y-1.5 overflow-y-auto pr-1">
          {allDay.map((e) => (
            <li key={e.key} className="flex items-center gap-2 rounded-lg bg-[#ede9fe]/70 px-2.5 py-1.5 text-xs">
              <span className="w-24 shrink-0 font-semibold text-[#6d28d9]">All day</span>
              <span className="min-w-0 flex-1 truncate font-medium text-ink" title={e.title}>{e.title}</span>
            </li>
          ))}
          {timed.map((e) => {
            const s = DateTime.fromISO(e.start).setZone(timeZone);
            const en = DateTime.fromISO(e.end).setZone(timeZone);
            const past = en <= now;
            const live = s <= now && now < en;
            return (
              <li key={e.key} className={cx('flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs', live ? 'bg-[#ddd6fe] ring-1 ring-[#7c3aed]/40' : 'bg-white/60', past && 'opacity-55')}>
                <span className="w-24 shrink-0 font-semibold tabular-nums text-ink">{s.toFormat('HH:mm')}–{en.toFormat('HH:mm')}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-ink" title={e.title}>{e.title}</span>
                  {e.location && <span className="block truncate text-ink-muted">{e.location}</span>}
                </span>
                {live ? <span className="shrink-0 rounded-full bg-[#7c3aed] px-1.5 text-[10px] font-semibold text-white">Now</span>
                  : e === next ? <span className="shrink-0 text-[10px] font-semibold text-[#6d28d9]">Next</span>
                  : e.kind === 'class' ? <span className="shrink-0 text-[10px] text-ink-muted">Class</span> : null}
              </li>
            );
          })}
        </ol>
      )}
    </Widget>
  );
}

// ── Streak: days in a row with at least one activity done — a living flame and the count ──

export interface DashStreak {
  before: number; longest: number; todayDone: boolean;
  last7: Array<{ date: string; done: boolean }>;
  activities: Array<{ id: string; name: string; before: number; longest: number; dueToday: boolean }>;
}

/** A flame drawn in SVG. Lit: it flickers (transform only), glows and sends up embers. Out: grey and still. */
function Flame({ lit, size = 64, burst = 0 }: { lit: boolean; size?: number; burst?: number }) {
  return (
    <svg key={burst} aria-hidden viewBox="0 0 64 80" width={size} height={size * 1.25} className={cx('shrink-0 overflow-visible', lit && burst > 0 && 'flame-burst')}>
      <defs>
        <linearGradient id="flame-out" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor={lit ? '#dc2626' : '#94a3b8'} /><stop offset="0.6" stopColor={lit ? '#f97316' : '#cbd5e1'} /><stop offset="1" stopColor={lit ? '#fb923c' : '#e2e8f0'} /></linearGradient>
        <linearGradient id="flame-in" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor={lit ? '#f59e0b' : '#e2e8f0'} /><stop offset="1" stopColor={lit ? '#fde68a' : '#f8fafc'} /></linearGradient>
        <radialGradient id="flame-glow"><stop offset="0" stopColor="#fb923c" stopOpacity="0.55" /><stop offset="1" stopColor="#fb923c" stopOpacity="0" /></radialGradient>
      </defs>
      {lit && <ellipse cx="32" cy="56" rx="30" ry="24" fill="url(#flame-glow)" className="flame-glow" />}
      <g className={lit ? 'flame-outer' : undefined}>
        <path d="M32 4 C36 18 52 26 52 48 C52 64 43 74 32 74 C21 74 12 64 12 48 C12 36 19 30 22 22 C24 30 27 33 30 34 C28 22 30 12 32 4 Z" fill="url(#flame-out)" />
      </g>
      <g className={lit ? 'flame-inner' : undefined}>
        <path d="M32 34 C35 42 42 47 42 57 C42 66 37 71 32 71 C27 71 22 66 22 57 C22 51 25 48 27 44 C28 49 30 50 31 50 C30 44 30 39 32 34 Z" fill="url(#flame-in)" />
      </g>
      {lit && [0, 1, 2].map((i) => <circle key={i} cx={24 + i * 8} cy="20" r="1.6" fill="#fdba74" className="flame-ember" style={{ animationDelay: `${i * 0.7}s` }} />)}
    </svg>
  );
}


/** Just the flame and the day count (for the dashboard header). Today counts the moment you tick something. */
export function StreakBadge({ date, streak, checklist, reading }: { date: string; streak: DashStreak; checklist: DashCheck[]; reading: DashReading | null }) {
  const saver = useTodaySaver();
  const today = checklist.some((h) => saver.habit(date, h.id, { done: h.done }).done)
    || (reading ? saver.habit(date, reading.id, { count: reading.pages }).count >= reading.target : false);
  const current = streak.before + (today ? 1 : 0);
  const best = Math.max(streak.longest, current);
  const text = `${current} ${current === 1 ? 'day' : 'days'} in a row${best > current ? `, best ${best}` : ''}${today ? '' : '. Tick one activity today to keep it'}`;
  return (
    <Link to="/habits" title={text} aria-label={`Streak: ${text}`} className="group flex items-end gap-0.5 rounded-xl px-1 hover:bg-white/40">
      <Flame lit={current > 0} size={30} burst={today ? 1 : 0} />
      <span aria-live="polite" className={cx('pb-0.5 text-3xl font-extrabold tabular-nums tracking-tight', current > 0 ? 'text-[#c2410c]' : 'text-ink-faint')}>{current}</span>
    </Link>
  );
}
