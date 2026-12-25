import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { DateTime } from 'luxon';
import { CalendarDays, ExternalLink, KeyRound, Link2, RefreshCw, Sparkles, Unplug, Wheat } from 'lucide-react';
import { EVENT_CATEGORIES } from '@lifeos/shared';
import { api, formValues, useApi, useApiMutation, useSubmit } from '../../lib/queries';
import { CATEGORY_STYLE } from '../../lib/calendarStyle';
import { Badge, Button, Card, ErrorState, Field, FormFooter, Loading, useToast } from '../../components/ui';

interface KeyStatus { configured: boolean; source: 'settings' | 'env' | null; hint: string | null }
interface Integrations { gemini: KeyStatus & { model: string }; usda: KeyStatus; google: KeyStatus & { clientId: string | null; redirectUri: string } }
interface GoogleStatus {
  configured: boolean; connected: boolean;
  account: { email: string | null; status: 'ACTIVE' | 'EXPIRED' | 'REVOKED'; lastError: string | null } | null;
  calendars: Array<{ id: string; summary: string; colorHex: string | null; primary: boolean; selected: boolean; category: string; accessRole: string | null; lastSyncedAt: string | null }>;
  lastSync: { status: string; kind: string; added: number; updated: number; removed: number; message: string | null; at: string } | null;
}

const RETURN_MSG: Record<string, string> = {
  connected: 'Google Calendar is connected and synced.',
  denied: 'You chose not to give access. Nothing was connected.',
  state_mismatch: 'That sign-in link expired or did not match. Try Connect again.',
  not_configured: 'Add your Google OAuth client ID and secret first.',
  expired: 'Google access expired. Connect again.',
  error: 'Google sign-in failed. Try again.',
  google: 'Google returned an error. Try again in a moment.',
};

function KeyLine({ s, what }: { s: KeyStatus; what: string }) {
  if (!s.configured) return <p className="text-sm text-ink-muted">No {what} saved yet.</p>;
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm">
      <Badge tone="health">Saved</Badge>
      {s.hint && <span className="tabular-nums text-ink-muted">ends in …{s.hint}</span>}
      <span className="text-ink-muted">{s.source === 'env' ? 'from the server .env file' : 'stored encrypted on this computer'}</span>
    </p>
  );
}

function SecretForm({ url, field, label, placeholder, extra, onSaved }: { url: string; field: string; label: string; placeholder: string; extra?: React.ReactNode; onSaved: () => void }) {
  const toast = useToast();
  const save = useSubmit((body: unknown) => api.put(url, body));
  return (
    <form noValidate className="space-y-3" onSubmit={async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const f = e.currentTarget;
      const v = formValues(f);
      if (!v[field]) delete v[field];
      if (await save.submit(v)) { f.reset(); toast('Saved'); onSaved(); }
    }}>
      <Field label={label} error={save.fields[field]} hint="Saved on the server only, encrypted. It is never shown again or sent to the browser.">
        <input name={field} type="password" autoComplete="off" spellCheck={false} placeholder={placeholder} />
      </Field>
      {extra}
      <FormFooter error={save.error} pending={save.pending} label="Save" />
    </form>
  );
}

function TestButton({ url }: { url: string }) {
  const toast = useToast();
  const test = useApiMutation(() => api.post<{ ok: boolean; message: string }>(url));
  return (
    <Button size="sm" variant="secondary" disabled={test.isPending}
      onClick={() => test.mutate(undefined, { onSuccess: (r) => toast(r.message), onError: (e) => toast(e.message) })}>
      {test.isPending ? 'Testing…' : 'Test key'}
    </Button>
  );
}

function GoogleCard({ i, onSaved }: { i: Integrations; onSaved: () => void }) {
  const toast = useToast();
  const status = useApi<GoogleStatus>('/api/google/status');
  const sync = useApiMutation(() => api.post<{ results: Array<{ added: number; updated: number; removed: number }> }>('/api/google/sync'));
  const disconnect = useApiMutation(() => api.post('/api/google/disconnect'));
  const patch = useApiMutation((v: { id: string; selected?: boolean; category?: string }) => api.patch(`/api/google/calendars/${v.id}`, v));
  const save = useSubmit((body: unknown) => api.put('/api/integrations/google', body));
  const [editing, setEditing] = useState(false);
  const s = status.data;
  const refresh = () => void status.refetch();

  return (
    <Card title="Google Calendar" icon={<CalendarDays className="size-5" />} accent="productivity" className="lg:col-span-2">
      {status.isLoading ? <Loading /> : !s ? <ErrorState onRetry={refresh} /> : (
        <div className="space-y-5">
          <p className="text-sm text-ink-muted">Read-only: your Google events appear in My Calendar. LIFEOS never changes your Google Calendar.</p>

          {s.connected && s.account ? (
            <div className="panel space-y-3 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={s.account.status === 'ACTIVE' ? 'health' : 'highlight'}>{s.account.status === 'ACTIVE' ? 'Connected' : 'Needs reconnecting'}</Badge>
                <span className="font-semibold">{s.account.email}</span>
                {s.lastSync && <span className="text-xs text-ink-muted">Last sync {DateTime.fromISO(s.lastSync.at).toRelative()}{s.lastSync.status === 'FAILED' ? ' (failed)' : ''}</span>}
              </div>
              {s.account.status !== 'ACTIVE' && <p className="text-sm text-danger">{s.account.lastError ?? 'Google access expired.'}</p>}
              <div className="flex flex-wrap gap-2">
                {s.account.status === 'ACTIVE'
                  ? <Button size="sm" disabled={sync.isPending} onClick={() => sync.mutate(undefined, { onSuccess: (r) => { const t = r.results.reduce((a, x) => ({ added: a.added + x.added, updated: a.updated + x.updated, removed: a.removed + x.removed }), { added: 0, updated: 0, removed: 0 }); toast(`Synced: ${t.added} new, ${t.updated} updated, ${t.removed} removed`); refresh(); }, onError: (e) => { toast(e.message); refresh(); } })}><RefreshCw aria-hidden className="size-4" />{sync.isPending ? 'Syncing…' : 'Sync now'}</Button>
                  : <a href="/api/google/connect" className="inline-flex h-9 items-center gap-2 rounded-xl bg-productivity-strong px-3 text-sm font-semibold text-white">Reconnect</a>}
                <Button size="sm" variant="ghost" disabled={disconnect.isPending} onClick={() => disconnect.mutate(undefined, { onSuccess: () => { toast('Disconnected. Google events were removed from LIFEOS.'); refresh(); } })}><Unplug aria-hidden className="size-4" />Disconnect</Button>
              </div>
              {s.calendars.length > 0 && (
                <fieldset>
                  <legend className="mb-2 text-sm font-semibold">Calendars to show</legend>
                  <ul className="space-y-2">{s.calendars.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-white/60 px-3 py-2">
                      <label className="flex flex-1 items-center gap-2.5 text-sm">
                        <input type="checkbox" className="size-4" checked={c.selected}
                          onChange={(e) => patch.mutate({ id: c.id, selected: e.target.checked }, { onSuccess: () => { refresh(); if (e.target.checked) sync.mutate(undefined, { onSuccess: refresh }); } })} />
                        <span aria-hidden className="size-3 rounded-full" style={{ background: c.colorHex ?? '#94a3b8' }} />
                        <span className="font-medium">{c.summary}</span>{c.primary && <Badge>Primary</Badge>}
                      </label>
                      <select aria-label={`Category for ${c.summary}`} className="h-9 rounded-lg border border-line bg-white/80 px-2 text-sm" value={c.category}
                        onChange={(e) => patch.mutate({ id: c.id, category: e.target.value }, { onSuccess: refresh })}>
                        {EVENT_CATEGORIES.map((k) => <option key={k} value={k}>{CATEGORY_STYLE[k]?.label ?? k}</option>)}
                      </select>
                    </li>
                  ))}</ul>
                </fieldset>
              )}
            </div>
          ) : s.configured && !editing ? (
            <div className="flex flex-wrap items-center gap-3">
              <a href="/api/google/connect" className="inline-flex h-10 items-center gap-2 rounded-xl bg-productivity-strong px-4 text-sm font-semibold text-white shadow-sm hover:brightness-110"><Link2 aria-hidden className="size-4" />Connect Google Calendar</a>
              <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>Change OAuth client</Button>
            </div>
          ) : null}

          {(!s.configured || editing) && !s.connected && (
            <form noValidate className="space-y-3" onSubmit={async (e: FormEvent<HTMLFormElement>) => {
              e.preventDefault();
              const v = formValues(e.currentTarget);
              if (!v.clientSecret) delete v.clientSecret;
              if (await save.submit(v)) { toast('Saved. Now connect your Google account.'); setEditing(false); onSaved(); refresh(); }
            }}>
              <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-muted">
                <li>In Google Cloud Console, turn on the Google Calendar API and create an OAuth client of type <strong className="text-ink">Web application</strong>.</li>
                <li>Add this exact authorised redirect URI: <code className="break-all rounded bg-white/80 px-1.5 py-0.5 text-ink">{i.google.redirectUri}</code></li>
                <li>Add yourself as a test user on the consent screen, then paste the client ID and secret here.</li>
              </ol>
              <Field label="OAuth client ID" error={save.fields.clientId}><input name="clientId" defaultValue={i.google.clientId ?? ''} autoComplete="off" spellCheck={false} placeholder="…apps.googleusercontent.com" /></Field>
              <Field label="OAuth client secret" error={save.fields.clientSecret} optional={i.google.configured} hint="Saved on the server only, encrypted.">
                <input name="clientSecret" type="password" autoComplete="off" spellCheck={false} />
              </Field>
              <FormFooter error={save.error} pending={save.pending} label="Save" />
            </form>
          )}
          <p className="text-xs text-ink-muted">While your Google consent screen is in “Testing”, Google ends access after 7 days; you will see “Needs reconnecting”. Publishing the app (even unverified, just for you) avoids that.</p>
        </div>
      )}
    </Card>
  );
}

const LINKS = [
  { href: 'https://aistudio.google.com/apikey', label: 'Get a Gemini API key', sub: 'Google AI Studio' },
  { href: 'https://console.cloud.google.com/apis/credentials', label: 'Google OAuth clients', sub: 'Google Cloud Console → Credentials' },
  { href: 'https://console.cloud.google.com/apis/library/calendar-json.googleapis.com', label: 'Turn on the Google Calendar API', sub: 'Google Cloud Console → Library' },
  { href: 'https://myaccount.google.com/connections', label: 'Apps with access to your Google account', sub: 'Remove LIFEOS access here' },
  { href: 'https://fdc.nal.usda.gov/api-key-signup', label: 'Get a USDA FoodData Central key', sub: 'Free, for food search' },
];

export function IntegrationsSection() {
  const i = useApi<Integrations>('/api/integrations');
  const [params, setParams] = useSearchParams();
  const ret = params.get('google');
  if (i.isLoading) return <Loading />;
  if (!i.data) return <ErrorState onRetry={() => void i.refetch()} />;
  const reload = () => void i.refetch();
  const del = async (p: string) => { await api.del(`/api/integrations/${p}`); reload(); };

  return (
    <div className="space-y-6">
      {ret && RETURN_MSG[ret] && (
        <div role="status" className="glass flex items-center gap-3 !rounded-2xl p-3 text-sm">
          <Badge tone={ret === 'connected' ? 'health' : 'highlight'}>{ret === 'connected' ? 'Done' : 'Note'}</Badge>
          <span className="flex-1">{RETURN_MSG[ret]}</span>
          <Button size="sm" variant="ghost" onClick={() => { params.delete('google'); setParams(params, { replace: true }); }}>Dismiss</Button>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        <GoogleCard i={i.data} onSaved={reload} />

        <Card title="Gemini AI" icon={<Sparkles className="size-5" />} accent="highlight">
          <div className="space-y-4">
            <p className="text-sm text-ink-muted">Powers the AI assistant. Only data you allow under Privacy is ever sent, and you approve any plan it suggests.</p>
            <KeyLine s={i.data.gemini} what="Gemini key" />
            {i.data.gemini.configured && (
              <div className="flex flex-wrap gap-2"><TestButton url="/api/integrations/gemini/test" />{i.data.gemini.source === 'settings' && <Button size="sm" variant="ghost" onClick={() => void del('gemini')}>Remove key</Button>}</div>
            )}
            <SecretForm url="/api/integrations/gemini" field="apiKey" label={i.data.gemini.configured ? 'Replace API key' : 'API key'} placeholder="Paste your Gemini API key" onSaved={reload}
              extra={<Field label="Model" hint="A model id from Google's Gemini models list."><input name="model" defaultValue={i.data.gemini.model} spellCheck={false} /></Field>} />
          </div>
        </Card>

        <Card title="USDA food search" icon={<Wheat className="size-5" />} accent="health">
          <div className="space-y-4">
            <p className="text-sm text-ink-muted">Optional. Lets Nutrition search the USDA FoodData Central database for foods not in the Indian food list.</p>
            <KeyLine s={i.data.usda} what="USDA key" />
            {i.data.usda.configured && (
              <div className="flex flex-wrap gap-2"><TestButton url="/api/integrations/usda/test" />{i.data.usda.source === 'settings' && <Button size="sm" variant="ghost" onClick={() => void del('usda')}>Remove key</Button>}</div>
            )}
            <SecretForm url="/api/integrations/usda" field="apiKey" label={i.data.usda.configured ? 'Replace API key' : 'API key'} placeholder="Paste your USDA key" onSaved={reload} />
          </div>
        </Card>

        <Card title="Helpful links" icon={<KeyRound className="size-5" />} className="lg:col-span-2">
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {LINKS.map((l) => (
              <li key={l.href}>
                <a href={l.href} target="_blank" rel="noopener noreferrer" className="panel flex items-start gap-3 p-3 hover:bg-white/80">
                  <ExternalLink aria-hidden className="mt-0.5 size-4 shrink-0 text-productivity-strong" />
                  <span><span className="block text-sm font-semibold">{l.label}</span><span className="block text-xs text-ink-muted">{l.sub}</span></span>
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
