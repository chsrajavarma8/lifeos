import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { cx } from './cx';

export interface DropdownOption<V extends string> { value: V; label: string; hint?: string; icon?: ReactNode }

/**
 * A select-style menu. The list is drawn in a layer above the page (never cut off by a card), placed under
 * the button or above it when there is no room. Opens by growing and sliding from the button with a slight
 * spring, items fading in one after another, and fades out on close (transform and opacity only; none with
 * reduced motion). Closes on an outside click, Escape or Tab. Keys: arrows, Home,
 * End, Enter/Space, and typing a letter to jump.
 */
export function Dropdown<V extends string>({ label, value, options, onChange, className, hideLabel = true, align = 'start', buttonId, buttonClassName, disabled, buttonProps }: {
  label: string; value: V; options: Array<DropdownOption<V>>; onChange: (v: V) => void; className?: string; hideLabel?: boolean; align?: 'start' | 'end';
  /** For use as a form field (Select): the id a <label htmlFor> points at, the field look, and aria attributes. */
  buttonId?: string; buttonClassName?: string; disabled?: boolean; buttonProps?: Record<string, unknown>;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const [active, setActive] = useState(0);
  const [host, setHost] = useState<HTMLElement | null>(null);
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

  const closing = useRef<number | undefined>(undefined);
  const close = useCallback((focusButton = true) => {
    // Play the fade-out, then remove the list.
    setShown(false);
    window.clearTimeout(closing.current);
    closing.current = window.setTimeout(() => setOpen(false), 140);
    if (focusButton) button.current?.focus();
  }, []);
  useEffect(() => () => window.clearTimeout(closing.current), []);

  const openMenu = (at?: number) => {
    if (disabled) return;
    window.clearTimeout(closing.current);
    if (open) { setShown(true); list.current?.focus(); return; } // reopened while fading out
    // Inside an open dialog, the list must live in the dialog (the rest of the page is inert).
    setHost(button.current?.closest('dialog') ?? document.body);
    place();
    setActive(at ?? Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };

  useLayoutEffect(() => {
    if (!open) return;
    // Show in the top layer: above an open <dialog>, never clipped by it (Popover API where supported).
    const el = list.current as (HTMLUListElement & { showPopover?: () => void }) | null;
    if (el?.showPopover && !el.matches(':popover-open')) { try { el.showPopover(); } catch { /* fixed position still works */ } }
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

  const choose = (i: number) => { const o = options[i]; if (o && o.value !== value) onChange(o.value); close(); };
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
      {label && <span id={`${id}-label`} className={hideLabel ? 'sr-only' : 'text-xs font-semibold text-ink-muted'}>{label}</span>}
      <button ref={button} id={buttonId} type="button" aria-haspopup="listbox" aria-expanded={open && shown} disabled={disabled}
        {...(buttonId ? {} : { 'aria-labelledby': `${id}-label ${id}-value` })} {...buttonProps}
        onClick={() => (open && shown ? close() : openMenu())} onKeyDown={onButtonKey}
        className={buttonClassName
          ? cx('dropdown-button flex min-w-0 items-center gap-2 text-left disabled:opacity-60', buttonClassName)
          : 'dropdown-button inline-flex h-10 min-w-0 items-center gap-2 rounded-xl border border-white/80 bg-white/70 px-3 text-sm font-semibold text-ink shadow-sm hover:bg-white focus-visible:outline-2 focus-visible:outline-productivity-strong disabled:opacity-60'}>
        {current?.icon}
        <span id={`${id}-value`} className="min-w-0 flex-1 truncate">{current?.label}</span>
        <ChevronDown aria-hidden className={cx('ml-auto size-4 shrink-0 text-ink-muted transition-transform duration-200', open && shown && 'rotate-180')} />
      </button>
      {open && pos && host && createPortal(
        <ul ref={list} popover="manual" role="listbox" tabIndex={-1} aria-labelledby={buttonId ?? `${id}-label`} aria-activedescendant={`${id}-o${active}`} onKeyDown={onListKey}
          style={{ inset: 'auto', margin: 0, top: pos.top, left: pos.left, minWidth: pos.minWidth }}
          data-state={shown ? 'open' : 'closed'} data-side={pos.above ? 'top' : 'bottom'}
          className="dropdown-menu fixed z-[60] max-h-80 overflow-y-auto rounded-xl border border-line bg-white p-1 text-sm shadow-xl outline-none">
          {options.map((o, i) => (
            <li key={`${o.value}${i}`} id={`${id}-o${i}`} role="option" aria-selected={o.value === value}
              onPointerEnter={() => setActive(i)} onClick={() => choose(i)}
              style={{ animationDelay: `${Math.min(i, 8) * 22}ms` }}
              className={cx('dropdown-item flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-3 py-2 transition-colors duration-100', i === active ? 'bg-productivity-soft text-ink' : 'text-ink')}>
              {o.icon}
              <span className="flex-1">{o.label}{o.hint && <span className="block text-xs text-ink-muted">{o.hint}</span>}</span>
              {o.value === value && <Check aria-hidden className="dropdown-check size-4 text-productivity-strong" />}
            </li>
          ))}
        </ul>,
        host,
      )}
    </div>
  );
}
