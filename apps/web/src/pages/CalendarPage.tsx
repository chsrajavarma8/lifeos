import { todayLocal } from '@lifeos/shared';
import { useMe } from '../lib/auth';
import { PageHeader } from '../components/ui';
import { CalendarViews } from './calendar/CalendarViews';

export function CalendarPage() {
  const me = useMe();
  const tz = me.data?.profile.timeZone ?? 'Asia/Kolkata';
  return (
    <div>
      <PageHeader title="My Calendar" description="Your events, classes and important dates. Pick a day to see everything on it." />
      <CalendarViews tz={tz} today={todayLocal(tz)} />
    </div>
  );
}
