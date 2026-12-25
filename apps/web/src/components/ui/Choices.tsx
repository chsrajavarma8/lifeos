import { useId } from 'react';
import { cx } from './cx';

/** Checkbox group submitted as a list (read by formValues via data-type="list"). */
export function CheckboxGroup({ name, legend, options, defaultValue = [], numeric, hint }: {
  name: string; legend: string; options: Array<{ value: string | number; label: string }>; defaultValue?: Array<string | number>; numeric?: boolean; hint?: string;
}) {
  const id = useId();
  return (
    <fieldset className="space-y-2" aria-describedby={hint ? `${id}-h` : undefined}>
      <legend className="text-sm font-medium text-ink">{legend}</legend>
      {hint && <p id={`${id}-h`} className="text-xs text-ink-muted">{hint}</p>}
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className="relative cursor-pointer">
            <input
              type="checkbox"
              name={name}
              value={o.value}
              data-type="list"
              data-num={numeric ? '1' : undefined}
              defaultChecked={defaultValue.includes(o.value)}
              className="peer sr-only"
            />
            <span className={cx('inline-flex rounded-full border border-line bg-white px-3 py-1.5 text-sm text-ink',
              'peer-checked:border-productivity-strong peer-checked:bg-productivity-soft peer-checked:font-semibold',
              'peer-focus-visible:outline-3 peer-focus-visible:outline-productivity-strong peer-focus-visible:outline-offset-2')}>
              {o.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Toggle({ name, label, defaultChecked, hint, onChange, checked, disabled }: {
  name?: string; label: string; defaultChecked?: boolean; hint?: string; onChange?: (v: boolean) => void; checked?: boolean; disabled?: boolean;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input
        type="checkbox"
        name={name}
        defaultChecked={checked === undefined ? defaultChecked : undefined}
        checked={checked}
        disabled={disabled}
        onChange={onChange ? (e) => onChange(e.target.checked) : undefined}
        className="mt-0.5 size-5 shrink-0 rounded accent-[#6d28d9]"
      />
      <span>
        <span className="block text-sm font-medium text-ink">{label}</span>
        {hint && <span className="block text-xs text-ink-muted">{hint}</span>}
      </span>
    </label>
  );
}
