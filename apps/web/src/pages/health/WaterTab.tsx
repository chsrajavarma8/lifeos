import { useState, type FormEvent } from 'react';
import { Droplets, Undo2 } from 'lucide-react';
import { DateTime } from 'luxon';
import { api, useApi, useApiMutation, useSubmit } from '../../lib/queries';
import { ml } from '../../lib/format';
import { rangeDates, series, useRange } from '../../lib/range';
import type { DayHealthRow } from './types';
import { Button, Card, ErrorState, Field, Loading, RangePicker, SourceBadge, Stat, useToast } from '../../components/ui';
import { TrendChart } from '../../components/charts/TrendChart';
import type { Source } from '../../lib/types';

interface WaterSummary {
  date: string; hasData: boolean; consumedMl: number; targetMl: number | null; remainingMl: number | null; percent: number | null; glasses: number;
  logs: Array<{ id: string; amountMl: number; loggedAt: string; source: Source }>;
}

/** A glass that fills with intake. The fill transition is disabled under prefers-reduced-motion (global CSS). */
function Glass({ percent, hasTarget }: { percent: number; hasTarget: boolean }) {
  const h = 160;
  const fill = Math.max(0, Math.min(1, percent / 100)) * (h - 16);
  return (
    <svg viewBox="0 0 120 180" className="h-44 w-32" aria-hidden>
      <defs>
        <clipPath id="glass-clip"><path d="M14 10 L106 10 L94 170 Q93 176 86 176 L34 176 Q27 176 26 170 Z" /></clipPath>
      </defs>
      <g clipPath="url(#glass-clip)">
        <rect x="0" y="0" width="120" height="180" fill="#eff6ff" />
        <rect x="0" y={176 - fill} width="120" height={fill + 4} fill="#93c5fd" className="transition-[y,height] duration-700 ease-out" />
        <rect x="0" y={176 - fill} width="120" height="4" fill="#60a5fa" className="transition-[y] duration-700 ease-out" />
      </g>
      <path d="M14 10 L106 10 L94 170 Q93 176 86 176 L34 176 Q27 176 26 170 Z" fill="none" stroke="#1e293b" strokeWidth="3" strokeLinejoin="round" />
      {!hasTarget && <text x="60" y="100" textAnchor="middle" fontSize="11" fill="#475569">No target</text>}
    </svg>
  );
}

export function WaterTab({ today }: { today: string }) {
  const toast = useToast();
  const s = useApi<WaterSummary>(`/api/health/water/summary?date=${today}`);
  const [range, setRange] = useRange('week');
  const { from, to } = rangeDates(range, today);
  const hist = useApi<{ days: DayHealthRow[] }>(`/api/health/overview?from=${from}&to=${to}`);
  const add = useApiMutation((amountMl: number) => api.post<{ id: string }>('/api/health/water', { amountMl }));
  const undo = useApiMutation((id: string) => api.del(`/api/health/water/${id}`));
  const custom = useSubmit((amountMl: number) => api.post('/api/health/water', { amountMl }));
  const [customMl, setCustomMl] = useState('');

  async function log(amount: number) {
    try {
      const row = await add.mutateAsync(amount);
      toast(`Added ${amount} ml`, { label: 'Undo', run: () => undo.mutate(row.id) });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save');
    }
  }
  const last = s.data?.logs.at(-1);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <Card title="Today’s water" icon={<Droplets className="size-5" />} accent="fitness"
        info="Target is a personal setting you choose in Settings → Targets. It is not medical advice.">
        {s.isLoading ? <Loading /> : !s.data ? <ErrorState onRetry={() => void s.refetch()} /> : (
          <div className="space-y-5">
            <div className="flex items-center gap-6">
              <div role="img" aria-label={s.data.hasData ? `${s.data.consumedMl} ml drunk today${s.data.percent !== null ? `, ${Math.round(s.data.percent)}% of target` : ''}` : 'No water logged today'}>
                <Glass percent={s.data.percent ?? 0} hasTarget={s.data.targetMl !== null} />
              </div>
              <div className="grid flex-1 grid-cols-2 gap-2">
                <Stat label="Consumed" value={s.data.hasData ? ml(s.data.consumedMl) : null} />
                <Stat label="Target" value={s.data.targetMl ? ml(s.data.targetMl) : <span className="text-sm">Not set</span>} />
                <Stat label="Remaining" value={s.data.hasData && s.data.remainingMl !== null ? ml(s.data.remainingMl) : null} />
                <Stat label="Progress" value={s.data.hasData && s.data.percent !== null ? `${Math.round(s.data.percent)}%` : null} sub={s.data.hasData ? `${s.data.glasses} glasses` : undefined} />
              </div>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {[150, 250, 350, 500].map((a) => (
                <Button key={a} variant="secondary" onClick={() => void log(a)} disabled={add.isPending} aria-label={`Add ${a} millilitres`}>+{a}</Button>
              ))}
            </div>
            <form className="flex items-end gap-2" onSubmit={async (e: FormEvent) => {
              e.preventDefault();
              const n = Number(customMl);
              if (n > 0 && (await custom.submit(n))) { setCustomMl(''); toast(`Added ${n} ml`); }
            }}>
              <Field label="Custom amount (ml)" className="flex-1" error={custom.fields.amountMl}>
                <input type="number" min={10} max={3000} value={customMl} onChange={(e) => setCustomMl(e.target.value)} />
              </Field>
              <Button type="submit" variant="secondary" loading={custom.pending}>Add</Button>
              {last && (
                <Button variant="ghost" onClick={() => undo.mutate(last.id)} aria-label={`Undo last entry of ${last.amountMl} ml`}><Undo2 aria-hidden className="size-4" />Undo</Button>
              )}
            </form>
            {s.data.logs.length > 0 && (
              <details>
                <summary className="cursor-pointer text-sm font-semibold">Today’s entries ({s.data.logs.length})</summary>
                <ul className="mt-2 divide-y divide-line text-sm">{[...s.data.logs].reverse().map((l) => (
                  <li key={l.id} className="flex items-center gap-2 py-1.5">
                    <span className="w-14 tabular-nums text-ink-muted">{DateTime.fromISO(l.loggedAt).toFormat('HH:mm')}</span>
                    <span className="flex-1">{l.amountMl} ml</span><SourceBadge source={l.source} />
                    <button type="button" className="text-xs font-medium text-danger hover:underline" onClick={() => undo.mutate(l.id)}>Delete</button>
                  </li>
                ))}</ul>
              </details>
            )}
            <p className="text-xs text-ink-muted">Water reminders (waking hours only) can be turned on from the Reminders section.</p>
          </div>
        )}
      </Card>
      <Card title="Water history" accent="fitness" action={<RangePicker value={range} onChange={setRange} />}>
        {hist.isLoading ? <Loading /> : hist.isError ? <ErrorState onRetry={() => void hist.refetch()} /> : (
          <TrendChart label="Water per day" color="blue" data={series(hist.data!.days, (d) => d.waterMl, range)} format={(v) => ml(v)}
            target={s.data?.targetMl ? { value: s.data.targetMl, label: 'Target' } : null} emptyBody="No water logged in this period." />
        )}
      </Card>
    </div>
  );
}
