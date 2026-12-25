import { useSearchParams } from 'react-router';
import { todayLocal } from '@lifeos/shared';
import { useMe } from '../lib/auth';
import { PageHeader, TabPanel, Tabs } from '../components/ui';
import { DiaryTab } from './nutrition/DiaryTab';
import { GroceriesTab, PlanTab } from './nutrition/PlanTab';
import { FoodsTab } from './nutrition/FoodsTab';
import { AiPlanTab } from './nutrition/AiPlanTab';

const TABS = [
  { key: 'ai', label: 'Plan with Gemini' },
  { key: 'diary', label: 'Food diary' },
  { key: 'plan', label: 'Weekly plan' },
  { key: 'groceries', label: 'Groceries' },
  { key: 'foods', label: 'Foods' },
] as const;
type TabKey = (typeof TABS)[number]['key'];

export function NutritionPage() {
  const me = useMe();
  const today = todayLocal(me.data?.profile.timeZone ?? 'Asia/Kolkata');
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t.key === params.get('tab'))?.key ?? 'diary') as TabKey;
  return (
    <div className="space-y-6">
      <PageHeader title="Nutrition" description="Meals by time of day, a weekly plan and a grocery list. Every nutrition number is an estimate." />
      <Tabs label="Nutrition sections" items={[...TABS]} value={tab} onChange={(k) => setParams({ tab: k }, { replace: true })} />
      <TabPanel id={tab}>
        {tab === 'ai' && <AiPlanTab today={today} />}
        {tab === 'diary' && <DiaryTab today={today} />}
        {tab === 'plan' && <PlanTab today={today} />}
        {tab === 'groceries' && <GroceriesTab today={today} />}
        {tab === 'foods' && <FoodsTab />}
      </TabPanel>
    </div>
  );
}
