import type { ReactNode } from 'react';
import { AlertTriangle, Inbox } from 'lucide-react';
import { en } from '../../i18n/en';
import { Button } from './Button';
import { cx } from './cx';

/** Empty state: always says "No data yet" (or a specific title) and offers one action. */
export function Empty({ title = en.common.noData, body, action, icon, className }: {
  title?: string; body?: ReactNode; action?: ReactNode; icon?: ReactNode; className?: string;
}) {
  return (
    <div className={cx('flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line bg-white/50 px-4 py-8 text-center', className)}>
      <span aria-hidden className="text-ink-faint">{icon ?? <Inbox className="size-6" />}</span>
      <p className="text-sm font-semibold text-ink">{title}</p>
      {body && <p className="max-w-sm text-sm text-ink-muted">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Loading({ label = en.common.loading, rows = 3 }: { label?: string; rows?: number }) {
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} aria-hidden className="h-4 animate-pulse rounded-lg bg-slate-200/80" style={{ width: `${90 - i * 15}%` }} />
      ))}
    </div>
  );
}

export function ErrorState({ message = en.errors.generic, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-danger/30 bg-danger-soft/70 p-4">
      <p className="flex items-center gap-2 text-sm font-medium text-ink">
        <AlertTriangle aria-hidden className="size-4 text-danger" />
        {message}
      </p>
      {onRetry && <Button size="sm" variant="secondary" onClick={onRetry}>{en.common.retry}</Button>}
    </div>
  );
}
