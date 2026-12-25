import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Check, ChevronLeft, Plus, Trash2 } from 'lucide-react';
import { ONBOARDING_STEPS, type OnboardingStep } from '@lifeos/shared';
import { api, formValues, useApi, useSubmit } from '../lib/queries';
import type { OnboardingState, Preferences, Profile } from '../lib/types';
import { Button, CheckboxGroup, ErrorState, Field, Loading, Select } from '../components/ui';
import { cx } from '../components/ui/cx';
import { TIME_ZONES, WEEKDAYS } from '../lib/constants';

const STEP_META: Record<OnboardingStep, { title: string; why: string }> = {
  profile: { title: 'About you', why: 'Used for your time zone, greetings and body measurements.' },
  routine: { title: 'Your routine', why: 'The planner uses these times so it never schedules over sleep, classes or meals.' },
  health: { title: 'Health and fitness', why: 'A workout plan is only suggested once your level, goal and equipment are known.' },
  habits: { title: 'Habits and targets', why: 'Targets are personal settings you can change any time, not medical advice.' },
  calendar: { title: 'Calendar', why: 'Your Google events help find free time. Nothing is written to Google without your approval.' },
  goals: { title: 'Goals for 2027', why: 'Goals can later link to habits, tasks or tracked numbers so progress updates itself.' },
};

/** Turn { 'a.b': 1 } into { a: { b: 1 } }. */
function nest(flat: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(flat)) {
    const parts = k.split('.');
    let cur = out;
    parts.slice(0, -1).forEach((p) => { cur = (cur[p] ??= {}) as Record<string, unknown>; });
    cur[parts.at(-1)!] = v;
  }
  return out;
}

const dropNulls = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && !(Array.isArray(v) && v.length === 0)));

interface GoalRow { category: string; title: string; targetDate: string }

function buildPayload(step: OnboardingStep, flat: Record<string, unknown>, goals: GoalRow[]) {
  const n = nest(flat) as Record<string, Record<string, unknown>>;
  const prefs = dropNulls(n.preferences ?? {});
  if (step === 'routine' && n.meal) prefs.mealTimes = dropNulls(n.meal);
  if (step === 'health' && typeof flat.foodBudgetRupees === 'number') prefs.foodBudgetMinor = Math.round(flat.foodBudgetRupees * 100);
  if (step === 'habits') {
    if (typeof flat.sleepHours === 'number') prefs.sleepTargetMin = Math.round(flat.sleepHours * 60);
    if (typeof flat.studyHours === 'number') prefs.studyMinutesPerWeek = Math.round(flat.studyHours * 60);
  }
  return {
    ...(n.profile ? { profile: dropNulls(n.profile) } : {}),
    ...(Object.keys(prefs).length ? { preferences: prefs } : {}),
    ...(n.notes ? { notes: dropNulls(n.notes) } : {}),
    ...(step === 'habits' ? { wantedHabits: (flat.wantedHabits as string[] | null) ?? [] } : {}),
    ...(step === 'goals' ? { goals: goals.filter((g) => g.title.trim()).map((g) => ({ category: g.category, title: g.title.trim(), targetDate: g.targetDate || null })) } : {}),
  };
}

function StepFields({ step, profile, prefs, answers, goals, setGoals }: {
  step: OnboardingStep; profile: Profile; prefs: Preferences; answers: OnboardingState['answers']; goals: GoalRow[]; setGoals: (g: GoalRow[]) => void;
}) {
  const grid = (children: ReactNode) => <div className="grid gap-4 sm:grid-cols-2">{children}</div>;
  switch (step) {
    case 'profile':
      return grid(<>
        <Field label="Name" optional><input name="profile.name" defaultValue={profile.name ?? ''} autoComplete="given-name" /></Field>
        <Field label="Age" optional hint="BMI is only shown for adults (18+)."><input name="profile.age" type="number" min={5} max={120} defaultValue={profile.age ?? ''} /></Field>
        <Field label="Height (cm)" optional><input name="profile.heightCm" type="number" step="0.1" min={50} max={260} defaultValue={profile.heightCm ?? ''} /></Field>
        <Field label="Weight (kg)" optional hint="Saved as today's first weight entry."><input name="profile.weightKg" type="number" step="0.1" min={20} max={400} /></Field>
        <Field label="Time zone"><Select name="profile.timeZone" defaultValue={profile.timeZone}>{TIME_ZONES.map((z) => <option key={z}>{z}</option>)}</Select></Field>
        <Field label="Language"><Select name="profile.language" defaultValue="en"><option value="en">English</option></Select></Field>
      </>);
    case 'routine':
      return <div className="space-y-4">{grid(<>
        <Field label="Wake-up time" optional><input name="preferences.wakeTime" type="time" defaultValue={prefs.wakeTime ?? ''} /></Field>
        <Field label="Bedtime" optional><input name="preferences.sleepTime" type="time" defaultValue={prefs.sleepTime ?? ''} /></Field>
        <Field label="College / work starts" optional><input name="preferences.workStart" type="time" defaultValue={prefs.workStart ?? ''} /></Field>
        <Field label="College / work ends" optional><input name="preferences.workEnd" type="time" defaultValue={prefs.workEnd ?? ''} /></Field>
        <Field label="Preferred workout time" optional><input name="preferences.preferredWorkoutTime" type="time" defaultValue={prefs.preferredWorkoutTime ?? ''} /></Field>
        <Field label="Free time" optional hint="e.g. evenings after 7 pm, Sunday mornings"><input name="preferences.freeTime" defaultValue={prefs.freeTime ?? ''} /></Field>
      </>)}
        <CheckboxGroup name="preferences.workDays" legend="College / work days" numeric options={WEEKDAYS.map((d, i) => ({ value: i + 1, label: d }))} defaultValue={prefs.workDays} />
        <fieldset><legend className="mb-2 text-sm font-medium text-ink">Meal times <span className="text-xs font-normal text-ink-muted">Optional</span></legend>
          <div className="grid gap-3 sm:grid-cols-5">
            {([['breakfast', 'Breakfast'], ['morningSnack', 'Morning snack'], ['lunch', 'Lunch'], ['eveningSnack', 'Evening snack'], ['dinner', 'Dinner']] as const).map(([k, l]) => (
              <Field key={k} label={l}><input name={`meal.${k}`} type="time" defaultValue={prefs.mealTimes?.[k] ?? ''} /></Field>
            ))}
          </div>
        </fieldset>
      </div>;
    case 'health':
      return <div className="space-y-4">{grid(<>
        <Field label="Main fitness goal" optional><Select name="preferences.fitnessGoal" defaultValue={prefs.fitnessGoal ?? ''}>
          <option value="">Not sure yet</option><option value="general_health">General health</option><option value="lose_fat">Lose fat gradually</option>
          <option value="build_muscle">Build muscle</option><option value="strength">Get stronger</option><option value="endurance">Endurance</option><option value="flexibility">Flexibility</option></Select></Field>
        <Field label="Current level" optional><Select name="preferences.fitnessLevel" defaultValue={prefs.fitnessLevel ?? ''}>
          <option value="">Not sure</option><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></Select></Field>
        <Field label="Training experience" optional hint="e.g. 6 months of gym, played football in school"><input name="preferences.experience" defaultValue={prefs.experience ?? ''} /></Field>
        <Field label="Gym access" optional><Select name="preferences.gymAccess" data-type="bool" defaultValue={prefs.gymAccess === null ? '' : String(prefs.gymAccess)}>
          <option value="">Not sure</option><option value="true">Yes</option><option value="false">No, home or outdoor</option></Select></Field>
        <Field label="Equipment at home" optional hint="Comma separated, e.g. dumbbells, mat, resistance band"><input name="preferences.equipment" data-type="csv" defaultValue={prefs.equipment.join(', ')} /></Field>
        <Field label="Recovery needs" optional hint="e.g. knee pain on stairs, need 2 rest days"><input name="preferences.recoveryNeeds" defaultValue={prefs.recoveryNeeds ?? ''} /></Field>
        <Field label="Walking preference" optional hint="e.g. morning walk, walking to college"><input name="preferences.walkingPreference" defaultValue={prefs.walkingPreference ?? ''} /></Field>
        <Field label="Diet" optional><Select name="preferences.diet" defaultValue={prefs.diet ?? ''}>
          <option value="">No preference</option><option value="vegetarian">Vegetarian</option><option value="eggetarian">Eggetarian</option>
          <option value="non_vegetarian">Non-vegetarian</option><option value="vegan">Vegan</option><option value="jain">Jain</option></Select></Field>
        <Field label="Food restrictions or allergies" optional hint="Comma separated"><input name="preferences.foodRestrictions" data-type="csv" defaultValue={prefs.foodRestrictions.join(', ')} /></Field>
        <Field label="Daily food budget (₹)" optional><input name="foodBudgetRupees" type="number" min={0} defaultValue={prefs.foodBudgetMinor ? prefs.foodBudgetMinor / 100 : ''} /></Field>
      </>)}
        <Field label="Health considerations for planning" optional hint="Why we ask: so plans avoid things that don't suit you (e.g. avoid high-impact jumps). LIFEOS does not diagnose or treat. For medical conditions or special diets, please talk to a doctor or dietitian.">
          <textarea name="preferences.healthConsiderations" rows={3} defaultValue={prefs.healthConsiderations ?? ''} />
        </Field>
      </div>;
    case 'habits':
      return <div className="space-y-4">
        <Field label="Habits you already have" optional><textarea name="notes.currentHabits" rows={2} defaultValue={answers.habits?.notes?.currentHabits ?? ''} /></Field>
        <Field label="Habits you want to build" optional hint="Comma separated. You'll confirm which to create at the end; nothing is added automatically."><input name="wantedHabits" data-type="csv" defaultValue={answers.habits?.wantedHabits?.join(', ') ?? ''} /></Field>
        {grid(<>
          <Field label="Daily water target (ml)" optional hint="A personal setting, not medical advice. Many people start around 2000–2500 ml."><input name="preferences.waterTargetMl" type="number" min={250} max={8000} step={50} defaultValue={prefs.waterTargetMl ?? ''} /></Field>
          
          <Field label="Daily steps target" optional><input name="preferences.stepsTarget" type="number" min={500} max={50000} step={500} defaultValue={prefs.stepsTarget ?? ''} /></Field>
          <Field label="Study target (hours per week)" optional><input name="studyHours" type="number" min={0} max={100} step={0.5} defaultValue={prefs.studyMinutesPerWeek ? prefs.studyMinutesPerWeek / 60 : ''} /></Field>
        </>)}
        <Field label="Personal development goals" optional><textarea name="preferences.personalDevelopment" rows={2} defaultValue={prefs.personalDevelopment ?? ''} /></Field>
      </div>;
    case 'calendar':
      return <div className="panel space-y-2 p-4 text-sm text-ink">
        <p>You can connect Google Calendar from <strong>My Calendar → Google</strong> at any time. LIFEOS starts with read-only access, lets you pick which calendars to import, and asks again before it ever writes an event.</p>
        <p className="text-ink-muted">Local events work without a Google account. Skip this step to continue.</p>
      </div>;
    case 'goals':
      return <div className="space-y-3">
        {goals.map((g, i) => (
          <div key={i} className="panel grid gap-3 p-3 sm:grid-cols-[10rem_1fr_10rem_auto] sm:items-end">
            <Field label="Area"><Select value={g.category} onChange={(e) => setGoals(goals.map((x, j) => (j === i ? { ...x, category: e.target.value } : x)))}>
              <option value="ACADEMIC">Academic</option><option value="CAREER">Career</option><option value="FITNESS">Fitness</option><option value="FINANCIAL">Financial</option><option value="PERSONAL">Personal</option></Select></Field>
            <Field label="Goal"><input value={g.title} maxLength={160} onChange={(e) => setGoals(goals.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} placeholder="e.g. Score 8.5 CGPA" /></Field>
            <Field label="Target date" optional><input type="date" value={g.targetDate} onChange={(e) => setGoals(goals.map((x, j) => (j === i ? { ...x, targetDate: e.target.value } : x)))} /></Field>
            <Button variant="ghost" aria-label={`Remove goal ${i + 1}`} onClick={() => setGoals(goals.filter((_, j) => j !== i))}><Trash2 aria-hidden className="size-4" /></Button>
          </div>
        ))}
        <Button variant="secondary" onClick={() => setGoals([...goals, { category: 'PERSONAL', title: '', targetDate: '' }])}><Plus aria-hidden className="size-4" />Add a goal</Button>
      </div>;
  }
}

function Review({ state, onBack }: { state: OnboardingState; onBack: () => void }) {
  const navigate = useNavigate();
  const habits = state.answers.habits?.wantedHabits ?? [];
  const goals = state.answers.goals?.goals ?? [];
  const finish = useSubmit((body: unknown) => api.post('/api/onboarding/finish', body));
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    const chosenGoals = ((v.goalIdx as number[] | undefined) ?? []).map((i) => goals[i]!);
    if (await finish.submit({ createHabits: (v.habits as string[] | undefined) ?? [], createGoals: chosenGoals })) navigate('/planner?propose=week', { replace: true });
  }
  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <p className="text-sm text-ink-muted">Choose what to create. Untick anything you don't want. Next, LIFEOS proposes a weekly plan from your routine; you review it and nothing becomes active until you press Approve.</p>
      {habits.length > 0 ? (
        <CheckboxGroup name="habits" legend="Habits to create" options={habits.map((h) => ({ value: h, label: h }))} defaultValue={habits} />
      ) : <p className="text-sm text-ink-muted">No habits listed. You can add some on the Habits page.</p>}
      {goals.length > 0 ? (
        <CheckboxGroup name="goalIdx" numeric legend="Goals to create" options={goals.map((g, i) => ({ value: i, label: `${g.title} (${g.category.toLowerCase()})` }))} defaultValue={goals.map((_, i) => i)} />
      ) : <p className="text-sm text-ink-muted">No goals listed. You can add them on the Goals page.</p>}
      {finish.error && <ErrorState message={finish.error} />}
      <div className="flex justify-between gap-2">
        <Button variant="ghost" onClick={onBack}><ChevronLeft aria-hidden className="size-4" />Back</Button>
        <Button type="submit" loading={finish.pending}><Check aria-hidden className="size-4" />Finish and see my weekly plan</Button>
      </div>
    </form>
  );
}

export function OnboardingPage() {
  const state = useApi<OnboardingState>('/api/onboarding');
  const profile = useApi<Profile>('/api/settings/profile');
  const prefs = useApi<Preferences>('/api/settings/preferences');
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [index, setIndex] = useState<number | null>(null);
  const [goalsDraft, setGoalsDraft] = useState<GoalRow[] | null>(null);
  const save = useSubmit(({ step, body }: { step: OnboardingStep; body: unknown }) => api.put(`/api/onboarding/steps/${step}`, body));

  const current = index ?? Math.min(state.data?.currentStep ?? 0, ONBOARDING_STEPS.length);
  const goals = useMemo<GoalRow[]>(() => goalsDraft ?? (state.data?.answers.goals?.goals ?? []).map((g) => ({ category: g.category, title: g.title, targetDate: g.targetDate ?? '' })), [goalsDraft, state.data]);

  if (state.isLoading || profile.isLoading || prefs.isLoading) return <div className="mx-auto mt-16 max-w-2xl"><Loading /></div>;
  if (!state.data || !profile.data || !prefs.data) return <div className="mx-auto mt-16 max-w-2xl"><ErrorState onRetry={() => void state.refetch()} /></div>;

  const isReview = current >= ONBOARDING_STEPS.length;
  const step = ONBOARDING_STEPS[Math.min(current, ONBOARDING_STEPS.length - 1)]!;

  async function submitStep(skipped: boolean, form?: HTMLFormElement) {
    const body = skipped ? { skipped: true } : buildPayload(step, formValues(form!), goals);
    if (await save.submit({ step, body })) setIndex(current + 1);
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <p className="text-sm font-semibold text-ink-muted">LIFEOS 2027 · Setup</p>
        <button type="button" className="text-sm font-medium text-ink-muted underline-offset-4 hover:underline"
          onClick={async () => { await api.post('/api/onboarding/dismiss'); await qc.invalidateQueries(); navigate('/', { replace: true }); }}>
          Finish later
        </button>
      </div>
      <ol aria-label="Setup progress" className="mb-6 grid grid-cols-7 gap-1.5">
        {[...ONBOARDING_STEPS, 'review' as const].map((s, i) => (
          <li key={s} aria-current={i === current ? 'step' : undefined}
            className={cx('h-2 rounded-full', i < current ? 'bg-productivity' : i === current ? 'bg-productivity-strong' : 'bg-slate-200')}>
            <span className="sr-only">{s === 'review' ? 'Review' : STEP_META[s].title}{i < current ? ' (done)' : ''}</span>
          </li>
        ))}
      </ol>
      <section className="glass p-6 sm:p-8" aria-labelledby="step-title">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{isReview ? 'Review' : `Step ${current + 1} of ${ONBOARDING_STEPS.length}`}</p>
        <h1 id="step-title" className="mt-1 text-2xl font-extrabold text-ink">{isReview ? 'Ready to plan your week' : STEP_META[step].title}</h1>
        {!isReview && <p className="mt-1 text-sm text-ink-muted">{STEP_META[step].why} Every question is optional.</p>}
        <div className="mt-6">
          {isReview ? (
            <Review state={state.data} onBack={() => setIndex(ONBOARDING_STEPS.length - 1)} />
          ) : (
            <form key={step} noValidate onSubmit={(e) => { e.preventDefault(); void submitStep(false, e.currentTarget); }} className="space-y-6">
              <StepFields step={step} profile={profile.data} prefs={prefs.data} answers={state.data.answers} goals={goals} setGoals={setGoalsDraft} />
              {Object.keys(save.fields).length > 0 && <ErrorState message={Object.entries(save.fields).map(([k, v]) => `${k.split('.').at(-1)}: ${v}`).join(' · ')} />}
              {save.error && <ErrorState message={save.error} />}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
                <Button variant="ghost" disabled={current === 0} onClick={() => setIndex(current - 1)}><ChevronLeft aria-hidden className="size-4" />Back</Button>
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={() => void submitStep(true)} disabled={save.pending}>Skip step</Button>
                  <Button type="submit" loading={save.pending}>Save and continue</Button>
                </div>
              </div>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
