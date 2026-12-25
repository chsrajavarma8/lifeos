import { cx } from './cx';

export type RingColor = 'productivity' | 'fitness' | 'health' | 'highlight';

const stroke: Record<RingColor, string> = {
  productivity: '#A78BFA',
  fitness: '#93C5FD',
  health: '#6EE7B7',
  highlight: '#FCD34D',
};

export interface RingProps {
  /** 0-100, or null when there is no data (renders an empty track and "No data"). */
  value: number | null;
  label: string;
  color?: RingColor;
  size?: number;
  thickness?: number;
  className?: string;
  /** Text under the number, e.g. "1.2 of 2 L". */
  caption?: string;
  /** Hide the label under the ring when the label is shown beside it. */
  hideLabel?: boolean;
}

/** Progress ring. Never draws 0% for missing data. */
export function Ring({ value, label, color = 'productivity', size = 120, thickness = 12, className, caption, hideLabel }: RingProps) {
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const pct = value === null ? 0 : Math.max(0, Math.min(100, value));
  const text = value === null ? 'No data yet' : `${Math.round(pct)}%`;
  const shown = value === null && size < 64 ? '–' : text;
  return (
    <figure className={cx('flex flex-col items-center gap-2', className)} role="img" aria-label={`${label}: ${text}${caption ? `, ${caption}` : ''}`}>
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#E2E8F0" strokeWidth={thickness}
            strokeDasharray={value === null ? '4 6' : undefined} />
          {value !== null && (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={stroke[color]}
              strokeWidth={thickness}
              strokeLinecap="round"
              strokeDasharray={c}
              strokeDashoffset={c - (pct / 100) * c}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
              className="transition-[stroke-dashoffset] duration-700 ease-out"
            />
          )}
        </svg>
        <span aria-hidden className="absolute inset-0 flex items-center justify-center text-center">
          <span className={cx('font-bold text-ink', value === null ? 'px-3 text-xs text-ink-muted' : size >= 120 ? 'text-3xl' : size < 64 ? 'text-xs' : 'text-base')}>
            {shown}
          </span>
        </span>
      </div>
      {!hideLabel && <figcaption aria-hidden className="text-center">
        <span className="block text-sm font-semibold text-ink">{label}</span>
        {caption && <span className="block text-xs text-ink-muted">{caption}</span>}
      </figcaption>}
    </figure>
  );
}
