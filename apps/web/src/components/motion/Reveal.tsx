import { useEffect, useRef, type CSSProperties, type ElementType, type ReactNode } from 'react';
import { cx } from '../ui/cx';

/** Fades and lifts its content in the first time it scrolls into view. Bars inside (.bar-fill) fill at the same time. */
export function Reveal({ as: Tag = 'div', delay = 0, className, children, ...rest }: { as?: ElementType; delay?: number; className?: string; children: ReactNode } & Record<string, unknown>) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { el.dataset.shown = 'true'; return; }
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { (e.target as HTMLElement).dataset.shown = 'true'; io.unobserve(e.target); }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <Tag ref={ref} className={cx('reveal', className)} style={{ '--reveal-delay': `${delay}ms` } as CSSProperties} {...rest}>{children}</Tag>;
}
