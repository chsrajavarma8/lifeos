import type { ReactElement } from 'react';
import { ResponsiveContainer } from 'recharts';
import { Card, type Accent } from './Card';
import { Empty } from './States';

export interface ChartCardProps {
  title: string;
  accent?: Accent;
  info?: string;
  /** Number of days that have data, shown beside any average. */
  daysWithData?: number;
  totalDays?: number;
  hasData: boolean;
  emptyAction?: ReactElement;
  emptyBody?: string;
  height?: number;
  /** A Recharts chart element (LineChart, BarChart, ...). */
  children: ReactElement;
  /** Accessible text summary of the chart for screen readers. */
  summary: string;
}

/** Chart wrapper: consistent card, empty state instead of an empty/zero chart, and a text summary. */
export function ChartCard({ title, accent, info, daysWithData, totalDays, hasData, emptyAction, emptyBody, height = 220, children, summary }: ChartCardProps) {
  return (
    <Card title={title} accent={accent} info={info}>
      {hasData ? (
        <figure>
          <div style={{ height }} aria-hidden>
            <ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer>
          </div>
          <figcaption className="mt-2 text-xs text-ink-muted">
            <span className="sr-only">{summary} </span>
            {daysWithData !== undefined && totalDays !== undefined && `Data on ${daysWithData} of ${totalDays} days`}
          </figcaption>
        </figure>
      ) : (
        <Empty body={emptyBody} action={emptyAction} />
      )}
    </Card>
  );
}
