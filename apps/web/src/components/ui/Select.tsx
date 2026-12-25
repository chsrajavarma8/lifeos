import { Children, isValidElement, useState, type ReactElement, type ReactNode } from 'react';
import { Dropdown } from './Dropdown';
import { inputClass } from './Field';
import { cx } from './cx';

type OptionEl = ReactElement<{ value?: string | number; children?: ReactNode; disabled?: boolean }>;
const textOf = (n: ReactNode): string =>
  typeof n === 'string' || typeof n === 'number' ? String(n)
    : Array.isArray(n) ? n.map(textOf).join('')
      : isValidElement<{ children?: ReactNode }>(n) ? textOf(n.props.children) : '';

export interface SelectProps {
  name?: string; id?: string; value?: string | number; defaultValue?: string | number | null; disabled?: boolean; className?: string;
  onChange?: (e: { target: { value: string; name?: string } }) => void;
  'data-type'?: string; 'aria-label'?: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string;
  children: ReactNode;
}

/**
 * A drop-in for the native select element, with the animated menu. Takes the same <option> children, value / defaultValue and
 * onChange(e.target.value). With a name, a hidden input carries the value (and data-type) so forms read it
 * exactly as before.
 */
export function Select({ name, id, value, defaultValue, disabled, className, onChange, children, ...rest }: SelectProps) {
  const options = Children.toArray(children).filter((c): c is OptionEl => isValidElement(c))
    .map((o) => ({ value: String(o.props.value ?? textOf(o.props.children)), label: textOf(o.props.children) }));
  const [inner, setInner] = useState(String(defaultValue ?? options[0]?.value ?? ''));
  const current = value === undefined ? inner : String(value);
  // A form field (inside <Field>, or unstyled) gets the input look and full width; a styled one keeps its own size.
  const styled = /\brounded/.test(className ?? '') && !/\bpy-2\.5\b/.test(className ?? '');
  const look = (styled ? cx('cursor-pointer', className) : cx(inputClass, className)).replace(/(^|\s)block(?=\s|$)/g, ' ');
  const wide = !styled || /\bw-full\b/.test(className ?? '');
  return (
    <>
      <Dropdown label="" value={current} options={options} disabled={disabled} buttonId={id}
        className={wide ? 'flex w-full' : 'inline-flex shrink-0'} buttonClassName={look}
        buttonProps={{ 'aria-label': rest['aria-label'], 'aria-invalid': rest['aria-invalid'], 'aria-describedby': rest['aria-describedby'] }}
        onChange={(v) => { if (value === undefined) setInner(v); onChange?.({ target: { value: v, name } }); }} />
      {name && <input type="hidden" name={name} value={current} data-type={rest['data-type']} disabled={disabled} />}
    </>
  );
}
