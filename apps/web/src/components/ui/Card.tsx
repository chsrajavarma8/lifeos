import { useId, type ReactNode } from 'react';
import { cx } from './cx';
import { InfoTip } from './InfoTip';

export type Accent = 'productivity' | 'fitness' | 'health' | 'highlight' | 'none';

/** The accent colours the icon tile, not a stripe. */
const accentTile: Record<Accent, string> = {
  productivity: 'bg-productivity/35 text-productivity-strong',
  fitness: 'bg-fitness/40 text-fitness-strong',
  health: 'bg-health/60 text-health-strong',
  highlight: 'bg-highlight/70 text-highlight-strong',
  none: 'bg-white/70 text-ink-muted',
};

export interface CardProps {
  title?: ReactNode;
  icon?: ReactNode;
  accent?: Accent;
  /** Formula text shown in an info tooltip. */
  info?: string;
  action?: ReactNode;
  className?: string;
  children?: ReactNode;
  as?: 'section' | 'div' | 'article';
}

/** Frosted card: 12px padding, 16px title, 14px body. Do not place a Card inside another Card; use `.panel` inside. */
export function Card({ title, icon, accent = 'none', info, action, className, children, as: Tag = 'section' }: CardProps) {
  const id = useId();
  return (
    <Tag aria-labelledby={title ? id : undefined} className={cx('glass relative p-3 text-sm', className)}>
      {(title || action || info) && (
        <header className="mb-3 flex min-h-8 flex-wrap items-center gap-2">
          {icon && <span aria-hidden className={cx('grid size-8 place-items-center rounded-lg [&>svg]:size-[18px]', accentTile[accent])}>{icon}</span>}
          {title && <h2 id={id} className="text-base font-semibold text-ink">{title}</h2>}
          <span className="ml-auto flex items-center gap-1">
            {info && <InfoTip text={info} />}
            {action}
          </span>
        </header>
      )}
      {children}
    </Tag>
  );
}
