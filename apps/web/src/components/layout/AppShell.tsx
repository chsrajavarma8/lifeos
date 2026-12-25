import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { OfflineNotice } from './OfflineNotice';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { LogOut, MoreHorizontal } from 'lucide-react';
import { en } from '../../i18n/en';
import { useLogout, useMe } from '../../lib/auth';
import { cx } from '../ui/cx';
import { Modal } from '../ui/Modal';
import { NAV_GROUPS, NAV_ITEMS, type NavItem, type NavTone } from './nav';
import { Reminders } from './Reminders';
import { useApi } from '../../lib/queries';
import type { Preferences } from '../../lib/types';

const TILE: Record<NavTone, { idle: string; active: string }> = {
  productivity: { idle: 'bg-productivity/25 text-productivity-strong', active: 'bg-productivity text-ink' },
  fitness: { idle: 'bg-fitness/35 text-fitness-strong', active: 'bg-fitness text-ink' },
  health: { idle: 'bg-health/55 text-health-strong', active: 'bg-health text-ink' },
  highlight: { idle: 'bg-highlight/60 text-highlight-strong', active: 'bg-highlight text-ink' },
  neutral: { idle: 'bg-white/70 text-ink-muted', active: 'bg-ink text-white' },
};

/** Row link, used in the mobile "More" sheet. */
function SideLink({ item, onClick }: { item: NavItem; onClick?: () => void }) {
  return (
    <NavLink to={item.to} end={item.to === '/'} onClick={onClick}
      className={({ isActive }) => cx('flex items-center gap-3 rounded-xl p-1.5 text-sm font-medium', isActive ? 'bg-white/85 font-semibold text-ink' : 'text-ink-muted hover:bg-white/50 hover:text-ink')}>
      {({ isActive }) => (
        <>
          <span className={cx('grid size-8 shrink-0 place-items-center rounded-lg', isActive ? TILE[item.tone].active : TILE[item.tone].idle)}><item.icon aria-hidden className="size-[18px]" /></span>
          <span className="truncate">{item.label}</span>
        </>
      )}
    </NavLink>
  );
}

/** Desktop dock item: an icon tile; its name appears beside it on hover or keyboard focus. */
function DockLink({ item }: { item: NavItem }) {
  return (
    <NavLink to={item.to} end={item.to === '/'} aria-label={item.label}
      className={({ isActive }) => cx('group relative grid size-12 place-items-center rounded-2xl transition-[transform,background-color] duration-150 hover:scale-110 focus-visible:scale-110 motion-reduce:hover:scale-100',
        isActive ? 'bg-white shadow-[0_6px_16px_-6px_rgb(64_52_170/0.45)]' : 'hover:bg-white/60')}>
      {({ isActive }) => (
        <>
          <span className={cx('grid size-9 place-items-center rounded-xl', isActive ? TILE[item.tone].active : TILE[item.tone].idle)}><item.icon aria-hidden className="size-5" /></span>
          {isActive && <span aria-hidden className="absolute -left-2 top-1/2 h-5 w-1 -translate-y-1/2 rounded-full bg-productivity-strong" />}
          <span aria-hidden className="pointer-events-none absolute left-full top-1/2 z-10 ml-3 -translate-y-1/2 whitespace-nowrap rounded-lg bg-ink px-2.5 py-1 text-xs font-semibold text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">{item.label}</span>
        </>
      )}
    </NavLink>
  );
}

export function AppShell() {
  const me = useMe();
  const logout = useLogout();
  const [moreOpen, setMoreOpen] = useState(false);
  const location = useLocation();
  const mobileMain = NAV_ITEMS.filter((i) => i.mobileMain).slice(0, 4);
  const hasMore = NAV_ITEMS.length > mobileMain.length;
  const prefs = useApi<Preferences>('/api/settings/preferences');
  const animations = prefs.data?.animationsEnabled ?? true;
  useEffect(() => { document.documentElement.classList.toggle('motion-off', !animations); }, [animations]);

  return (
    <div className="min-h-dvh lg:pl-24">
      <a href="#main" className="sr-only-focusable fixed left-3 top-3 z-50 rounded-xl bg-white px-4 py-2 font-semibold shadow">
        {en.app.skipToContent}
      </a>

      {/* Desktop: a floating glass dock, centred on the left edge. */}
      <nav aria-label={en.nav.main} className="no-print fixed left-4 top-1/2 z-40 hidden -translate-y-1/2 lg:block">
        <div className="glass-strong flex flex-col items-center gap-1 !rounded-[1.75rem] p-2">
          {NAV_GROUPS.map((g, gi) => (
            <ul key={g.key} className={cx('flex flex-col items-center gap-1', gi > 0 && 'mt-1 border-t border-ink/10 pt-2')}>
              {NAV_ITEMS.filter((i) => i.group === g.key).map((item) => <li key={item.to}><DockLink item={item} /></li>)}
            </ul>
          ))}
          {me.data?.mode === 'multi' && (
            <button type="button" onClick={() => logout.mutate()} aria-label={en.nav.signOut} title={en.nav.signOut}
              className="mt-1 grid size-12 place-items-center rounded-2xl text-ink-muted hover:bg-white/60 hover:text-ink">
              <LogOut aria-hidden className="size-5" />
            </button>
          )}
        </div>
      </nav>

      <Reminders tz={me.data?.profile.timeZone ?? 'Asia/Kolkata'} />
      <OfflineNotice />
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-7xl px-4 pb-28 pt-5 focus:outline-none sm:px-6 lg:px-8 lg:pb-12 lg:pt-8">
        {/* A crash on one page shows a message there; moving to another page clears it. */}
        <ErrorBoundary resetKey={location.pathname}><Outlet /></ErrorBoundary>
      </main>

      {/* Mobile: a floating dock at the bottom, up to 4 main items plus More. */}
      <nav aria-label={en.nav.main} className="no-print fixed inset-x-2 bottom-2 z-40 lg:hidden">
        <ul className="glass-strong mx-auto flex max-w-lg rounded-2xl pb-[env(safe-area-inset-bottom)]">
          {mobileMain.map((item) => (
            <li key={item.to} className="flex-1">
              <NavLink to={item.to} end={item.to === '/'}
                className={({ isActive }) => cx('flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium', isActive ? 'text-ink' : 'text-ink-muted')}>
                {({ isActive }) => (
                  <>
                    <span className={cx('grid size-7 place-items-center rounded-lg', isActive ? TILE[item.tone].active : '')}><item.icon aria-hidden className="size-5" /></span>
                    {item.label}
                  </>
                )}
              </NavLink>
            </li>
          ))}
          {hasMore && (
            <li className="flex-1">
              <button type="button" onClick={() => setMoreOpen(true)} aria-haspopup="dialog"
                className="flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-xs font-medium text-ink-muted">
                <span className="grid size-7 place-items-center"><MoreHorizontal aria-hidden className="size-5" /></span>
                {en.nav.more}
              </button>
            </li>
          )}
        </ul>
      </nav>

      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title={en.nav.moreTitle}>
        <ul className="grid grid-cols-2 gap-2" key={location.pathname}>
          {NAV_ITEMS.map((item) => <li key={item.to}><SideLink item={item} onClick={() => setMoreOpen(false)} /></li>)}
          {me.data?.mode === 'multi' && (
            <li>
              <button type="button" onClick={() => logout.mutate()} className="flex w-full items-center gap-3 rounded-xl p-1.5 text-sm font-medium text-ink-muted hover:bg-white/50">
                <span className="grid size-8 place-items-center"><LogOut aria-hidden className="size-[18px]" /></span>{en.nav.signOut}
              </button>
            </li>
          )}
        </ul>
      </Modal>
    </div>
  );
}
