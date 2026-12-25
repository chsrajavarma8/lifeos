import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { DateTime } from 'luxon';
import { useQueryClient } from '@tanstack/react-query';
import { greetingPart, todayLocal } from '@lifeos/shared';
import { en } from '../i18n/en';
import { useMe } from '../lib/auth';
import { useNow } from '../lib/useNow';
import { useApi } from '../lib/queries';
import { todaySaver, type SavedResult } from '../lib/todaySaver';
import { ErrorBoundary, ErrorState, Loading, cx, useToast } from '../components/ui';
import {
  ChecklistWidget, FoodWidget, HealthWidget, ReadingWidget, StepsWidget, StreakBadge, TimetableWidget, TodoWidget, WalkingWidget, WaterWidget, WeatherWidget,
  type DashCheck, type DashFood, type DashHealth, type DashReading, type DashSteps, type DashStreak, type DashTask, type DashTimetableItem, type DashWalking, type DashWater, type DashWeather,
} from './dashboard/widgets';

/** Everything on the dashboard comes from this one call (cached on the server per user). */
export interface Dash {
  date: string; timeZone: string; name: string | null;
  food: DashFood; water: DashWater; checklist: DashCheck[]; habitNames: string[]; reading: DashReading | null; weather: DashWeather;
  steps: DashSteps; walking: DashWalking; tasks: DashTask[]; health: DashHealth; timetable: DashTimetableItem[]; streak: DashStreak;
}
export const dashUrl = (date: string) => `/api/dashboard?date=${date}`;

/** Date and a ticking clock, shown once at the top. Only this line re-renders every second. */
function Header({ tz, name, streak }: { tz: string; name: string | null | undefined; streak?: ReactNode }) {
  const now = useNow(1000);
  const local = DateTime.fromJSDate(now).setZone(tz);
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
      <div className="min-w-0">
        <p className="text-sm text-ink-muted">{local.toFormat('cccc, d LLLL yyyy')}</p>
        <h1 className="truncate text-2xl font-extrabold tracking-tight text-ink">{en.dashboard.greeting[greetingPart(tz, now)]}{name ? `, ${name}` : ''}</h1>
      </div>
      <div className="flex items-end gap-4">
      {streak}
      <p className="text-3xl font-extrabold tabular-nums tracking-tight text-ink" aria-label={`Time ${local.toFormat('h:mm a')}`}>
        {local.toFormat('HH:mm')}<span className="text-lg font-bold text-ink-faint">:{local.toFormat('ss')}</span>
      </p>
      </div>
    </header>
  );
}

/** One card failing never hides the others. */
const Safe = ({ name, className, children }: { name: string; className?: string; children: ReactNode }) => (
  <div className={cx('min-w-0', className)}><ErrorBoundary name={name} compact>{children}</ErrorBoundary></div>
);

export function DashboardPage() {
  const me = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const now = useNow(60_000);
  const tz = me.data?.profile.timeZone ?? 'Asia/Kolkata';
  const today = todayLocal(tz, now);
  // Shown from the cache at once when you come back; refreshed quietly in the background.
  const dash = useApi<Dash>(dashUrl(today), { staleTime: 60_000, refetchInterval: 5 * 60_000 });
  const d = dash.data;
  const refresh = () => void dash.refetch();

  useEffect(() => {
    todaySaver.configure({
      onSaved: (r: SavedResult) => {
        // Put the saved values in the cached dashboard so nothing jumps back when the pending state clears.
        qc.setQueryData<Dash>([dashUrl(r.date)], (old) => old && {
          ...old,
          water: r.waterMl !== undefined ? { ...old.water, consumedMl: r.waterMl, hasData: r.waterMl > 0 } : old.water,
          checklist: old.checklist.map((h) => { const s = r.habits.find((x) => x.id === h.id); return s ? { ...h, done: s.done } : h; }),
          reading: old.reading && (() => { const s = r.habits.find((x) => x.id === old.reading!.id); return s ? { ...old.reading, pages: s.count } : old.reading; })(),
        });
        // Other pages (Habits, Health) read fresh data next time they open.
        void qc.invalidateQueries({ predicate: (q) => !String(q.queryKey[0]).startsWith('/api/dashboard'), refetchType: 'none' });
      },
      onFailed: (message) => toast(message),
    });
    return () => { void todaySaver.flush(); };
  }, [qc, toast]);

  const header = <Header tz={tz} name={me.data?.profile.name ?? d?.name} streak={d ? <StreakBadge date={d.date} streak={d.streak} checklist={d.checklist} reading={d.reading} /> : undefined} />;
  if (dash.isLoading) return <div className="space-y-3">{header}<div className="glass !rounded-2xl p-3"><Loading /></div></div>;
  if (!d) return <div className="space-y-3">{header}<ErrorState message={dash.error?.message} onRetry={refresh} /></div>;

  return (
    <div className="space-y-3">
      {header}
      {/* Small cards: four across on a wide screen (health and timetable take two), three on a laptop, two on a tablet. */}
      <div className="grid grid-flow-row-dense grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <Safe name="Health tracker" className="sm:col-span-2">
          <HealthWidget date={d.date} water={d.water} steps={d.steps} checklist={d.checklist} food={d.food} health={d.health} timeZone={d.timeZone} />
        </Safe>
        <Safe name="Water">
          <WaterWidget date={d.date} water={d.water} />
        </Safe>
        <Safe name="Steps">
          <StepsWidget date={d.date} steps={d.steps} onChanged={refresh} />
        </Safe>
        <Safe name="Activities">
          <ChecklistWidget date={d.date} items={d.checklist} allNames={d.habitNames} onAdded={refresh} />
        </Safe>
        <Safe name="To-do">
          <TodoWidget date={d.date} tasks={d.tasks} onChanged={refresh}
            setTasks={(fn) => qc.setQueryData<Dash>([dashUrl(d.date)], (old) => old && { ...old, tasks: fn(old.tasks) })} />
        </Safe>
        <Safe name="Walking">
          <WalkingWidget date={d.date} walking={d.walking} timeZone={d.timeZone} onChanged={refresh} />
        </Safe>
        <Safe name="Reading">
          <ReadingWidget date={d.date} reading={d.reading} onChanged={refresh} />
        </Safe>
        <Safe name="Timetable" className="sm:col-span-2">
          <TimetableWidget items={d.timetable} timeZone={d.timeZone} />
        </Safe>
        <Safe name="Food today">
          <FoodWidget food={d.food} timeZone={d.timeZone} />
        </Safe>
        <Safe name="Weather">
          <WeatherWidget weather={d.weather} timeZone={d.timeZone} />
        </Safe>
      </div>
    </div>
  );
}
