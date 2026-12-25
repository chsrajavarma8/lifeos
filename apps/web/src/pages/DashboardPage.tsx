import { Link } from 'react-router';
import { DateTime } from 'luxon';
import { Apple, CalendarClock, CalendarDays, CheckCircle2, Circle, Dumbbell, Gauge, ListTodo, MapPin } from 'lucide-react';
import { greetingPart, todayLocal, yearProgress, type WeekStart } from '@lifeos/shared';
import { en } from '../i18n/en';
import { useMe } from '../lib/auth';
import { useNow } from '../lib/useNow';
import { useApi } from '../lib/queries';
import { BLOCK_STYLE, CATEGORY_STYLE } from '../lib/calendarStyle';
import { Badge, ErrorState, Loading, Ring, cx } from '../components/ui';
import { Reveal } from '../components/motion/Reveal';
import type { Preferences, Source } from '../lib/types';
import { HeatmapWidget, Meter, MoodWidget, MovesWidget, NoData, ReadingWidget, TodayHabitsWidget, WeatherWidget, Widget } from './dashboard/widgets';

interface Dash {
  date: string; timeZone: string;
  scores: { daily: number | null; health: number | null; productivity: number | null; habits: number | null; fitness: number | null };
  formulas: Record<'daily' | 'health' | 'productivity' | 'habits' | 'fitness', string>;
  agenda: Array<{ key: string; kind: 'event' | 'class' | 'block'; title: string; start: string; end: string; allDay: boolean; category: string; source: Source; location: string | null }>;
  tasks: { list: Array<{ id: string; title: string; status: string; topRank: number | null }>; total: number; done: number; upcoming: Array<{ id: string; title: string; date: string }> };
  water: { hasData: boolean; consumedMl: number; targetMl: number | null; percent: number | null; glassMl: number };
  activity: { steps: number | null; stepsTarget: number | null; activeMinutes: number | null; walkKm: number | null; activeEnergyKcal: number | null };
  mood: { mood: number | null; energy: number | null };
  reading: { id: string; name: string; target: number; today: number } | null;
  habits: Array<{ id: string; name: string; doneToday: boolean; current: number }>;
  workout: { state: 'none' | 'rest' | 'planned-done' | 'planned-not-done'; doneThisWeek: number; target: number | null };
  nutrition: { totals: { calories: number; proteinG: number } | null; calorieTarget: number | null };
  importantDates: Array<{ key: string; title: string; date: string }>;
  pendingProposals: number;
  hasDemo: boolean;
}

const MEAL_RE = /^(Breakfast|Lunch|Dinner|Snack) · /;

/** Today's planned meals (from an approved food plan on the calendar), calories eaten and the workout. */
function FoodTodayWidget({ agenda, nutrition, workoutText, workout, timeOf, delay }: {
  agenda: Dash['agenda']; nutrition: Dash['nutrition']; workoutText: string | null; workout: Dash['workout']; timeOf: (iso: string) => string; delay?: number;
}) {
  const meals = agenda.filter((a) => a.category === 'HEALTH' && MEAL_RE.test(a.title));
  const nowIso = new Date().toISOString();
  const next = meals.find((m) => m.end > nowIso);
  return (
    <Widget to="/nutrition?tab=ai" title="Food & workout" icon={<Apple className="size-4" />} tone="bg-highlight-soft text-highlight-strong" delay={delay} className="col-span-2 sm:col-span-1">
      {meals.length === 0 ? (
        <Link to="/nutrition?tab=ai" className="mb-3 block rounded-xl bg-highlight-soft/80 px-3 py-2 text-sm font-semibold text-ink hover:bg-highlight-soft">Plan today's meals with Gemini</Link>
      ) : (
        <ol className="mb-3 space-y-1 text-sm">
          {meals.map((m) => (
            <li key={m.key} className={cx('flex gap-2', m.end < nowIso && 'text-ink-muted line-through decoration-ink/30', next?.key === m.key && 'font-semibold')}>
              <span className="w-11 shrink-0 tabular-nums text-ink-muted">{timeOf(m.start)}</span>
              <span className="min-w-0 truncate">{m.title.replace(MEAL_RE, (x) => x.replace(' · ', ': '))}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="mt-auto space-y-2">
        {nutrition.totals ? (
          <p className="text-sm"><span className="font-extrabold tabular-nums">{Math.round(nutrition.totals.calories)}</span>{nutrition.calorieTarget ? <span className="text-ink-muted">/{nutrition.calorieTarget}</span> : null} <span className="text-ink-muted">kcal eaten · estimated</span></p>
        ) : <p className="text-sm text-ink-muted">No meals logged yet today</p>}
        {nutrition.totals && nutrition.calorieTarget && <Meter value={(nutrition.totals.calories / nutrition.calorieTarget) * 100} color="bg-highlight" label="Calories against target" />}
        <p className="flex items-center gap-2 text-sm"><Dumbbell aria-hidden className="size-4 text-fitness-strong" /><span className="font-semibold">{workoutText ?? 'No workout planned'}</span><span className="text-ink-muted">· {workout.doneThisWeek}{workout.target ? `/${workout.target}` : ''} this week</span></p>
      </div>
    </Widget>
  );
}

/** The year as weeks: one dot per week, filled when it's behind you, with the countdown to 2027. */
function WeeksWidget({ local, today }: { local: DateTime; today: string }) {
  const total = local.weeksInWeekYear;
  const week = local.weekNumber;
  const left = total - week;
  const y = yearProgress(today);
  return (
    <Widget title="Weeks" icon={<CalendarClock className="size-4" />} tone="bg-highlight-soft text-highlight-strong" delay={60} className="col-span-2 sm:col-span-1">
      <p className="leading-none">
        <span className="text-5xl font-extrabold tabular-nums tracking-tight text-ink">{week}</span>
        <span className="ml-1 text-lg font-semibold text-ink-muted">/ {total}</span>
      </p>
      <p className="mt-1 text-sm text-ink-muted">{left === 0 ? 'Last week of the year' : `${left} ${left === 1 ? 'week' : 'weeks'} left in ${local.weekYear}`}</p>
      <div className="mt-3 grid grid-cols-[repeat(18,minmax(0,1fr))] gap-[5px]" role="img" aria-label={`Week ${week} of ${total}`}>
        {Array.from({ length: total }, (_, i) => (
          <span key={i} aria-hidden className={cx('aspect-square rounded-full', i + 1 < week ? 'bg-productivity/80' : i + 1 === week ? 'bg-productivity-strong ring-2 ring-productivity/40' : 'bg-white/70')} />
        ))}
      </div>
      <p className="mt-3 text-sm font-semibold text-ink">
        {y.phase === 'before' ? `${y.daysUntilStart} ${y.daysUntilStart === 1 ? 'day' : 'days'} to 2027` : y.phase === 'during' ? `2027 is ${y.percent.toFixed(1)}% done` : '2027 complete'}
      </p>
    </Widget>
  );
}

/** Only the clock ticks every second; the rest of the dashboard updates once a minute. */
function LiveClock({ tz }: { tz: string }) {
  const local = DateTime.fromJSDate(useNow(1000)).setZone(tz);
  return (
    <p className="mt-3 text-5xl font-extrabold tabular-nums tracking-tight text-ink sm:text-6xl" aria-label={`Time ${local.toFormat('h:mm a')}`}>
      {local.toFormat('HH:mm')}<span className="text-2xl font-bold text-ink-faint sm:text-3xl">:{local.toFormat('ss')}</span>
    </p>
  );
}

export function DashboardPage() {
  const me = useMe();
  const now = useNow(30_000);
  const tz = me.data?.profile.timeZone ?? 'Asia/Kolkata';
  const local = DateTime.fromJSDate(now).setZone(tz);
  const today = todayLocal(tz, now);
  const name = me.data?.profile.name;
  const prefs = useApi<Preferences>('/api/settings/preferences');
  const ws: WeekStart = prefs.data?.weekStart === 1 ? 1 : 7;
  const dash = useApi<Dash>(`/api/dashboard?date=${today}`, { refetchInterval: 60_000 });
  const d = dash.data;
  const refresh = () => void dash.refetch();

  const greeting = (
    <Reveal as="section" aria-label="Greeting" className="glass relative col-span-2 flex min-w-0 flex-col justify-center overflow-hidden !rounded-[1.75rem] p-5 sm:p-6">
      <div aria-hidden className="pointer-events-none absolute -right-12 -top-20 size-64 rounded-full bg-productivity/25 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-24 left-10 size-56 rounded-full bg-health/25 blur-3xl" />
      <p className="text-sm font-medium text-ink-muted">{local.toFormat('cccc, d LLLL yyyy')}</p>
      <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">{en.dashboard.greeting[greetingPart(tz, now)]}{name ? `, ${name}` : ''}</h1>
      <LiveClock tz={tz} />
    </Reveal>
  );

  if (dash.isLoading) return <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{greeting}<div className="glass col-span-2 !rounded-[1.75rem] p-5"><Loading /></div></div>;
  if (!d) return <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{greeting}<div className="col-span-2"><ErrorState message={dash.error?.message} onRetry={refresh} /></div></div>;

  const timeOf = (iso: string) => DateTime.fromISO(iso).setZone(tz).toFormat('HH:mm');
  const nowIso = now.toISOString();
  const nextUp = d.agenda.find((a) => !a.allDay && a.end > nowIso);
  const parts = [
    { key: 'health' as const, label: 'Health', color: 'health' as const, v: d.scores.health },
    { key: 'productivity' as const, label: 'Tasks', color: 'productivity' as const, v: d.scores.productivity },
    { key: 'habits' as const, label: 'Habits', color: 'highlight' as const, v: d.scores.habits },
    { key: 'fitness' as const, label: 'Fitness', color: 'fitness' as const, v: d.scores.fitness },
  ];
  const workoutText = { none: null, rest: 'Rest day', 'planned-done': 'Done', 'planned-not-done': 'Planned' }[d.workout.state];

  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      
      {d.hasDemo && <p className="col-span-2 text-sm lg:col-span-4"><Badge tone="demo">Demo</Badge> <span className="text-ink-muted">Some numbers come from demo data. Remove it in Settings → Data.</span></p>}

      {/* Row 1: greeting, weather, progress */}
      {greeting}
      <WeatherWidget delay={60} />
      <Widget title={en.dashboard.dailyProgress} icon={<Gauge className="size-4" />} tone="bg-productivity-soft text-productivity-strong" info={d.formulas.daily} delay={120} className="col-span-2 sm:col-span-1">
        <div className="flex flex-1 flex-col items-center justify-center gap-3">
          <Ring value={d.scores.daily} label={en.dashboard.dailyProgress} size={112} thickness={12} hideLabel />
          <ul className="grid w-full grid-cols-4 gap-1">
            {parts.map((p) => (
              <li key={p.key} className="flex flex-col items-center gap-1">
                <Ring value={p.v} label={p.label} color={p.color} size={34} thickness={5} hideLabel />
                <span className="text-[10px] font-medium text-ink-muted">{p.label}</span>
              </li>
            ))}
          </ul>
        </div>
      </Widget>

      {/* Row 2: today's habits (water + checklist), moves, check-in, reading */}
      <TodayHabitsWidget today={today} glassMl={d.water.glassMl} habits={d.habits} skipId={d.reading?.id} onChange={refresh} delay={0} />
      <MovesWidget steps={d.activity.steps} stepsTarget={d.activity.stepsTarget} kcal={d.activity.activeEnergyKcal} km={d.activity.walkKm} delay={60} />
      <MoodWidget mood={d.mood.mood} energy={d.mood.energy} onChange={refresh} delay={120} />
      <ReadingWidget reading={d.reading} today={today} onChange={refresh} delay={180} />
      <FoodTodayWidget agenda={d.agenda} nutrition={d.nutrition} workoutText={workoutText} workout={d.workout} timeOf={timeOf} delay={240} />

      {/* Row 3: calendar today, top 3, tasks */}
      <Widget to="/calendar" title="Today in your calendar" icon={<CalendarDays className="size-4" />} tone="bg-productivity-soft text-productivity-strong" className="col-span-2"
        aside={d.agenda.length > 0 ? <span className="text-xs tabular-nums text-ink-muted">{d.agenda.length} {d.agenda.length === 1 ? 'item' : 'items'}</span> : undefined}>
        {d.agenda.length === 0 ? <NoData hint="Nothing scheduled today. Add events in My Calendar, or send your iPhone Calendar (Settings → iPhone)." /> : (
          <ol className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
            {d.agenda.map((a) => {
              const past = !a.allDay && a.end < nowIso;
              const cls = a.kind === 'block' ? BLOCK_STYLE[a.category] ?? BLOCK_STYLE.TASK : (CATEGORY_STYLE[a.category] ?? CATEGORY_STYLE.PERSONAL!).cls;
              return (
                <li key={a.key} className={cx('flex items-center gap-3 rounded-xl border-l-[3px] px-3 py-1.5 text-sm', cls, past && 'text-ink-muted line-through decoration-ink/30', nextUp?.key === a.key && 'ring-2 ring-productivity-strong/40')}>
                  <span className="w-[5.5rem] shrink-0 tabular-nums text-ink-muted no-underline">{a.allDay ? 'All day' : `${timeOf(a.start)}–${timeOf(a.end)}`}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{a.title}</span>
                  {a.location && <MapPin aria-label={a.location} className="size-3.5 shrink-0 text-ink-muted" />}
                  {a.source === 'google' && <Badge>Google</Badge>}
                  {nextUp?.key === a.key && <Badge tone="productivity">{a.start <= nowIso ? 'Now' : 'Next'}</Badge>}
                </li>
              );
            })}
          </ol>
        )}
      </Widget>

      <WeeksWidget local={local} today={today} />

      <Widget to="/planner" title="Tasks" icon={<ListTodo className="size-4" />} tone="bg-productivity-soft text-productivity-strong" className="col-span-2 sm:col-span-1"
        aside={d.tasks.total > 0 ? <span className="text-xs tabular-nums text-ink-muted">{d.tasks.done}/{d.tasks.total}</span> : undefined}>
        {d.tasks.list.length === 0 ? <NoData hint="No tasks planned today." /> : (
          <ul className="space-y-1.5">
            {d.tasks.list.slice(0, 5).map((t) => {
              const done = t.status === 'COMPLETED';
              return (
                <li key={t.id} className="flex items-center gap-2 text-sm">
                  {done ? <CheckCircle2 aria-label="Done" className="size-4 shrink-0 text-health-strong" /> : <Circle aria-label="Not done" className="size-4 shrink-0 text-ink-faint" />}
                  <span className={cx('min-w-0 flex-1 truncate', done && 'text-ink-muted line-through')}>{t.title}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Widget>

      {/* Row 5: the year */}
      <HeatmapWidget ws={ws} />
    </div>
  );
}
