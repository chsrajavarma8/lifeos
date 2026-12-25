import { Link } from 'react-router';
import { useState, type FormEvent } from 'react';
import { Search, Trash2 } from 'lucide-react';
import { api, formValues, useApi, useApiMutation, useSubmit } from '../../lib/queries';
import { Badge, Button, Card, Empty, Field, FormFooter, Loading, useToast } from '../../components/ui';
import type { Food } from './types';

interface FdcResult { fdcId: number; name: string; dataType: string | null; per100g: { calories: number; proteinG: number; carbsG: number; fatG: number; fibreG: number } }

function UsdaSearch() {
  const toast = useToast();
  const status = useApi<{ configured: boolean }>('/api/nutrition/usda/status');
  const [q, setQ] = useState('');
  const [results, setResults] = useState<FdcResult[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const imp = useApiMutation((fdcId: number) => api.post('/api/nutrition/usda/import', { fdcId }));
  if (!status.data) return null;
  if (!status.data.configured) {
    return (
      <Card title="USDA food search (optional)" icon={<Search className="size-5" />}>
        <p className="text-sm text-ink-muted">
          To search USDA FoodData Central, get a free key and add it in <Link to="/settings?tab=integrations" className="font-semibold text-productivity-strong underline">Settings → Integrations</Link>. The key stays on the server.
        </p>
      </Card>
    );
  }
  return (
    <Card title="USDA food search" icon={<Search className="size-5" />}>
      <form className="flex items-end gap-2" onSubmit={async (e: FormEvent) => {
        e.preventDefault();
        setErr(null);
        setBusy(true);
        try { setResults(await api.get<FdcResult[]>(`/api/nutrition/usda/search?q=${encodeURIComponent(q)}`)); }
        catch (x) { setErr(x instanceof Error ? x.message : 'Search failed'); }
        finally { setBusy(false); }
      }}>
        <Field label="Search USDA" className="flex-1"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} minLength={2} /></Field>
        <Button type="submit" variant="secondary" loading={busy}>Search</Button>
      </form>
      {err && <p role="alert" className="mt-2 text-sm text-danger">{err}</p>}
      {results && (results.length === 0 ? <p className="mt-3 text-sm text-ink-muted">No results.</p> : (
        <ul className="mt-3 divide-y divide-line text-sm">{results.map((r) => (
          <li key={r.fdcId} className="flex items-center gap-2 py-2">
            <span className="flex-1">{r.name} <span className="text-ink-muted">· per 100 g · {r.per100g.calories} kcal · protein {r.per100g.proteinG} g</span></span>
            <Button size="sm" variant="ghost" onClick={() => imp.mutate(r.fdcId, { onSuccess: () => toast(`Added ${r.name}`), onError: (x) => toast(x.message) })}>Add</Button>
          </li>
        ))}</ul>
      ))}
    </Card>
  );
}

const DIET_TAGS = [['veg', 'Vegetarian'], ['vegan', 'Vegan'], ['egg', 'Contains egg'], ['nonveg', 'Meat or fish'], ['jain', 'Jain-friendly']] as const;

export function FoodsTab() {
  const toast = useToast();
  const [q, setQ] = useState('');
  const foods = useApi<Food[]>(`/api/nutrition/foods?${new URLSearchParams(q ? { q } : {})}`);
  const create = useSubmit((b: unknown) => api.post('/api/nutrition/foods', b));
  const del = useApiMutation((id: string) => api.del(`/api/nutrition/foods/${id}`));
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <Card title="Food list" action={<Badge tone="estimated">Values are estimates</Badge>}>
        <Field label="Search" className="mb-3"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} /></Field>
        {foods.isLoading ? <Loading /> : (foods.data ?? []).length === 0 ? <Empty body="No foods match." /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-ink-muted">
                <tr><th scope="col" className="py-2">Food</th><th scope="col">Serving</th><th scope="col" className="text-right">kcal</th><th scope="col" className="text-right">Protein</th><th scope="col" className="text-right">Fibre</th><th scope="col"><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody>{foods.data!.map((f) => (
                <tr key={f.id} className="border-t border-line align-top">
                  <td className="py-2">
                    <span className="font-medium">{f.name}</span>{!f.fitsDiet && <span className="ml-1 text-xs text-ink-muted">(not in your diet)</span>}
                    <span className="block text-xs text-ink-muted">{f.valueSource}</span>
                  </td>
                  <td>{f.servingDesc}</td>
                  <td className="text-right tabular-nums">{f.calories}</td>
                  <td className="text-right tabular-nums">{f.proteinG} g</td>
                  <td className="text-right tabular-nums">{f.fibreG} g</td>
                  <td className="text-right">{!f.builtIn && (
                    <button type="button" aria-label={`Delete ${f.name}`} onClick={() => del.mutate(f.id)} className="rounded p-1 text-ink-muted hover:text-danger"><Trash2 aria-hidden className="size-4" /></button>
                  )}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Card>
      <div className="space-y-6">
        <Card title="Add your own food" accent="highlight">
          <form noValidate className="space-y-3" onSubmit={async (e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const f = e.currentTarget;
            if (await create.submit({ ...formValues(f), tags: new FormData(f).getAll('tags') as string[] })) { f.reset(); toast('Food added'); }
          }}>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Name" error={create.fields.name}><input name="name" required maxLength={100} /></Field>
              <Field label="Serving" hint="e.g. 1 bowl" error={create.fields.servingDesc}><input name="servingDesc" required maxLength={60} /></Field>
              <Field label="Calories (kcal)" error={create.fields.calories}><input name="calories" type="number" min={0} required /></Field>
              <Field label="Protein (g)"><input name="proteinG" type="number" min={0} step="0.1" defaultValue={0} /></Field>
              <Field label="Carbs (g)"><input name="carbsG" type="number" min={0} step="0.1" defaultValue={0} /></Field>
              <Field label="Fat (g)"><input name="fatG" type="number" min={0} step="0.1" defaultValue={0} /></Field>
              <Field label="Fibre (g)"><input name="fibreG" type="number" min={0} step="0.1" defaultValue={0} /></Field>
            </div>
            <fieldset>
              <legend className="text-sm font-medium">Diet</legend>
              <div className="mt-2 flex flex-wrap gap-3 text-sm">{DIET_TAGS.map(([v, l]) => (
                <label key={v} className="flex items-center gap-1.5"><input type="checkbox" name="tags" value={v} />{l}</label>
              ))}</div>
            </fieldset>
            <FormFooter error={create.error ?? create.fields._} pending={create.pending} label="Add food" />
          </form>
        </Card>
        <UsdaSearch />
      </div>
    </div>
  );
}
