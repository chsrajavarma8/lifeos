import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Bell, KeyRound, LogOut, Palette, RotateCcw, Shield, Target, UserRound, Clock, Dumbbell } from 'lucide-react';
import { en } from '../i18n/en';
import { api, formValues, useApi, useSubmit } from '../lib/queries';
import { useLogout, useMe } from '../lib/auth';
import type { Preferences, Profile } from '../lib/types';
import { TIME_ZONES, WEEKDAYS } from '../lib/constants';
import { Button, Card, CheckboxGroup, ErrorState, Field, FormFooter, Loading, PageHeader, Tabs, TabPanel, Toggle, useToast } from '../components/ui';
import { DataSettings } from './settings/DataSettings';
import { ImportantDatesSection } from './settings/ImportantDatesSection';
import { IntegrationsSection } from './settings/IntegrationsSection';
import { AiSection } from './settings/AiSection';
import { HealthDataSection } from './settings/HealthDataSection';

type Section = 'profile' | 'targets' | 'routine' | 'fitness' | 'dates' | 'look' | 'ai' | 'healthdata' | 'integrations' | 'privacy' | 'data' | 'account';

/** Generic settings form: PATCHes the given endpoint with the form's values. */
export function SettingsForm({ url, children, transform }: { url: string; children: ReactNode; transform?: (v: Record<string, unknown>) => Record<string, unknown> }) {
  const toast = useToast();
  const s = useSubmit((body: unknown) => api.patch(url, body));
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = formValues(e.currentTarget);
    if (await s.submit(transform ? transform(v) : v)) toast('Settings saved');
  }
  return (
    <form noValidate onSubmit={onSubmit} className="space-y-4">
      {children}
      {Object.keys(s.fields).length > 0 && <ErrorState message={Object.entries(s.fields).map(([k, v]) => `${k}: ${v}`).join(' · ')} />}
      <FormFooter error={s.error} pending={s.pending} />
    </form>
  );
}

function ProfileSection({ profile }: { profile: Profile }) {
  return (
    <Card title="Profile" icon={<UserRound className="size-5" />} accent="productivity">
      <SettingsForm url="/api/settings/profile">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" optional><input name="name" defaultValue={profile.name ?? ''} /></Field>
          <Field label="Age" optional hint="BMI is hidden if age is under 18 or not given."><input name="age" type="number" min={5} max={120} defaultValue={profile.age ?? ''} /></Field>
          <Field label="Height (cm)" optional><input name="heightCm" type="number" step="0.1" defaultValue={profile.heightCm ?? ''} /></Field>
          <Field label="Time zone" hint="Daily records are filed under your local date in this zone."><select name="timeZone" defaultValue={profile.timeZone}>{TIME_ZONES.map((z) => <option key={z}>{z}</option>)}</select></Field>
          <Field label="Currency"><select name="currency" defaultValue={profile.currency}><option>INR</option><option>USD</option><option>EUR</option><option>GBP</option></select></Field>
          <Field label="Units" hint="kg, cm, ml and km are used throughout."><input value="Metric" disabled readOnly /></Field>
        </div>
      </SettingsForm>
    </Card>
  );
}

function TargetsSection({ p }: { p: Preferences }) {
  return (
    <Card title="Targets" icon={<Target className="size-5" />} accent="health" info="Targets are personal settings. Scores compare your records with these. A target left empty means that part is not scored.">
      <SettingsForm url="/api/settings/preferences" transform={(v) => ({
        ...v,
        sleepTargetMin: typeof v.sleepHours === 'number' ? Math.round(v.sleepHours * 60) : null,
        studyMinutesPerWeek: typeof v.studyHours === 'number' ? Math.round(v.studyHours * 60) : null,
        sleepHours: undefined, studyHours: undefined,
      })}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Water per day (ml)" optional hint="A personal setting, not medical advice."><input name="waterTargetMl" type="number" min={250} max={8000} step={50} defaultValue={p.waterTargetMl ?? ''} /></Field>
          <Field label="Glass size (ml)"><input name="glassSizeMl" type="number" min={50} max={1000} defaultValue={p.glassSizeMl} /></Field>
          <Field label="Steps per day" optional><input name="stepsTarget" type="number" min={500} max={50000} step={500} defaultValue={p.stepsTarget ?? ''} /></Field>
          <Field label="Active minutes per day" optional><input name="activeMinutesTarget" type="number" min={5} max={600} defaultValue={p.activeMinutesTarget ?? ''} /></Field>
          <Field label="Workouts per week" optional><input name="weeklyWorkoutsTarget" type="number" min={0} max={14} defaultValue={p.weeklyWorkoutsTarget ?? ''} /></Field>
          <Field label="Study hours per week" optional><input name="studyHours" type="number" min={0} max={100} step={0.5} defaultValue={p.studyMinutesPerWeek ? p.studyMinutesPerWeek / 60 : ''} /></Field>
          <Field label="Calories per day" optional hint="Between 1200 and 4500. For lower targets, please talk to a doctor or dietitian."><input name="calorieTarget" type="number" min={1200} max={4500} step={50} defaultValue={p.calorieTarget ?? ''} /></Field>
          <Field label="Protein per day (g)" optional><input name="proteinTargetG" type="number" min={10} max={300} defaultValue={p.proteinTargetG ?? ''} /></Field>
        </div>
      </SettingsForm>
    </Card>
  );
}

function RoutineSection({ p }: { p: Preferences }) {
  return (
    <Card title="Routine" icon={<Clock className="size-5" />} accent="productivity" info="The planner never schedules over sleep, college/work hours or meals set here.">
      <SettingsForm url="/api/settings/preferences" transform={(v) => {
        const mealTimes = Object.fromEntries(Object.entries(v).filter(([k, x]) => k.startsWith('meal.') && x).map(([k, x]) => [k.slice(5), x]));
        const rest = Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith('meal.')));
        return { ...rest, mealTimes: Object.keys(mealTimes).length ? mealTimes : null };
      }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Wake-up time" optional><input name="wakeTime" type="time" defaultValue={p.wakeTime ?? ''} /></Field>
          <Field label="Bedtime" optional><input name="sleepTime" type="time" defaultValue={p.sleepTime ?? ''} /></Field>
          <Field label="College / work starts" optional><input name="workStart" type="time" defaultValue={p.workStart ?? ''} /></Field>
          <Field label="College / work ends" optional><input name="workEnd" type="time" defaultValue={p.workEnd ?? ''} /></Field>
          <Field label="Preferred workout time" optional><input name="preferredWorkoutTime" type="time" defaultValue={p.preferredWorkoutTime ?? ''} /></Field>
          <Field label="Free time" optional><input name="freeTime" defaultValue={p.freeTime ?? ''} /></Field>
        </div>
        <Field label="Calendar weeks start on"><select name="weekStart" data-type="number" defaultValue={p.weekStart}><option value={7}>Sunday</option><option value={1}>Monday</option></select></Field>
        <CheckboxGroup name="workDays" legend="College / work days" numeric options={WEEKDAYS.map((d, i) => ({ value: i + 1, label: d }))} defaultValue={p.workDays} />
        <div className="grid gap-3 sm:grid-cols-5">
          {([['breakfast', 'Breakfast'], ['morningSnack', 'Morning snack'], ['lunch', 'Lunch'], ['eveningSnack', 'Evening snack'], ['dinner', 'Dinner']] as const).map(([k, l]) => (
            <Field key={k} label={l} optional><input name={`meal.${k}`} type="time" defaultValue={p.mealTimes?.[k] ?? ''} /></Field>
          ))}
        </div>
      </SettingsForm>
    </Card>
  );
}

function FitnessSection({ p }: { p: Preferences }) {
  return (
    <Card title="Health and fitness context" icon={<Dumbbell className="size-5" />} accent="fitness">
      <SettingsForm url="/api/settings/preferences" transform={(v) => ({ ...v, foodBudgetMinor: typeof v.foodBudget === 'number' ? Math.round(v.foodBudget * 100) : null, foodBudget: undefined })}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Fitness goal" optional><select name="fitnessGoal" defaultValue={p.fitnessGoal ?? ''}><option value="">Not set</option><option value="general_health">General health</option><option value="lose_fat">Lose fat gradually</option><option value="build_muscle">Build muscle</option><option value="strength">Get stronger</option><option value="endurance">Endurance</option><option value="flexibility">Flexibility</option></select></Field>
          <Field label="Level" optional><select name="fitnessLevel" defaultValue={p.fitnessLevel ?? ''}><option value="">Not set</option><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></Field>
          <Field label="Experience" optional><input name="experience" defaultValue={p.experience ?? ''} /></Field>
          <Field label="Gym access" optional><select name="gymAccess" data-type="bool" defaultValue={p.gymAccess === null ? '' : String(p.gymAccess)}><option value="">Not set</option><option value="true">Yes</option><option value="false">No</option></select></Field>
          <Field label="Equipment" optional hint="Comma separated"><input name="equipment" data-type="csv" defaultValue={p.equipment.join(', ')} /></Field>
          <Field label="Recovery needs" optional><input name="recoveryNeeds" defaultValue={p.recoveryNeeds ?? ''} /></Field>
          <Field label="Walking preference" optional><input name="walkingPreference" defaultValue={p.walkingPreference ?? ''} /></Field>
          <Field label="Diet" optional><select name="diet" defaultValue={p.diet ?? ''}><option value="">No preference</option><option value="vegetarian">Vegetarian</option><option value="eggetarian">Eggetarian</option><option value="non_vegetarian">Non-vegetarian</option><option value="vegan">Vegan</option><option value="jain">Jain</option></select></Field>
          <Field label="Food restrictions" optional hint="Comma separated"><input name="foodRestrictions" data-type="csv" defaultValue={p.foodRestrictions.join(', ')} /></Field>
          <Field label="Daily food budget (₹)" optional><input name="foodBudget" type="number" min={0} defaultValue={p.foodBudgetMinor ? p.foodBudgetMinor / 100 : ''} /></Field>
        </div>
        <Field label="Health considerations for planning" optional hint="Used only to keep plans suitable. Not a diagnosis. For medical conditions or special diets, talk to a doctor or dietitian.">
          <textarea name="healthConsiderations" rows={3} defaultValue={p.healthConsiderations ?? ''} />
        </Field>
      </SettingsForm>
    </Card>
  );
}

function PrivacySection({ p }: { p: Preferences }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="Privacy" icon={<Shield className="size-5" />} accent="highlight">
        <SettingsForm url="/api/settings/preferences">
          <p className="text-sm text-ink-muted">AI consent: {p.aiConsentAt ? `given on ${new Date(p.aiConsentAt).toLocaleDateString()}` : 'not given yet. You will be asked before first use.'}</p>
          <Toggle name="aiExcludeHealth" label="Never send health data to the AI provider" hint="Water, steps, active energy, weight, workouts, meals and wellness notes. Health and food then use only your local model." defaultChecked={p.aiExcludeHealth} />
          <Toggle name="aiExcludeFinance" label="Never send finance data to the AI provider" hint="Transactions, budgets, savings and bills." defaultChecked={p.aiExcludeFinance} />
          <Toggle name="quietHoursRespect" label="Keep reminders inside waking hours" defaultChecked={p.quietHoursRespect} />
        </SettingsForm>
      </Card>
      <Card title="Setup" icon={<RotateCcw className="size-5" />}>
        <p className="mb-4 text-sm text-ink-muted">Run the setup questions again. Your existing records are kept; answers update your settings.</p>
        <Button variant="secondary" onClick={async () => { await api.post('/api/onboarding/restart'); await qc.invalidateQueries(); navigate('/onboarding'); }}>Restart setup</Button>
      </Card>
    </div>
  );
}

function NotificationPermission() {
  const supported = typeof Notification !== 'undefined';
  const [perm, setPerm] = useState(supported ? Notification.permission : 'denied');
  if (!supported) return <p className="text-sm text-ink-muted">This browser can't show desktop notifications.</p>;
  if (perm === 'granted') return <p className="rounded-xl bg-health-soft px-3 py-2 text-sm">Desktop notifications are on for LIFEOS.</p>;
  if (perm === 'denied') return <p className="rounded-xl bg-highlight-soft px-3 py-2 text-sm">Notifications are blocked. Click the icon left of the address bar, allow Notifications for this site, then reload.</p>;
  return <Button variant="secondary" onClick={() => void Notification.requestPermission().then(setPerm)}><Bell aria-hidden className="size-4" />Allow desktop notifications</Button>;
}

function LookSection({ p }: { p: Preferences }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="Look and feel" icon={<Palette className="size-5" />} accent="productivity">
        <SettingsForm url="/api/settings/preferences">
          <Toggle name="animationsEnabled" label="Animations" hint="Widgets rise in as you scroll, bars fill, water pours. Windows' “reduce animations” setting also turns them off." defaultChecked={p.animationsEnabled} />
          <Field label="Weather city" hint="Shown on the dashboard. Weather data by Open-Meteo.com."><input name="weatherCity" defaultValue={p.weatherCity} maxLength={80} /></Field>
          <Field label="Glass size (ml)" hint="One tap on a dashboard glass adds this much water."><input name="glassSizeMl" type="number" min={50} max={1000} step={10} defaultValue={p.glassSizeMl} /></Field>
        </SettingsForm>
      </Card>
      <Card title="Reminders" icon={<Bell className="size-5" />} accent="highlight" info="Shown as Windows notifications while LIFEOS is open in your browser. Includes Google Calendar events once connected.">
        <div className="mb-4"><NotificationPermission /></div>
        <SettingsForm url="/api/settings/preferences">
          <Field label="Remind me before calendar events" hint="Your own events and Google Calendar events.">
            <select name="eventReminderMin" data-type="number" defaultValue={p.eventReminderMin ?? ''}>
              <option value="">Off</option>
              {[0, 5, 10, 15, 30, 60].map((m) => <option key={m} value={m}>{m === 0 ? 'When it starts' : `${m} minutes before`}</option>)}
            </select>
          </Field>
          <Field label="Water reminder" hint="Only between your wake and bed times, and only while you're behind your water target.">
            <select name="waterReminderMin" data-type="number" defaultValue={p.waterReminderMin ?? ''}>
              <option value="">Off</option>
              {[45, 60, 90, 120, 180].map((m) => <option key={m} value={m}>Every {m >= 60 ? `${m / 60} ${m === 60 ? 'hour' : 'hours'}` : `${m} minutes`}</option>)}
            </select>
          </Field>
        </SettingsForm>
      </Card>
    </div>
  );
}

function AccountSection() {
  const me = useMe();
  const logoutAll = useLogout(true);
  const pw = useSubmit((body: unknown) => api.post('/api/auth/change-password', body));
  const [done, setDone] = useState(false);
  if (me.data?.mode === 'single') {
    return (
      <Card title="Account" icon={<KeyRound className="size-5" />}>
        <p className="text-sm text-ink">Single-user local mode: no sign-in is needed. The server only accepts connections from this computer.</p>
      </Card>
    );
  }
  return (
    <Card title={en.settings.security} icon={<KeyRound className="size-5" />} accent="highlight">
      <form noValidate className="space-y-4" onSubmit={async (e) => { e.preventDefault(); const f = e.currentTarget; setDone(false); if (await pw.submit(formValues(f))) { f.reset(); setDone(true); } }}>
        <Field label={en.settings.currentPassword} error={pw.fields.currentPassword}><input name="currentPassword" type="password" autoComplete="current-password" /></Field>
        <Field label={en.settings.newPassword} hint={en.auth.passwordHint} error={pw.fields.newPassword}><input name="newPassword" type="password" autoComplete="new-password" /></Field>
        {done && <p role="status" className="rounded-xl bg-health-soft px-3 py-2 text-sm">{en.settings.passwordChanged}</p>}
        <FormFooter error={pw.error} pending={pw.pending} label={en.settings.changePassword} />
      </form>
      <div className="mt-6 border-t border-line pt-5">
        <Button variant="secondary" onClick={() => logoutAll.mutate()} loading={logoutAll.isPending}><LogOut aria-hidden className="size-4" />{en.settings.signOutAll}</Button>
      </div>
    </Card>
  );
}

export function SettingsPage() {
  const profile = useApi<Profile>('/api/settings/profile');
  const prefs = useApi<Preferences>('/api/settings/preferences');
  const tabs: Array<{ key: Section; label: string }> = [
    { key: 'profile', label: 'Profile' }, { key: 'targets', label: 'Targets' }, { key: 'routine', label: 'Routine' },
    { key: 'fitness', label: 'Health & fitness' }, { key: 'dates', label: 'Important dates' }, { key: 'look', label: 'Look & reminders' }, { key: 'ai', label: 'AI & suggestions' }, { key: 'healthdata', label: 'iPhone health data' }, { key: 'integrations', label: 'Integrations' }, { key: 'privacy', label: 'Privacy' }, { key: 'data', label: 'Data' }, { key: 'account', label: 'Account' },
  ];
  const [params, setParams] = useSearchParams();
  const tab = tabs.find((t) => t.key === params.get('tab'))?.key ?? 'profile';
  const setTab = (k: Section) => setParams({ tab: k }, { replace: true });
  return (
    <div>
      <PageHeader title={en.settings.title} description="Everything you set up lives here: profile, targets, routine, important dates, keys and connections." />
      <Tabs label="Settings sections" items={tabs} value={tab} onChange={setTab} />
      {profile.isLoading || prefs.isLoading ? <Loading /> : !profile.data || !prefs.data ? <ErrorState onRetry={() => { void profile.refetch(); void prefs.refetch(); }} /> : (
        <TabPanel id={tab}>
          {tab === 'profile' && <ProfileSection key={profile.dataUpdatedAt} profile={profile.data} />}
          {tab === 'targets' && <TargetsSection key={prefs.dataUpdatedAt} p={prefs.data} />}
          {tab === 'routine' && <RoutineSection key={prefs.dataUpdatedAt} p={prefs.data} />}
          {tab === 'fitness' && <FitnessSection key={prefs.dataUpdatedAt} p={prefs.data} />}
          {tab === 'dates' && <ImportantDatesSection />}
          {tab === 'look' && <LookSection key={prefs.dataUpdatedAt} p={prefs.data} />}
          {tab === 'ai' && <AiSection />}
          {tab === 'healthdata' && <HealthDataSection />}
          {tab === 'integrations' && <IntegrationsSection />}
          {tab === 'privacy' && <PrivacySection key={prefs.dataUpdatedAt} p={prefs.data} />}
          {tab === 'data' && <DataSettings />}
          {tab === 'account' && <AccountSection />}
        </TabPanel>
      )}
    </div>
  );
}
