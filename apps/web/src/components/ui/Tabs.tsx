import { useRef, type KeyboardEvent } from 'react';
import { cx } from './cx';

export interface TabItem<K extends string> { key: K; label: string }

/** Accessible tablist with arrow-key navigation. The caller renders the active panel. */
export function Tabs<K extends string>({ items, value, onChange, label }: { items: TabItem<K>[]; value: K; onChange: (k: K) => void; label: string }) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  function onKey(e: KeyboardEvent, i: number) {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const next = (i + dir + items.length) % items.length;
    onChange(items[next]!.key);
    refs.current[next]?.focus();
  }
  return (
    <div role="tablist" aria-label={label} className="glass no-print mb-3 flex gap-1 overflow-x-auto !rounded-2xl p-1">
      {items.map((t, i) => (
        <button
          key={t.key}
          ref={(el) => { refs.current[i] = el; }}
          role="tab"
          id={`tab-${t.key}`}
          aria-selected={value === t.key}
          aria-controls={`panel-${t.key}`}
          tabIndex={value === t.key ? 0 : -1}
          onClick={() => onChange(t.key)}
          onKeyDown={(e) => onKey(e, i)}
          className={cx(
            'min-h-10 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold transition-colors',
            value === t.key ? 'bg-white text-ink shadow-[0_2px_8px_-2px_rgb(64_52_170/0.25)]' : 'text-ink-muted hover:bg-white/55 hover:text-ink',
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function TabPanel({ id, children }: { id: string; children: React.ReactNode }) {
  return <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`}>{children}</div>;
}
