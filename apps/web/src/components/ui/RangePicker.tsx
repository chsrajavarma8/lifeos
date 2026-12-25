import { RANGE_LABEL, type RangeKey } from '../../lib/range';
import { cx } from './cx';

export function RangePicker({ value, onChange }: { value: RangeKey; onChange: (k: RangeKey) => void }) {
  return (
    <div role="group" aria-label="Time range" className="inline-flex rounded-xl border border-line bg-white p-0.5">
      {(Object.keys(RANGE_LABEL) as RangeKey[]).map((k) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}
          className={cx('whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold', value === k ? 'bg-productivity-soft text-ink' : 'text-ink-muted hover:text-ink')}>
          {RANGE_LABEL[k]}
        </button>
      ))}
    </div>
  );
}
