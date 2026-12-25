import { useEffect, useId, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { en } from '../../i18n/en';

/** Click/focus tooltip used to show how a number is calculated. Keyboard and screen-reader friendly. */
export function InfoTip({ text, label = en.common.howCalculated }: { text: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  return (
    <span ref={ref} className="relative inline-flex">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex size-7 items-center justify-center rounded-full text-ink-muted hover:bg-white hover:text-ink"
      >
        <Info aria-hidden className="size-4" />
      </button>
      {open && (
        <span
          id={id}
          role="tooltip"
          className="absolute right-0 top-8 z-30 w-64 rounded-xl border border-line bg-white p-3 text-xs leading-relaxed text-ink shadow-lg"
        >
          {text}
        </span>
      )}
    </span>
  );
}
