import { useSearchParams } from 'react-router';
import { localDateSchema, todayLocal } from '@lifeos/shared';
import { useMe } from '../lib/auth';
import { PageHeader, TabPanel, Tabs } from '../components/ui';
import { DiaryTab } from './nutrition/DiaryTab';
import { FoodListTab } from './nutrition/FoodListTab';
import { AiPlanTab } from './nutrition/AiPlanTab';

const TABS = [
  { key: 'today', label: 'Today' },
  { key: 'list', label: 'Food list' },
  { key: 'ai', label: 'Plan with Gemini' },
] as const;
type TabKey = (typeof TABS)[number]['key'];
/** Old links (?tab=diary, ?tab=foods) still land in the right place. */
const ALIAS: Record<string, TabKey> = { diary: 'today', foods: 'list', plan: 'ai', groceries: 'list' };

/** Food: one place for everything you eat, plan and look up. */
export function NutritionPage() {
  const me = useMe();
  const tz = me.data?.profile.timeZone ?? 'Asia/Kolkata';
  const today = todayLocal(tz);
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab') ?? 'today';
  const tab = (TABS.find((t) => t.key === raw)?.key ?? ALIAS[raw] ?? 'today') as TabKey;
  const dateParam = params.get('date');
  const date = dateParam && localDateSchema.safeParse(dateParam).success ? dateParam : today;
  const go = (next: { tab?: TabKey; date?: string }) => {
    const p: Record<string, string> = { tab: next.tab ?? tab };
    const d = next.date ?? date;
    if (d !== today) p.date = d;
    setParams(p, { replace: true });
  };
  return (
    <div className="space-y-3">
      <PageHeader title="Food" description="What you eat today, the South Indian food list and meal plans. Nutrition numbers are approximate." />
      <Tabs label="Food sections" items={[...TABS]} value={tab} onChange={(k) => go({ tab: k })} />
      <TabPanel id={tab}>
        {tab === 'today' && <DiaryTab today={today} date={date} onDate={(d) => go({ date: d })} timeZone={tz} />}
        {tab === 'list' && <FoodListTab today={today} />}
        {tab === 'ai' && <AiPlanTab today={today} onApproved={(d) => go({ tab: 'today', date: d })} />}
      </TabPanel>
    </div>
  );
}
