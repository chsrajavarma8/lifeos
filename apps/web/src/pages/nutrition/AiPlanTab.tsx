import { useState } from 'react';
import { Link } from 'react-router';
import { DateTime } from 'luxon';
import { CalendarPlus, ClipboardCheck, Droplets, MessageSquareText, RefreshCw, Sparkles, UtensilsCrossed } from 'lucide-react';
import { addDays } from '@lifeos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/queries';
import { useDiary } from './useDiary';
import { Badge, Button, Card, Dropdown, ErrorState, Field, useToast } from '../../components/ui';

type Slot = 'BREAKFAST' | 'MORNING_SNACK' | 'LUNCH' | 'EVENING_SNACK' | 'DINNER';
interface Item { name: string; quantity: string; calories: number; proteinG: number; carbsG: number; fatG: number }
interface Meal { slot: Slot; time: string; durationMin: number; title: string; items: Item[]; why: string }
type Provider = 'gemini' | 'ollama' | 'saved' | 'static';
interface FoodPlan { date: string; meals: Meal[]; totals: { calories: number; proteinG: number }; waterTip: string; note: string; provider: Provider; model: string; aiNote: string | null; cached?: boolean }
interface Estimate { items: Item[]; note: string; provider: Provider; model: string; cached?: boolean }

const SLOT_LABEL: Record<Slot, string> = { BREAKFAST: 'Breakfast', MORNING_SNACK: 'Morning snack', LUNCH: 'Lunch', EVENING_SNACK: 'Evening snack', DINNER: 'Dinner' };
const kcalOf = (items: Item[]) => Math.round(items.reduce((a, i) => a + i.calories, 0));
const Shimmer = () => <div aria-hidden className="mt-4 h-40 rounded-2xl bg-white/40"><div className="shimmer h-full rounded-2xl" /></div>;
const fromWho = (p: Provider, model: string, cached?: boolean) =>
  p === 'saved' ? 'your saved results' : p === 'static' ? 'the built-in food list' : `${p === 'gemini' ? `Gemini (${model})` : `your local model (${model})`}${cached ? ', saved earlier (no new call)' : ''}`;

type Span = 'day' | 'week';
function SpanSwitch({ span, onSpan }: { span: Span; onSpan: (s: Span) => void }) {
  return (
    <div role="radiogroup" aria-label="Plan for" className="flex rounded-xl bg-white/55 p-1">
      {(['day', 'week'] as const).map((s) => (
        <button key={s} type="button" role="radio" aria-checked={span === s} onClick={() => onSpan(s)}
          className={span === s ? 'rounded-lg bg-highlight-strong px-3 py-1.5 text-sm font-semibold text-white' : 'rounded-lg px-3 py-1.5 text-sm font-semibold text-ink hover:bg-white/70'}>
          {s === 'day' ? 'One day' : 'One week'}
        </button>
      ))}
    </div>
  );
}

interface WeekDay { date: string; meals: Meal[]; totals: { calories: number; proteinG: number } }
interface WeekPlan { start: string; days: WeekDay[]; waterTip: string; note: string; provider: Provider; model: string; aiNote: string | null; cached?: boolean }

/** Seven days in one Gemini call. Look through the days, change times or leave meals out, then add the week (or one day). */
function WeekPlanCard({ today, span, onSpan, onApproved }: { today: string; span: Span; onSpan: (s: Span) => void; onApproved: (date: string) => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [start, setStart] = useState(today);
  const [request, setRequest] = useState('');
  const [plan, setPlan] = useState<WeekPlan | null>(null);
  const [pick, setPick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const ask = useMutation({ mutationFn: (fresh: boolean) => api.post<WeekPlan>('/api/ai/food-plan-week', { start, request: request || undefined, ...(fresh ? { fresh: true } : {}) }) });
  const approve = useMutation({
    mutationFn: (days: WeekDay[]) => api.post<{ added: number; days: number; date: string }>('/api/ai/food-plan-week/approve', { days: days.map((d) => ({ date: d.date, meals: d.meals.map(({ slot, time, title, items }) => ({ slot, time, title, items })) })) }),
    onSuccess: () => void qc.invalidateQueries({ predicate: (q) => { const k = String(q.queryKey[0]); return k.startsWith('/api/nutrition') || k.startsWith('/api/dashboard'); } }),
  });
  const run = (fresh = false) => { setError(null); setPlan(null); setPick(0); ask.mutate(fresh, { onSuccess: setPlan, onError: (e) => setError(e.message) }); };
  const edit = (fn: (meals: Meal[]) => Meal[]) => plan && setPlan({ ...plan, days: plan.days.map((d, i) => (i === pick ? { ...d, meals: fn(d.meals) } : d)) });
  const day = plan?.days[pick];
  const weekKcal = plan ? Math.round(plan.days.reduce((a, d) => a + d.meals.reduce((x, m) => x + kcalOf(m.items), 0), 0) / 7) : 0;
  const add = (days: WeekDay[]) => approve.mutate(days, {
    onSuccess: (r) => { toast(r.days === 1 ? `Added ${r.added} meals to ${DateTime.fromISO(r.date).toFormat('cccc')}` : `Added ${r.added} meals for ${r.days} days to your Food diary`); if (r.days > 1) setPlan(null); onApproved(r.date); },
    onError: (e) => toast(e.message),
  });
  return (
    <Card title="Plan my meals" icon={<Sparkles className="size-5" />} accent="highlight" className="lg:col-span-2"
      info="One Gemini call plans all 7 days from your settings (diet, foods to avoid, budget, targets, goal, height, latest weight, routine), your last 7 days of activity and the busy times on your calendar (times only, never titles). Nothing is saved until you add it.">
      <div className="flex flex-wrap items-end gap-3">
        <SpanSwitch span={span} onSpan={onSpan} />
        <div role="radiogroup" aria-label="Week starts" className="flex gap-1.5">
          {[today, addDays(today, 1)].map((d, i) => (
            <button key={d} type="button" role="radio" aria-checked={start === d} onClick={() => setStart(d)}
              className={start === d ? 'rounded-xl bg-productivity-strong px-3 py-2 text-sm font-semibold text-white' : 'rounded-xl bg-white/65 px-3 py-2 text-sm font-semibold text-ink hover:bg-white'}>
              {i === 0 ? 'From today' : 'From tomorrow'}
            </button>
          ))}
        </div>
        <div className="min-w-56 flex-1">
          <Field label="Anything special?" optional><input value={request} maxLength={300} onChange={(e) => setRequest(e.target.value)} placeholder="e.g. high protein, quick lunches, South Indian" /></Field>
        </div>
        <Button onClick={() => run(false)} disabled={ask.isPending}><Sparkles aria-hidden className="size-4" />{ask.isPending ? 'Planning the week…' : plan ? 'Plan again' : 'Plan my week'}</Button>
      </div>
      <p className="mt-2 text-xs text-ink-muted">A week takes a little longer than a day (one request). <Link to="/settings?tab=fitness" className="font-semibold text-productivity-strong hover:underline">Settings</Link> make plans better.</p>

      {ask.isPending && <Shimmer />}
      {error && <div className="mt-4"><ErrorState message={error} onRetry={() => run(false)} /></div>}
      {plan && day && (
        <div className="mt-5 space-y-4">
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <Badge tone="estimated">Estimated</Badge>
            <span className="font-semibold text-ink">About {weekKcal} kcal a day</span>
            <span className="text-ink-muted">· {DateTime.fromISO(plan.days[0]!.date).toFormat('d LLL')} – {DateTime.fromISO(plan.days[6]!.date).toFormat('d LLL')}</span>
          </p>
          <div role="tablist" aria-label="Days" className="scroll-thin flex gap-1.5 overflow-x-auto pb-1">
            {plan.days.map((d, i) => (
              <button key={d.date} type="button" role="tab" aria-selected={pick === i} onClick={() => setPick(i)}
                className={pick === i ? 'shrink-0 rounded-xl bg-highlight-strong px-3 py-1.5 text-left text-white' : 'shrink-0 rounded-xl bg-white/65 px-3 py-1.5 text-left text-ink hover:bg-white'}>
                <span className="block text-sm font-semibold">{d.date === today ? 'Today' : DateTime.fromISO(d.date).toFormat('ccc d')}</span>
                <span className={pick === i ? 'block text-[11px] text-white/85' : 'block text-[11px] text-ink-muted'}>{d.meals.reduce((a, m) => a + kcalOf(m.items), 0)} kcal</span>
              </button>
            ))}
          </div>
          <ol role="tabpanel" aria-label={DateTime.fromISO(day.date).toFormat('cccc d LLL')} className="relative space-y-2 border-l-2 border-white/80 pl-5">
            {day.meals.length === 0 && <li className="text-sm text-ink-muted">All meals left out for this day.</li>}
            {day.meals.map((m, i) => (
              <li key={`${day.date}${m.slot}${i}`} className="relative rounded-2xl bg-white/65 p-3">
                <span aria-hidden className="absolute -left-[27px] top-4 size-3 rounded-full border-2 border-white bg-highlight-strong" />
                <div className="flex flex-wrap items-center gap-2">
                  <input type="time" aria-label={`${SLOT_LABEL[m.slot]} time`} value={m.time} onChange={(e) => edit((ms) => ms.map((x, j) => (j === i ? { ...x, time: e.target.value } : x)))} className="!w-auto !py-1 font-semibold tabular-nums" />
                  <span className="font-semibold text-ink">{SLOT_LABEL[m.slot]}: {m.title}</span>
                  <span className="ml-auto text-sm tabular-nums text-ink-muted">~{kcalOf(m.items)} kcal</span>
                  <button type="button" onClick={() => edit((ms) => ms.filter((_, j) => j !== i))} className="text-xs font-semibold text-ink-muted hover:text-danger" aria-label={`Leave out ${SLOT_LABEL[m.slot]}`}>Leave out</button>
                </div>
                <ul className="mt-1.5 grid gap-x-4 text-sm text-ink sm:grid-cols-2">
                  {m.items.map((it, k) => <li key={k} className="flex justify-between gap-2"><span>{it.name} <span className="text-ink-muted">({it.quantity})</span></span><span className="tabular-nums text-ink-muted">{Math.round(it.calories)}</span></li>)}
                </ul>
              </li>
            ))}
          </ol>
          {plan.waterTip && <p className="flex items-center gap-2 text-sm text-ink"><Droplets aria-hidden className="size-4 text-[#2563eb]" />{plan.waterTip}</p>}
          <p className="text-xs text-ink-muted">From {fromWho(plan.provider, plan.model, plan.cached)}.{plan.aiNote ? ` ${plan.aiNote}` : ''} {plan.note} Not medical advice; for health conditions or special diets, talk to a doctor or dietitian.</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={approve.isPending || plan.days.every((d) => d.meals.length === 0)} onClick={() => add(plan.days.filter((d) => d.meals.length > 0))}>
              <ClipboardCheck aria-hidden className="size-4" />{approve.isPending ? 'Adding…' : 'Add the whole week to my food'}
            </Button>
            <Button variant="ghost" disabled={approve.isPending || day.meals.length === 0} onClick={() => add([day])}>
              <CalendarPlus aria-hidden className="size-4" />Add {day.date === today ? 'today' : DateTime.fromISO(day.date).toFormat('cccc')} only
            </Button>
            <Button variant="ghost" onClick={() => run(true)} disabled={ask.isPending}><RefreshCw aria-hidden className="size-4" />Try another week</Button>
          </div>
          <p className="text-xs text-ink-faint">Adding a day again replaces the plan you added earlier for that day. Food you logged yourself stays.</p>
        </div>
      )}
    </Card>
  );
}

function FoodPlanCard({ today, span, onSpan, onApproved }: { today: string; span: Span; onSpan: (s: Span) => void; onApproved: (date: string) => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [date, setDate] = useState(today);
  const [request, setRequest] = useState('');
  const [plan, setPlan] = useState<FoodPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Only on a button press; the same day and request is answered from the saved plan (no new Gemini call).
  const ask = useMutation({ mutationFn: (fresh: boolean) => api.post<FoodPlan>('/api/ai/food-plan', { date, request: request || undefined, ...(fresh ? { fresh: true } : {}) }) });
  const approve = useMutation({
    mutationFn: (p: FoodPlan) => api.post<{ added: number; date: string }>('/api/ai/food-plan/approve', { date: p.date, meals: p.meals }),
    onSuccess: () => void qc.invalidateQueries({ predicate: (q) => { const k = String(q.queryKey[0]); return k.startsWith('/api/nutrition') || k.startsWith('/api/dashboard'); } }),
  });
  const run = (fresh = false) => { setError(null); setPlan(null); ask.mutate(fresh, { onSuccess: setPlan, onError: (e) => setError(e.message) }); };
  const setTime = (i: number, time: string) => plan && setPlan({ ...plan, meals: plan.meals.map((m, j) => (j === i ? { ...m, time } : m)) });
  const drop = (i: number) => plan && setPlan({ ...plan, meals: plan.meals.filter((_, j) => j !== i) });
  const days = [today, addDays(today, 1), addDays(today, 2)];

  return (
    <Card title="Plan my meals" icon={<Sparkles className="size-5" />} accent="highlight" className="lg:col-span-2"
      info="Gemini reads your settings (diet, foods to avoid, budget, targets, goal, height, latest weight, routine and meal times), your last 7 days of activity and the busy times on your calendar (times only, never titles). Nothing is saved until you approve it; then the meals go into your Food diary for that day.">
      <div className="flex flex-wrap items-end gap-3">
        <SpanSwitch span={span} onSpan={onSpan} />
        <div role="radiogroup" aria-label="Day to plan" className="flex gap-1.5">
          {days.map((d, i) => (
            <button key={d} type="button" role="radio" aria-checked={date === d} onClick={() => setDate(d)}
              className={date === d ? 'rounded-xl bg-productivity-strong px-3 py-2 text-sm font-semibold text-white' : 'rounded-xl bg-white/65 px-3 py-2 text-sm font-semibold text-ink hover:bg-white'}>
              {i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : DateTime.fromISO(d).toFormat('ccc d')}
            </button>
          ))}
        </div>
        <div className="min-w-56 flex-1">
          <Field label="Anything special?" optional><input value={request} maxLength={300} onChange={(e) => setRequest(e.target.value)} placeholder="e.g. high protein, quick lunch, South Indian" /></Field>
        </div>
        <Button onClick={() => run(false)} disabled={ask.isPending}><Sparkles aria-hidden className="size-4" />{ask.isPending ? 'Planning…' : plan ? 'Plan again' : 'Plan my meals'}</Button>
      </div>
      <p className="mt-2 text-xs text-ink-muted">Fill in Settings → Health &amp; fitness (diet, foods to avoid, budget) and Routine (meal times) for better plans. <Link to="/settings?tab=fitness" className="font-semibold text-productivity-strong hover:underline">Open settings</Link></p>

      {ask.isPending && <Shimmer />}
      {error && <div className="mt-4"><ErrorState message={error} onRetry={() => run(false)} /></div>}
      {plan && (
        <div className="mt-5 space-y-4">
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <Badge tone="estimated">Estimated</Badge>
            <span className="font-semibold text-ink">{plan.meals.reduce((a, m) => a + kcalOf(m.items), 0)} kcal</span>
            <span className="text-ink-muted">· {Math.round(plan.meals.reduce((a, m) => a + m.items.reduce((x, i) => x + i.proteinG, 0), 0))} g protein · {DateTime.fromISO(plan.date).toFormat('cccc d LLL')}</span>
          </p>
          <ol className="relative space-y-3 border-l-2 border-white/80 pl-5">
            {plan.meals.map((m, i) => (
              <li key={`${m.slot}${i}`} className="relative rounded-2xl bg-white/65 p-4">
                <span aria-hidden className="absolute -left-[27px] top-5 size-3 rounded-full border-2 border-white bg-highlight-strong" />
                <div className="flex flex-wrap items-center gap-2">
                  <input type="time" aria-label={`${SLOT_LABEL[m.slot]} time`} value={m.time} onChange={(e) => setTime(i, e.target.value)} className="!w-auto !py-1 font-semibold tabular-nums" />
                  <span className="font-semibold text-ink">{SLOT_LABEL[m.slot]}: {m.title}</span>
                  <span className="ml-auto text-sm tabular-nums text-ink-muted">~{kcalOf(m.items)} kcal</span>
                  <button type="button" onClick={() => drop(i)} className="text-xs font-semibold text-ink-muted hover:text-danger" aria-label={`Leave out ${SLOT_LABEL[m.slot]}`}>Leave out</button>
                </div>
                <ul className="mt-2 grid gap-x-4 text-sm text-ink sm:grid-cols-2">
                  {m.items.map((it, k) => <li key={k} className="flex justify-between gap-2"><span>{it.name} <span className="text-ink-muted">({it.quantity})</span></span><span className="tabular-nums text-ink-muted">{Math.round(it.calories)}</span></li>)}
                </ul>
                {m.why && <p className="mt-2 text-xs text-ink-muted">{m.why}</p>}
              </li>
            ))}
          </ol>
          {plan.waterTip && <p className="flex items-center gap-2 text-sm text-ink"><Droplets aria-hidden className="size-4 text-[#2563eb]" />{plan.waterTip}</p>}
          <p className="text-xs text-ink-muted">From {fromWho(plan.provider, plan.model, plan.cached)}.{plan.aiNote ? ` ${plan.aiNote}` : ''} {plan.note} Not medical advice; for health conditions or special diets, talk to a doctor or dietitian.</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={approve.isPending || plan.meals.length === 0}
              onClick={() => approve.mutate(plan, { onSuccess: (r) => { toast(`Added ${r.added} meals to your Food diary`); setPlan(null); onApproved(r.date); }, onError: (e) => toast(e.message) })}>
              <ClipboardCheck aria-hidden className="size-4" />{approve.isPending ? 'Adding…' : 'Approve and add to my food'}
            </Button>
            <Button variant="ghost" onClick={() => run(true)} disabled={ask.isPending}><RefreshCw aria-hidden className="size-4" />Try another plan</Button>
          </div>
          <p className="text-xs text-ink-faint">Approving again for the same day replaces the earlier approved plan. Food you logged yourself stays.</p>
        </div>
      )}
    </Card>
  );
}

function DescribeMealCard({ today, onAdded }: { today: string; onAdded: (date: string) => void }) {
  const toast = useToast();
  const diary = useDiary();
  const [text, setText] = useState('');
  const [slot, setSlot] = useState<Slot>(() => { const h = new Date().getHours(); return h < 11 ? 'BREAKFAST' : h < 16 ? 'LUNCH' : h < 19 ? 'EVENING_SNACK' : 'DINNER'; });
  const [est, setEst] = useState<Estimate | null>(null);
  const [keep, setKeep] = useState<boolean[]>([]);
  const [error, setError] = useState<string | null>(null);
  const ask = useMutation({ mutationFn: () => api.post<Estimate>('/api/ai/meal-estimate', { text }) });
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!est) return;
    setSaving(true);
    try {
      for (const [i, it] of est.items.entries()) {
        if (!keep[i]) continue;
        await diary.add(today, slot, { custom: { name: `${it.name} (${it.quantity})`.slice(0, 100), calories: Math.round(it.calories), proteinG: it.proteinG, carbsG: it.carbsG, fatG: it.fatG, fibreG: 0 } });
      }
      toast(`Added to ${SLOT_LABEL[slot].toLowerCase()}`);
      setEst(null); setText('');
      onAdded(today);
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not add'); } finally { setSaving(false); }
  };
  return (
    <Card title="Describe a meal" icon={<MessageSquareText className="size-5" />} accent="health"
      info="Type what you ate; Gemini estimates each item. Review and untick anything wrong before adding it to today's diary.">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); setError(null); setEst(null); ask.mutate(undefined, { onSuccess: (r) => { setEst(r); setKeep(r.items.map(() => true)); }, onError: (er) => setError(er.message) }); }}>
        <Field label="What did you eat?"><textarea rows={2} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder="e.g. 3 idli with sambar and coconut chutney, filter coffee" /></Field>
        <Button type="submit" disabled={ask.isPending || text.trim().length < 3}>{ask.isPending ? 'Estimating…' : 'Estimate'}</Button>
      </form>
      {ask.isPending && <Shimmer />}
      {error && <div className="mt-3"><ErrorState message={error} /></div>}
      {est && (
        <div className="mt-4 space-y-3">
          <ul className="space-y-1.5">
            {est.items.map((it, i) => (
              <li key={i}>
                <label className="flex items-center gap-3 rounded-xl bg-white/65 px-3 py-2 text-sm">
                  <input type="checkbox" checked={keep[i] ?? false} onChange={(e) => setKeep(keep.map((k, j) => (j === i ? e.target.checked : k)))} className="size-4 accent-[#6d28d9]" />
                  <span className="flex-1">{it.name} <span className="text-ink-muted">({it.quantity})</span></span>
                  <span className="tabular-nums text-ink-muted">{Math.round(it.calories)} kcal · {Math.round(it.proteinG)} g P</span>
                </label>
              </li>
            ))}
          </ul>
          <p className="text-xs text-ink-muted"><Badge tone="estimated">Estimated</Badge> {est.note} From {fromWho(est.provider, est.model, est.cached)}.</p>
          <div className="flex flex-wrap items-end gap-2">
            <Dropdown label="Add to" hideLabel={false} value={slot} options={(Object.keys(SLOT_LABEL) as Slot[]).map((s) => ({ value: s, label: SLOT_LABEL[s] }))} onChange={setSlot} />
            <Button disabled={saving || !keep.some(Boolean)} onClick={() => void save()}><UtensilsCrossed aria-hidden className="size-4" />{saving ? 'Adding…' : `Add ${est.items.filter((_, i) => keep[i]).reduce((a, it) => a + Math.round(it.calories), 0)} kcal to today`}</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

export function AiPlanTab({ today, onApproved }: { today: string; onApproved: (date: string) => void }) {
  const [span, setSpan] = useState<Span>('day');
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
      {span === 'week'
        ? <WeekPlanCard today={today} span={span} onSpan={setSpan} onApproved={onApproved} />
        : <FoodPlanCard today={today} span={span} onSpan={setSpan} onApproved={onApproved} />}
      <DescribeMealCard today={today} onAdded={onApproved} />
    </div>
  );
}
