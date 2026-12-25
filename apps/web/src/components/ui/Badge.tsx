import type { ReactNode } from 'react';
import { cx } from './cx';

type Tone = 'neutral' | 'estimated' | 'demo' | 'productivity' | 'fitness' | 'health' | 'highlight';

const tones: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-ink border-line',
  estimated: 'bg-highlight-soft text-ink border-highlight',
  demo: 'bg-highlight text-ink border-[#f5c84b]',
  productivity: 'bg-productivity-soft text-ink border-productivity/50',
  fitness: 'bg-fitness-soft text-ink border-fitness',
  health: 'bg-health-soft text-ink border-health',
  highlight: 'bg-highlight-soft text-ink border-highlight',
};

export function Badge({ tone = 'neutral', children, className, title }: { tone?: Tone; children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cx('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold', tones[tone], className)}>
      {children}
    </span>
  );
}

/** Source label for a tracked record. Demo records get a visible badge. */
export function SourceBadge({ source }: { source: 'manual' | 'google' | 'import' | 'device' | 'demo' }) {
  if (source === 'manual') return null;
  const label = { google: 'Google', import: 'Imported', device: 'Device', demo: 'Demo' }[source];
  return <Badge tone={source === 'demo' ? 'demo' : 'neutral'}>{label}</Badge>;
}
