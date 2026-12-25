import type { FormEvent } from 'react';
import { HeartPulse, Scale, Smile, Trash2 } from 'lucide-react';
import { DateTime } from 'luxon';
import { BMI_FORMULA, bmiBand } from '@lifeos/shared';
import { api, formValues, useApi, useApiMutation, useSubmit } from '../../lib/queries';
import { rangeDates, series, useRange } from '../../lib/range';
import type { Overview } from './types';
import { Card, Empty, ErrorState, Field, FormFooter, Loading, RangePicker, SourceBadge, Stat, useToast, Select } from '../../components/ui';
import { TrendChart } from '../../components/charts/TrendChart';
import type { Source } from '../../lib/types';

interface BodyRow { id: string; date: string; weightKg: number | null; heightCm: number | null; restingHr: number | null; systolic: number | null; diastolic: number | null; notes: string | null; source: Source }

const BAND: Record<string, string> = { below: 'Below the typical range', typical: 'In the typical range', above: 'Above the typical range', high: 'Well above the typical range' };

export function BodyTab({ today }: { today: string }) {
  const toast = useToast();
  const [range, setRange] = useRange('month');
  const { from, to } = rangeDates(range, today);
  const ov = useApi<Overview>(`/api/health/overview?from=${from}&to=${to}`);
  const rows = useApi<BodyRow[]>(`/api/health/body?from=${from}&to=${to}`);
  const addBody = useSubmit((b: unknown) => api.post('/api/health/body', b));
  const addMood = useSubmit((b: unknown) => api.post('/api/health/wellness', b));
  const del = useApiMutation((id: string) => api.del(`/api/health/body/${id}`));
  const l = ov.data?.latest;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="Body measurements" icon={<Scale className="size-5" />} accent="health" info={BMI_FORMULA}>
        {ov.isLoading ? <Loading /> : !l ? <ErrorState onRetry={() => void ov.refetch()} /> : (
          <div className="mb-5 grid grid-cols-3 gap-2">
            <Stat label="Weight" value={l.weightKg ? `${l.weightKg} kg` : null} sub={l.weightDate ? DateTime.fromISO(l.weightDate).toFormat('d LLL') : undefined} />
            <Stat label="Height" value={l.heightCm ? `${l.heightCm} cm` : null} />
            <Stat label="BMI" value={l.bmi ?? <span className="text-xs font-medium text-ink-muted">{l.bmiHiddenReason}</span>} sub={l.bmi ? `${BAND[bmiBand(l.bmi)]} · a general screening number` : undefined} />
          </div>
        )}
        <form noValidate className="space-y-4" onSubmit={async (e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          const f = e.currentTarget;
          if (await addBody.submit(Object.fromEntries(Object.entries(formValues(f)).filter(([, v]) => v !== null)))) { f.reset(); toast('Measurement saved'); }
        }}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Date"><input name="date" type="date" defaultValue={today} max={today} /></Field>
            <Field label="Weight (kg)" optional><input name="weightKg" type="number" step="0.1" min={20} max={400} /></Field>
            <Field label="Height (cm)" optional><input name="heightCm" type="number" step="0.1" min={50} max={260} /></Field>
            <Field label="Resting heart rate" optional hint="beats per minute"><input name="restingHr" type="number" min={25} max={220} /></Field>
            <Field label="BP systolic" optional error={addBody.fields.diastolic}><input name="systolic" type="number" min={60} max={260} /></Field>
            <Field label="BP diastolic" optional><input name="diastolic" type="number" min={30} max={160} /></Field>
          </div>
          {addBody.fields._ && <p className="text-sm text-danger">{addBody.fields._}</p>}
          <FormFooter error={addBody.error} pending={addBody.pending} label="Save measurement" />
        </form>
        <p className="mt-3 text-xs text-ink-muted">LIFEOS records numbers you enter; it does not interpret them medically. For concerns about blood pressure or heart rate, please talk to a doctor.</p>
      </Card>
      <div className="space-y-6">
        <Card title="Weight trend" accent="health" action={<RangePicker value={range} onChange={setRange} />}>
          {ov.isLoading ? <Loading /> : ov.data && (
            <TrendChart kind="line" label="Weight" color="aqua" data={series(ov.data.days, (d) => d.weightKg, range)} format={(v) => `${v} kg`} emptyBody="No weight logged in this period." />
          )}
        </Card>
        <Card title="Resting heart rate" accent="health">
          {ov.data && <TrendChart kind="line" label="Resting heart rate" color="orange" data={series(ov.data.days, (d) => d.restingHr, range)} format={(v) => `${v} bpm`} emptyBody="No resting heart rate logged." />}
        </Card>
        <Card title="Energy and mood" icon={<Smile className="size-5" />} accent="highlight">
          <form noValidate className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_2fr_auto] sm:items-end" onSubmit={async (e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const f = e.currentTarget;
            if (await addMood.submit(formValues(f))) { f.reset(); toast('Check-in saved'); }
          }}>
            <Field label="Energy (1–5)"><Select name="energy" data-type="number" defaultValue=""><option value="">—</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</Select></Field>
            <Field label="Mood (1–5)"><Select name="mood" data-type="number" defaultValue=""><option value="">—</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</Select></Field>
            <Field label="Note" optional className="col-span-2 sm:col-span-1"><input name="notes" maxLength={2000} /></Field>
            <button type="submit" className="h-11 rounded-xl bg-highlight px-4 text-sm font-semibold text-ink">Save</button>
          </form>
          {(addMood.error || addMood.fields._) && <p className="mt-2 text-sm text-danger">{addMood.error ?? addMood.fields._}</p>}
          {ov.data && <div className="mt-4"><TrendChart label="Mood" color="violet" data={series(ov.data.days, (d) => d.mood, range)} format={(v) => `${v}/5`} height={140} emptyBody="No check-ins in this period." /></div>}
        </Card>
        <Card title="Recent measurements" icon={<HeartPulse className="size-5" />}>
          {rows.isLoading ? <Loading /> : (rows.data ?? []).length === 0 ? <Empty body="No measurements in this period." /> : (
            <ul className="divide-y divide-line text-sm">{rows.data!.map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-2">
                <span className="w-20 text-ink-muted">{DateTime.fromISO(r.date).toFormat('d LLL')}</span>
                <span className="flex-1">{[r.weightKg && `${r.weightKg} kg`, r.heightCm && `${r.heightCm} cm`, r.restingHr && `${r.restingHr} bpm`, r.systolic && `${r.systolic}/${r.diastolic} mmHg`].filter(Boolean).join(' · ')}</span>
                <SourceBadge source={r.source} />
                <button type="button" aria-label="Delete measurement" className="rounded p-1 text-ink-muted hover:text-danger" onClick={() => del.mutate(r.id)}><Trash2 aria-hidden className="size-4" /></button>
              </li>
            ))}</ul>
          )}
        </Card>
      </div>
    </div>
  );
}
