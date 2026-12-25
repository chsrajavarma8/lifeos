import type { ReactNode } from 'react';

/** One clear main purpose per page: a title, an optional one-line description and the main actions. */
export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-ink">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-ink-muted">{description}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

/** Compact stat: label + value (or an explicit "No data yet"). */
export function Stat({ label, value, sub, estimated }: { label: string; value: ReactNode | null; sub?: ReactNode; estimated?: boolean }) {
  return (
    <div className="panel px-4 py-3">
      <p className="text-xs font-medium text-ink-muted">
        {label}
        {estimated && <span className="ml-1 rounded-full bg-highlight-soft px-1.5 py-0.5 text-[10px] font-semibold text-ink">Estimated</span>}
      </p>
      <p className="mt-0.5 text-xl font-bold text-ink">{value ?? <span className="text-sm font-medium text-ink-muted">No data yet</span>}</p>
      {sub && <p className="text-xs text-ink-muted">{sub}</p>}
    </div>
  );
}
