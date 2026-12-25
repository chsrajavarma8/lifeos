import { useId } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { DateTime } from 'luxon';
import { Empty } from '../ui';

/**
 * Validated series hues (dataviz default slots, light surface). Each chart plots ONE series, so
 * identity comes from the chart title, not a legend. Missing days are gaps, never zero bars.
 */
export const SERIES = { blue: '#257de0', aqua: '#00b894', violet: '#6a4ce2', orange: '#f47230' } as const;
export type SeriesColor = keyof typeof SERIES;

const GRID = '#e5e7eb';
const TEXT_2 = '#475569';

export interface TrendPoint { date: string; value: number | null }

export interface TrendChartProps {
  data: TrendPoint[];
  kind?: 'bar' | 'line';
  color?: SeriesColor;
  /** Formats a value for ticks, tooltip and table, e.g. v => `${v} ml`. */
  format: (v: number) => string;
  target?: { value: number; label: string } | null;
  height?: number;
  /** Accessible name for the chart and its table. */
  label: string;
  emptyBody?: string;
  /** Short axis tick format (defaults to plain numbers). */
  tickFormat?: (v: number) => string;
}

/** Clean, evenly spaced ticks (1/2/2.5/5 × 10ⁿ steps) covering [lo, hi]. */
export function niceTicks(lo: number, hi: number, count = 4): number[] {
  if (hi <= lo) hi = lo + 1;
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const start = Math.floor(lo / step) * step;
  const out: number[] = [];
  for (let v = start; v < hi + step - 1e-9; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}

/** Single-series daily trend with target line, hover tooltip and a table view. */
export function TrendChart({ data, kind = 'bar', color = 'blue', format, target, height = 200, label, emptyBody, tickFormat }: TrendChartProps) {
  const id = useId();
  const withData = data.filter((d) => d.value !== null);
  if (withData.length === 0) return <Empty body={emptyBody ?? 'Nothing logged in this period yet.'} />;
  const dense = data.length > 14;
  const fmtDate = (d: string) => DateTime.fromISO(d).toFormat(dense ? 'd LLL' : 'ccc d');
  const values = withData.map((d) => d.value as number);
  const avg = Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;
  const hi = Math.max(...values, target?.value ?? -Infinity);
  const lo = kind === 'line' ? Math.min(...values, target?.value ?? Infinity) : 0;
  const pad = kind === 'line' ? Math.max((hi - lo) * 0.15, Math.abs(hi) * 0.02, 1) : 0;
  const ticks = niceTicks(kind === 'line' ? lo - pad : 0, hi + (kind === 'line' ? pad : 0));
  // One tick style per axis: compact only when the axis reaches 10,000.
  const useK = ticks.at(-1)! >= 10000;
  const tickFmt = tickFormat ?? ((v: number) => (useK ? `${Math.round(v / 100) / 10}K` : new Intl.NumberFormat('en-IN').format(v)));
  const common = {
    data: data.map((d) => ({ ...d, label: fmtDate(d.date) })),
    margin: { top: 8, right: target ? 8 : 4, bottom: 0, left: 0 },
  };
  const axes = (
    <>
      <CartesianGrid stroke={GRID} strokeWidth={1} vertical={false} />
      <XAxis dataKey="label" tick={{ fill: TEXT_2, fontSize: 11 }} tickLine={false} axisLine={{ stroke: GRID }} interval="preserveStartEnd" minTickGap={16} />
      <YAxis tick={{ fill: TEXT_2, fontSize: 11 }} tickLine={false} axisLine={false} width={44} tickFormatter={tickFmt}
        ticks={ticks} domain={[ticks[0]!, ticks.at(-1)!]} interval={0} />
      <Tooltip
        cursor={kind === 'bar' ? { fill: 'rgb(148 163 184 / 0.12)' } : { stroke: '#94a3b8', strokeWidth: 1 }}
        content={({ active, payload }) => {
          const p = payload?.[0]?.payload as (TrendPoint & { label: string }) | undefined;
          if (!active || !p) return null;
          return (
            <div className="rounded-lg border border-line bg-white px-3 py-2 text-xs shadow-md">
              <p className="font-bold text-ink">{p.value === null ? 'No data' : format(p.value)}</p>
              <p className="text-ink-muted">{DateTime.fromISO(p.date).toFormat('cccc d LLL')}</p>
            </div>
          );
        }}
      />
      {target && (
        <ReferenceLine y={target.value} stroke={TEXT_2} strokeWidth={1.5} strokeDasharray="6 4"
          label={{ value: `${target.label} ${format(target.value)}`, position: 'insideTopRight', fill: TEXT_2, fontSize: 11 }} />
      )}
    </>
  );
  return (
    <figure aria-labelledby={`${id}-cap`}>
      <div style={{ height }} role="img" aria-label={`${label}. ${withData.length} of ${data.length} days have data; average ${format(avg)}.`}>
        <ResponsiveContainer width="100%" height="100%">
          {kind === 'bar' ? (
            <BarChart {...common} barCategoryGap={2}>
              {axes}
              <Bar dataKey="value" fill={SERIES[color]} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
            </BarChart>
          ) : (
            <LineChart {...common}>
              {axes}
              <Line type="monotone" dataKey="value" connectNulls stroke={SERIES[color]} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" isAnimationActive={false}
                dot={{ r: 4, fill: SERIES[color], stroke: '#fff', strokeWidth: 2 }} activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }} />
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
      <figcaption id={`${id}-cap`} className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
        <span>Average {format(avg)} · data on {withData.length} of {data.length} days</span>
        <details className="relative">
          <summary className="cursor-pointer font-medium text-ink">Show table</summary>
          <div className="mt-2 max-h-56 overflow-auto rounded-lg border border-line bg-white">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">{label}</caption>
              <thead><tr><th scope="col" className="px-2 py-1">Date</th><th scope="col" className="px-2 py-1 text-right">Value</th></tr></thead>
              <tbody>{data.map((d) => <tr key={d.date} className="border-t border-line"><td className="px-2 py-1">{DateTime.fromISO(d.date).toFormat('ccc d LLL')}</td><td className="px-2 py-1 text-right tabular-nums">{d.value === null ? 'No data' : format(d.value)}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
      </figcaption>
    </figure>
  );
}
