import { useSearchParams } from 'react-router';
import { todayLocal } from '@lifeos/shared';
import { useMe } from '../lib/auth';
import { PageHeader, TabPanel, Tabs } from '../components/ui';
import { WaterTab } from './health/WaterTab';
import { BodyTab } from './health/BodyTab';
import { WalkingTab } from './health/WalkingTab';

const TABS = [
  { key: 'water', label: 'Water' },
  { key: 'walking', label: 'Steps & walks' },
  { key: 'body', label: 'Body & mood' },
] as const;
type TabKey = (typeof TABS)[number]['key'];

export function HealthPage() {
  const me = useMe();
  const tz = me.data?.profile.timeZone ?? 'Asia/Kolkata';
  const today = todayLocal(tz);
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t.key === params.get('tab'))?.key ?? 'water') as TabKey;
  return (
    <div className="space-y-6">
      <PageHeader title="Health" description="Water, steps, active energy and body measurements. Empty days show as no data, never as zero." />
      <Tabs label="Health sections" items={[...TABS]} value={tab} onChange={(k) => setParams({ tab: k }, { replace: true })} />
      <TabPanel id={tab}>
        {tab === 'water' && <WaterTab today={today} />}
        {tab === 'walking' && <WalkingTab today={today} />}
        {tab === 'body' && <BodyTab today={today} />}
      </TabPanel>
    </div>
  );
}
