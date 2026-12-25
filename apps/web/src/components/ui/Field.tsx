import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from 'react';
import { en } from '../../i18n/en';
import { cx } from './cx';

export const inputClass =
  'block w-full rounded-xl border border-white/80 bg-white/75 px-3 py-2.5 shadow-[inset_0_1px_2px_rgb(40_34_110/0.06)] text-sm text-ink placeholder:text-ink-faint ' +
  'focus:border-productivity-strong focus:outline-none focus:ring-2 focus:ring-productivity/40 ' +
  'aria-[invalid=true]:border-danger disabled:bg-white/40';

export interface FieldProps {
  label: string;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  className?: string;
  /** A single input/select/textarea; id and aria attributes are wired automatically. */
  children: ReactElement<Record<string, unknown>>;
}

/** Labelled form control with hint and error text linked via aria-describedby. */
export function Field({ label, hint, error, optional, className, children }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errId = `${id}-err`;
  const describedBy = [hint ? hintId : null, error ? errId : null].filter(Boolean).join(' ') || undefined;
  const control = isValidElement(children)
    ? cloneElement(children, {
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': describedBy,
        className: cx(inputClass, children.props.className as string | undefined),
      })
    : children;
  return (
    <div className={cx('space-y-1.5', className)}>
      <label htmlFor={id} className="flex items-baseline gap-2 text-sm font-medium text-ink">
        {label}
        {optional && <span className="text-xs font-normal text-ink-muted">{en.common.optional}</span>}
      </label>
      {control}
      {hint && !error && <p id={hintId} className="text-xs text-ink-muted">{hint}</p>}
      {error && <p id={errId} className="text-xs font-medium text-danger">{error}</p>}
    </div>
  );
}
