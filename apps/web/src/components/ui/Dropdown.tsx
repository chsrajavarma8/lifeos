import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { cx } from './cx';

export interface DropdownOption<V extends string> { value: V; label: string; hint?: string; icon?: ReactNode }

/**
 * A select-style menu. The list is drawn in a layer above the page (never cut off by a card), placed under
 * the button or above it when there is no room. Opens with a 160 ms fade and slight slide (transform and
 * opacity only; none with reduced motion). Closes on an outside click, Escape or Tab. Keys: arrows, Home,
 * End, Enter/Space, and typing a letter to jump.
 */
export function Dropdown<V extends string>({ label, value, options, onChange, className, hideLabel = true, align = 'start' }: {
  label: string; value: V; options: Array<DropdownOption<V>>; onChange: (v: V) => void; className?: string; hideLabel?: boolean; align?: 'start' | 'end';
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ top: number; left: number; minWidth: number; above: boolean } | null>(null);
  const current = options.find((o) => o.value === value) ?? options[0];

  const place = useCallback(() => {
    const r = button.current?.getBoundingClientRect();
    if (!r) return;
    const h = Math.min(320, options.length * 44 + 12);
    const above = window.innerHeight - r.bottom < h + 8 && r.top > h + 8;
    const width = Math.max(r.width, 176);
    const left = align === 'end' ? Math.max(8, r.right - width) : Math.min(r.left, window.innerWidth - width - 8);
    setPos({ top: above ? r.top - h - 6 : r.bottom + 6, left: Math.max(8, left), minWidth: width, above });
  }, [align, options.length]);

  const close = useCallback((focusButton = true) => {
    setShown(false);
    setOpen(false);
    if (focusButton) button.current?.focus();
  }, []);

  const openMenu = (at?: number) => {
    place();
    setActive(at ?? Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };

  useLayoutEffect(() => {
    if (!open) return;
    list.current?.focus();
    const raf = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!list.current?.contains(t) && !button.current?.contains(t)) close(false);
    };
    const move = () => place();
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', move);
    window.addEventListener('scroll', move, true);
    return () => { document.removeEventListener('pointerdown', outside); window.removeEventListener('resize', move); window.removeEventListener('scroll', move, true); };
  }, [open, close, place]);

  const choose = (i: number) => { const o = options[i]; if (o) onChange(o.value); close(); };
  const onListKey = (e: KeyboardEvent) => {
    const last = options.length - 1;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a >= last ? 0 : a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a <= 0 ? last : a - 1)); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(last); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(active); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Tab') close(false);
    else if (e.key.length === 1) {
      const k = e.key.toLowerCase();
      const i = options.findIndex((o, j) => j > active && o.label.toLowerCase().startsWith(k));
      const j = i >= 0 ? i : options.findIndex((o) => o.label.toLowerCase().startsWith(k));
      if (j >= 0) setActive(j);
    }
  };
  const onButtonKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); openMenu(); }
  };

  return (
    <div className={cx('relative inline-flex flex-col gap-1', className)}>
      <span id={`${id}-label`} className={hideLabel ? 'sr-only' : 'text-xs font-semibold text-ink-muted'}>{label}</span>
      <button ref={button} type="button" aria-haspopup="listbox" aria-expanded={open} aria-labelledby={`${id}-label ${id}-value`}
        onClick={() => (open ? close() : openMenu())} onKeyDown={onButtonKey}
        className="inline-flex h-10 min-w-0 items-center gap-2 rounded-xl border border-white/80 bg-white/70 px-3 text-sm font-semibold text-ink shadow-sm hover:bg-white focus-visible:outline-2 focus-visible:outline-productivity-strong">
        {current?.icon}
        <span id={`${id}-value`} className="truncate">{current?.label}</span>
        <ChevronDown aria-hidden className={cx('ml-auto size-4 shrink-0 text-ink-muted transition-transform duration-150', open && 'rotate-180')} />
      </button>
      {open && pos && createPortal(
        <ul ref={list} role="listbox" tabIndex={-1} aria-labelledby={`${id}-label`} aria-activedescendant={`${id}-o${active}`} onKeyDown={onListKey}
          style={{ top: pos.top, left: pos.left, minWidth: pos.minWidth }}
          className={cx('dropdown-menu fixed z-[60] max-h-80 overflow-y-auto rounded-xl border border-line bg-white p-1 text-sm shadow-xl outline-none',
            shown ? 'translate-y-0 opacity-100' : pos.above ? 'translate-y-1 opacity-0' : '-translate-y-1 opacity-0')}>
          {options.map((o, i) => (
            <li key={o.value} id={`${id}-o${i}`} role="option" aria-selected={o.value === value}
              onPointerEnter={() => setActive(i)} onClick={() => choose(i)}
              className={cx('flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-3 py-2', i === active ? 'bg-productivity-soft text-ink' : 'text-ink')}>
              {o.icon}
              <span className="flex-1">{o.label}{o.hint && <span className="block text-xs text-ink-muted">{o.hint}</span>}</span>
              {o.value === value && <Check aria-hidden className="size-4 text-productivity-strong" />}
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </div>
  );
}
