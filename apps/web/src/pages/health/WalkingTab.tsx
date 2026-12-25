import { useState, type FormEvent } from 'react';
import { Footprints, Info, Trash2, Upload } from 'lucide-react';
import { DateTime } from 'luxon';
import { CALORIES_FORMULA } from '@lifeos/shared';
import { api, formValues, useApi, useApiMutation, useSubmit } from '../../lib/queries';
import { minutes, num } from '../../lib/format';
import { rangeDates, series, useRange } from '../../lib/range';
import type { Overview } from './types';
import type { Preferences, Source } from '../../lib/types';
import { Button, Card, Empty, ErrorState, Field, FormFooter, Loading, RangePicker, SourceBadge, Stat, Badge, useToast } from '../../components/ui';
import { TrendChart } from '../../components/charts/TrendChart';

interface Activity { id: string; date: string; type: string; startedAt: string; durationMin: number; distanceKm: number | null; steps: number | null; caloriesEst: number | null; notes: string | null; source: Source }
interface ImportResult { dryRun: boolean; total: number; valid: number; errors: Array<{ line: number; message: string }>; preview: Array<{ date: string; steps: number }> }

export function WalkingTab({ today }: { today: string }) {
  const toast = useToast();
  const [range, setRange] = useRange('week');
  const { from, to } = rangeDates(range, today);
  const ov = useApi<Overview>(`/api/health/overview?from=${from}&to=${to}`);
  const prefs = useApi<Preferences>('/api/settings/preferences');
  const acts = useApi<Activity[]>(`/api/health/activities?from=${from}&to=${to}`);
  const steps = useSubmit((b: unknown) => api.put('/api/health/steps', b));
  const walk = useSubmit((b: unknown) => api.post('/api/health/activities', b));
  const del = useApiMutation((id: string) => api.del(`/api/health/activities/${id}`));
  const [csv, setCsv] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [importErr, setImportErr] = useState<string | null>(null);
  const todayRow = ov.data?.days.find((d) => d.date === today);
  const target = prefs.data?.stepsTarget ?? null;

  async function runImport(dryRun: boolean) {
    if (!csv) return;
    setImportErr(null);
    try {
      const r = await api.post<ImportResult>('/api/health/steps/import', { csv, dryRun });
      if (dryRun) setPreview(r);
      else { setPreview(null); setCsv(null); toast(`Imported ${r.valid} days of steps`); void ov.refetch(); }
    } catch (e) { setImportErr(e instanceof Error ? e.message : 'Import failed'); }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="space-y-6">
        <Card title="Today’s steps" icon={<Footprints className="size-5" />} accent="fitness">
          <div className="mb-4 grid grid-cols-3 gap-2">
            <Stat label="Steps" value={todayRow?.steps != null ? num(todayRow.steps) : null} sub={target ? `Target ${num(target)}` : 'No target set'} />
            <Stat label="Active time" value={todayRow?.activeMinutes != null ? minutes(todayRow.activeMinutes) : null} />
            <Stat label="Distance" value={todayRow?.walkKm != null ? `${todayRow.walkKm} km` : null} />
          </div>
          <form noValidate className="flex flex-wrap items-end gap-3" onSubmit={async (e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            if (await steps.submit(formValues(e.currentTarget))) toast('Steps saved');
          }}>
            <Field label="Date" error={steps.fields.date}><input name="date" type="date" defaultValue={today} max={today} /></Field>
            <Field label="Total steps" error={steps.fields.steps}><input name="steps" type="number" min={0} max={150000} required data-type="number" /></Field>
            <Field label="Active minutes" optional><input name="activeMinutes" type="number" min={0} max={1440} data-type="number" /></Field>
            <Button type="submit" loading={steps.pending}>Save</Button>
          </form>
          {steps.error && <p className="mt-2 text-sm text-danger">{steps.error}</p>}
          <p className="mt-3 flex gap-2 text-xs text-ink-muted"><Info aria-hidden className="size-4 shrink-0" />A web browser can’t count your steps. Copy the total from your phone or watch, or import a CSV export. Entering a daily total replaces walk-session steps for that day, so nothing is counted twice.</p>
        </Card>
        <Card title="Log a walk or activity" accent="fitness" info={CALORIES_FORMULA}>
          <form noValidate className="space-y-4" onSubmit={async (e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const f = e.currentTarget;
            if (await walk.submit(formValues(f))) { f.reset(); toast('Activity saved'); }
          }}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label="Type"><select name="type" defaultValue="WALK"><option value="WALK">Walk</option><option value="RUN">Run</option><option value="CYCLE">Cycle</option><option value="SWIM">Swim</option><option value="SPORT">Sport</option><option value="OTHER">Other</option></select></Field>
              <Field label="Date" error={walk.fields.date}><input name="date" type="date" defaultValue={today} max={today} /></Field>
              <Field label="Start" optional><input name="startTime" type="time" /></Field>
              <Field label="Duration (min)" error={walk.fields.durationMin}><input name="durationMin" type="number" min={1} max={1440} required data-type="number" /></Field>
              <Field label="Distance (km)" optional><input name="distanceKm" type="number" step="0.01" min={0} data-type="number" /></Field>
              <Field label="Steps" optional><input name="steps" type="number" min={0} data-type="number" /></Field>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="brisk" data-type="bool" className="size-4" /> Brisk pace</label>
            <FormFooter error={walk.error ?? walk.fields._} pending={walk.pending} label="Save activity" />
          </form>
        </Card>
        <Card title="Import steps from CSV" icon={<Upload className="size-5" />}>
          <p className="mb-3 text-sm text-ink-muted">Columns: <code>date,steps,activeMinutes</code> (date as YYYY-MM-DD). You’ll see a preview before anything is saved.</p>
          <input type="file" accept=".csv,text/csv" aria-label="CSV file with daily steps" className="text-sm"
            onChange={async (e) => { const file = e.target.files?.[0]; setPreview(null); setImportErr(null); setCsv(file ? await file.text() : null); }} />
          <div className="mt-3 flex gap-2">
            <Button variant="secondary" disabled={!csv} onClick={() => void runImport(true)}>Preview</Button>
            {preview && preview.valid > 0 && preview.errors.length === 0 && <Button onClick={() => void runImport(false)}>Import {preview.valid} days</Button>}
          </div>
          {importErr && <p role="alert" className="mt-2 text-sm text-danger">{importErr}</p>}
          {preview && (
            <div className="mt-3 text-sm">
              <p>{preview.valid} of {preview.total} rows are valid.</p>
              {preview.errors.length > 0 && <ul className="mt-1 list-disc pl-5 text-danger">{preview.errors.slice(0, 8).map((er) => <li key={er.line}>Line {er.line}: {er.message}</li>)}</ul>}
              {preview.errors.length > 0 && <p className="mt-1 text-ink-muted">Fix these rows and choose the file again.</p>}
            </div>
          )}
        </Card>
      </div>
      <div className="space-y-6">
        <Card title="Steps per day" accent="fitness" action={<RangePicker value={range} onChange={setRange} />}>
          {ov.isLoading ? <Loading /> : ov.isError ? <ErrorState onRetry={() => void ov.refetch()} /> : (
            <TrendChart label="Steps per day" color="aqua" data={series(ov.data!.days, (d) => d.steps, range)} format={(v) => num(v)}
              target={target ? { value: target, label: 'Target' } : null} emptyBody="No steps logged in this period." />
          )}
        </Card>
        <Card title="Activities">
          {acts.isLoading ? <Loading /> : (acts.data ?? []).length === 0 ? <Empty body="No walks or activities in this period." /> : (
            <ul className="divide-y divide-line text-sm">{acts.data!.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <span className="w-24 text-ink-muted">{DateTime.fromISO(a.date).toFormat('ccc d LLL')}</span>
                <span className="flex-1">{a.type.charAt(0) + a.type.slice(1).toLowerCase()} · {minutes(a.durationMin)}{a.distanceKm ? ` · ${a.distanceKm} km` : ''}{a.steps ? ` · ${num(a.steps)} steps` : ''}</span>
                {a.caloriesEst !== null ? <Badge tone="estimated" title={CALORIES_FORMULA}>≈{a.caloriesEst} kcal · Estimated</Badge> : <span className="text-xs text-ink-muted" title="Log your weight to see an estimate">kcal: log weight</span>}
                <SourceBadge source={a.source} />
                <button type="button" aria-label="Delete activity" className="rounded p-1 text-ink-muted hover:text-danger" onClick={() => del.mutate(a.id)}><Trash2 aria-hidden className="size-4" /></button>
              </li>
            ))}</ul>
          )}
        </Card>
      </div>
    </div>
  );
}
