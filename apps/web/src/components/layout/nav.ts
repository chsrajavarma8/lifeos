import { Apple, CalendarDays, Dumbbell, HeartPulse, ListChecks, LayoutDashboard, NotebookPen, Repeat, Settings, type LucideIcon } from 'lucide-react';
import { en } from '../../i18n/en';

export type NavGroup = 'plan' | 'track' | 'you';
export type NavTone = 'productivity' | 'fitness' | 'health' | 'highlight' | 'neutral';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  group: NavGroup;
  /** Colour of the icon tile. */
  tone: NavTone;
  /** Shown directly in the mobile bottom bar (max 4); the rest go under More. */
  mobileMain?: boolean;
}

export const NAV_GROUPS: Array<{ key: NavGroup; label: string }> = [
  { key: 'plan', label: 'Plan' },
  { key: 'track', label: 'Track' },
  { key: 'you', label: 'You' },
];

/** Only pages that exist are listed; each build phase adds its pages here. */
export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: en.nav.dashboard, icon: LayoutDashboard, group: 'plan', tone: 'productivity', mobileMain: true },
  { to: '/calendar', label: 'My Calendar', icon: CalendarDays, group: 'plan', tone: 'productivity', mobileMain: true },
  { to: '/planner', label: 'Daily Planner', icon: ListChecks, group: 'plan', tone: 'productivity', mobileMain: true },
  { to: '/health', label: 'Health', icon: HeartPulse, group: 'track', tone: 'health', mobileMain: true },
  { to: '/fitness', label: 'Fitness', icon: Dumbbell, group: 'track', tone: 'fitness' },
  { to: '/nutrition', label: 'Nutrition', icon: Apple, group: 'track', tone: 'highlight' },
  { to: '/habits', label: 'Habits', icon: Repeat, group: 'track', tone: 'health' },
  { to: '/mind', label: 'Clear your mind', icon: NotebookPen, group: 'you', tone: 'productivity' },
  { to: '/settings', label: en.nav.settings, icon: Settings, group: 'you', tone: 'neutral' },
];
