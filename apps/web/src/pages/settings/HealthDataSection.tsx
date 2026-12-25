import { useRef, useState } from 'react';
import { DateTime } from 'luxon';
import { CalendarSync, Copy, FileUp, Info, KeyRound, Smartphone, Trash2 } from 'lucide-react';
import { api, useApi, useApiMutation } from '../../lib/queries';
import { ApiError } from '../../lib/api';
import { Badge, Button, Card, ErrorState, Field, Loading, Modal, useToast } from '../../components/ui';

interface Preview { dryRun: boolean; days: number; records: number; from: string | null; to: string | null; lastDays: Array<{ date: string; steps: number | null; kcal: number | null; km: number | null }>; saved?: number; skipped?: number }
interface DeviceInfo {
  receiver: { enabled: boolean; port: number | null; urls: string[] };
  tokens: Array<{ id: string; name: string; lastUsedAt: string | null; createdAt: string }>;
  lastReceived: { at: string; steps: number | null; activeEnergyKcal: number | null } | null;
  calendar: { events: number; lastAt: string | null };
}

function csrf(): string {
  const m = document.cookie.split('; ').find((c) => c.startsWith('lifeos_csrf=') || c.startsWith('__Host-lifeos_csrf='));
  return m ? decodeURIComponent(m.split('=').slice(1).join('=')) : '';
}

/** Streams the file to the server as-is (it may be hundreds of MB). */
async function uploadExport(file: File, dryRun: boolean, since: string): Promise<Preview> {
  if (!csrf()) await fetch('/api/auth/csrf', { credentials: 'same-origin' });
  const qs = new URLSearchParams({ dryRun: String(dryRun), ...(since ? { since } : {}) });
  const res = await fetch(`/api/device/apple-import?${qs}`, {
    method: 'POST', credentials: 'same-origin', body: file,
    headers: { 'Content-Type': 'application/octet-stream', 'X-CSRF-Token': csrf(), Accept: 'application/json' },
  });
  const data = (await res.json().catch(() => null)) as (Preview & { error?: { code: string; message: string } }) | null;
  if (!res.ok) throw new ApiError(res.status, data?.error?.code ?? 'http_error', data?.error?.message ?? `Upload failed (${res.status})`);
  return data!;
}

function AppleImportCard() {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [since, setSince] = useState(DateTime.now().minus({ months: 3 }).toISODate()!);
  const [busy, setBusy] = useState<'preview' | 'import' | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (dry: boolean) => {
    if (!file) return;
    setBusy(dry ? 'preview' : 'import'); setError(null);
    try {
      const r = await uploadExport(file, dry, since);
      setPreview(r);
      if (!dry) toast(`Imported ${r.saved} ${r.saved === 1 ? 'day' : 'days'} from Apple Health`);
    } catch (e) { setError(e instanceof Error ? e.message : 'Upload failed'); } finally { setBusy(null); }
  };
  return (
    <Card title="Option 1 · Apple Health export" icon={<FileUp className="size-5" />} accent="health"
      info="Steps, active energy, walking distance, exercise minutes and flights climbed, one total per day. If both your iPhone and a watch counted steps, the larger total is used so nothing is counted twice.">
      <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-ink-muted">
        <li>On your iPhone open <b className="text-ink">Health</b>, tap your picture (top right), then <b className="text-ink">Export All Health Data</b>.</li>
        <li>Send <b className="text-ink">export.zip</b> to this laptop (AirDrop to a Mac, iCloud Drive, Google Drive, email or a cable).</li>
        <li>Choose the file below, check the preview, then import. Repeat whenever you like; days are updated, never duplicated.</li>
      </ol>
      <div className="space-y-3">
        <input ref={input} type="file" accept=".zip,.xml,application/zip,text/xml" className="sr-only" aria-label="Apple Health export file"
          onChange={(e) => { setFile(e.target.files?.[0] ?? null); setPreview(null); setError(null); }} />
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => input.current?.click()}><FileUp aria-hidden className="size-4" />{file ? 'Choose another file' : 'Choose export.zip'}</Button>
          {file && <span className="text-sm text-ink-muted">{file.name} · {(file.size / 1048576).toFixed(1)} MB</span>}
        </div>
        <Field label="Only days from" hint="Older days are skipped. Clear it to import everything.">
          <input type="date" value={since} onChange={(e) => setSince(e.target.value)} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button disabled={!file || busy !== null} onClick={() => void run(true)}>{busy === 'preview' ? 'Reading file…' : 'Preview'}</Button>
          {preview?.dryRun && preview.days > 0 && <Button variant="secondary" disabled={busy !== null} onClick={() => void run(false)}>{busy === 'import' ? 'Importing…' : `Import ${preview.days} days`}</Button>}
        </div>
        {busy && <div aria-hidden className="h-2 overflow-hidden rounded-full bg-white/60"><div className="shimmer h-full" /></div>}
        {error && <ErrorState message={error} />}
        {preview && (
          <div role="status" className="rounded-2xl bg-white/65 p-3 text-sm">
            <p className="font-semibold text-ink">{preview.dryRun ? `Found ${preview.days} days` : `Imported ${preview.saved} days`} {preview.from && `(${preview.from} to ${preview.to})`} from {preview.records.toLocaleString('en-IN')} records.</p>
            {preview.lastDays.length > 0 && (
              <table className="mt-2 w-full text-xs">
                <caption className="sr-only">Most recent days in the file</caption>
                <thead><tr className="text-left text-ink-muted"><th scope="col">Day</th><th scope="col" className="text-right">Steps</th><th scope="col" className="text-right">Active kcal</th><th scope="col" className="text-right">km</th></tr></thead>
                <tbody>{preview.lastDays.map((d) => (
                  <tr key={d.date} className="border-t border-white/70"><td className="py-0.5">{d.date}</td><td className="text-right tabular-nums">{d.steps?.toLocaleString('en-IN') ?? '–'}</td><td className="text-right tabular-nums">{d.kcal === null ? '–' : Math.round(d.kcal)}</td><td className="text-right tabular-nums">{d.km?.toFixed(1) ?? '–'}</td></tr>
                ))}</tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

function CopyLine({ text, label }: { text: string; label: string }) {
  const toast = useToast();
  return (
    <div className="flex items-center gap-2 rounded-xl bg-white/75 px-3 py-2">
      <code className="min-w-0 flex-1 truncate text-sm">{text}</code>
      <button type="button" aria-label={`Copy ${label}`} className="rounded-lg p-1 text-ink-muted hover:bg-white hover:text-ink"
        onClick={() => void navigator.clipboard.writeText(text).then(() => toast('Copied'))}><Copy aria-hidden className="size-4" /></button>
    </div>
  );
}

function ShortcutCard() {
  const toast = useToast();
  const info = useApi<DeviceInfo>('/api/device/info');
  const create = useApiMutation((name: string) => api.post<{ id: string; name: string; token: string }>('/api/device/tokens', { name }));
  const remove = useApiMutation((id: string) => api.del(`/api/device/tokens/${id}`));
  const [fresh, setFresh] = useState<string | null>(null);
  if (info.isLoading) return <Card title="Option 2 · iPhone Shortcut" icon={<Smartphone className="size-5" />}><Loading /></Card>;
  if (!info.data) return <ErrorState message={info.error?.message} onRetry={() => void info.refetch()} />;
  const { receiver, tokens, lastReceived } = info.data;
  const url = receiver.urls[0] ?? 'http://<this-laptop-IP>:4111/device/health';
  return (
    <Card title="Option 2 · iPhone Shortcut (daily, automatic)" icon={<Smartphone className="size-5" />} accent="productivity"
      info="Your iPhone sends today's totals straight to LIFEOS over your home Wi-Fi. Only the health receiver is reachable from the phone, and only with your device key.">
      <div className="space-y-4 text-sm">
        {!receiver.enabled ? (
          <div className="rounded-2xl bg-highlight-soft p-3">
            <p className="font-semibold text-ink">Turn on the phone receiver first</p>
            <p className="mt-1 text-ink-muted">Add <code className="rounded bg-white/70 px-1">DEVICE_SYNC_PORT=4111</code> to the <code className="rounded bg-white/70 px-1">.env</code> file in the LIFEOS folder, then restart LIFEOS. Windows will ask once whether to allow it on private networks: choose <b>Private</b> only.</p>
          </div>
        ) : (
          <div>
            <p className="mb-1 font-semibold text-ink">Receiver address <Badge tone="health">On</Badge></p>
            {receiver.urls.length === 0 ? <p className="text-ink-muted">Connect this laptop to Wi-Fi to get an address.</p> : receiver.urls.map((u) => <CopyLine key={u} text={u} label="address" />)}
            <p className="mt-1 text-xs text-ink-muted">Your phone and laptop must be on the same Wi-Fi.</p>
          </div>
        )}

        <div>
          <p className="mb-1 font-semibold text-ink">Device keys</p>
          {tokens.length === 0 ? <p className="text-ink-muted">No device keys yet.</p> : (
            <ul className="space-y-1">
              {tokens.map((t) => (
                <li key={t.id} className="flex items-center gap-2 rounded-xl bg-white/60 px-3 py-1.5">
                  <KeyRound aria-hidden className="size-4 text-ink-muted" />
                  <span className="flex-1">{t.name}</span>
                  <span className="text-xs text-ink-muted">{t.lastUsedAt ? `used ${DateTime.fromISO(t.lastUsedAt).toRelative()}` : 'never used'}</span>
                  <button type="button" aria-label={`Remove ${t.name}`} className="rounded-lg p-1 text-ink-muted hover:bg-danger-soft hover:text-danger"
                    onClick={() => remove.mutate(t.id, { onSuccess: () => toast('Device key removed') })}><Trash2 aria-hidden className="size-4" /></button>
                </li>
              ))}
            </ul>
          )}
          <Button size="sm" variant="secondary" className="mt-2" disabled={create.isPending || tokens.length >= 5}
            onClick={() => create.mutate('My iPhone', { onSuccess: (r) => setFresh(r.token), onError: (e) => toast(e.message) })}>Create a device key</Button>
        </div>

        {lastReceived && <p className="text-xs text-ink-muted">Last received {DateTime.fromISO(lastReceived.at).toRelative()}: {lastReceived.steps?.toLocaleString('en-IN')} steps{lastReceived.activeEnergyKcal !== null ? `, ${Math.round(lastReceived.activeEnergyKcal)} kcal` : ''}.</p>}

        <details className="rounded-2xl bg-white/55 p-3">
          <summary className="cursor-pointer font-semibold text-ink">Build the Shortcut (about 5 minutes)</summary>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-ink-muted">
            <li>Open <b className="text-ink">Shortcuts</b> on your iPhone and tap <b className="text-ink">+</b>.</li>
            <li>Add <b className="text-ink">Find Health Samples</b>: type <i>Steps</i>, start date <i>is today</i>. Then add <b className="text-ink">Calculate Statistics</b> → <i>Sum</i>. Rename the result “Steps”.</li>
            <li>Repeat for <i>Active Energy</i> (call it “Energy”) and <i>Walking + Running Distance</i> (“Distance”, in km).</li>
            <li>Add <b className="text-ink">Get Contents of URL</b> with the receiver address above. Tap ▸: Method <b className="text-ink">POST</b>; add header <code className="rounded bg-white/70 px-1">Authorization</code> = <code className="rounded bg-white/70 px-1">Bearer</code> + a space + your device key; Request Body <b className="text-ink">JSON</b> with number fields <code>steps</code>, <code>activeEnergyKcal</code>, <code>distanceKm</code> set to the three results.</li>
            <li>Run it once. LIFEOS replies “LIFEOS saved … steps”.</li>
            <li>Make it automatic: <b className="text-ink">Automation</b> tab → <b className="text-ink">Time of Day</b> (for example 9 PM, daily) → run your shortcut → turn off “Ask before running”.</li>
          </ol>
          <p className="mt-2 text-xs text-ink-faint">Action names can differ a little between iOS versions. Health may ask you once to allow Shortcuts to read Steps, Active Energy and Distance. Sending again on the same day updates that day.</p>
          <p className="mt-2 text-xs text-ink-muted">Test from this laptop: <code className="break-all rounded bg-white/70 px-1">curl -X POST {url} -H "Authorization: Bearer YOUR_KEY" -H "Content-Type: application/json" -d "{'{'}\"steps\":1234{'}'}"</code></p>
        </details>
      </div>

      <Modal open={fresh !== null} onClose={() => setFresh(null)} title="Your device key" description="Copy it into the Shortcut now. It is shown only once; LIFEOS keeps just a fingerprint of it.">
        {fresh && <CopyLine text={fresh} label="device key" />}
        <div className="mt-4 flex justify-end"><Button onClick={() => setFresh(null)}>I've copied it</Button></div>
      </Modal>
    </Card>
  );
}

function CalendarShortcutCard() {
  const info = useApi<DeviceInfo>('/api/device/info');
  const d = info.data;
  const url = (d?.receiver.urls[0] ?? 'http://<this-laptop-IP>:4111/device/health').replace(/\/device\/health$/, '/device/calendar');
  return (
    <Card title="iPhone Calendar → LIFEOS calendar" icon={<CalendarSync className="size-5" />} accent="productivity" className="lg:col-span-2"
      info="Your iPhone's Calendar app (including any iCloud, Google or Outlook calendars on it) is sent to LIFEOS by a Shortcut. Each run replaces the iPhone events for the next 30 days, so changes and deletions on the phone come through. They are read-only here.">
      <div className="grid gap-5 text-sm lg:grid-cols-2">
        <div className="space-y-3">
          <p className="text-ink-muted">Uses the same receiver and device key as steps (Option 2 above).</p>
          {d?.receiver.enabled && d.receiver.urls.length > 0 ? <CopyLine text={url} label="calendar address" /> : <p className="rounded-xl bg-highlight-soft px-3 py-2">Turn on the phone receiver first (see Option 2).</p>}
          <p className="text-ink-muted">
            {d?.calendar.lastAt ? <>Last received {DateTime.fromISO(d.calendar.lastAt).toRelative()} · <b className="text-ink">{d.calendar.events}</b> iPhone {d.calendar.events === 1 ? 'event' : 'events'} in LIFEOS.</> : 'Nothing received from the iPhone Calendar yet.'}
          </p>
          <p className="text-xs text-ink-faint">If your phone shows your Google calendar too, don't also connect Google Calendar in Integrations, or events will appear twice.</p>
        </div>
        <details className="rounded-2xl bg-white/55 p-3" open>
          <summary className="cursor-pointer font-semibold text-ink">Build the calendar Shortcut</summary>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-ink-muted">
            <li>New Shortcut → add <b className="text-ink">Find Calendar Events</b>: <i>Start Date is in the next 30 days</i>, sort by Start Date, no limit.</li>
            <li>Add <b className="text-ink">Repeat with Each</b> (the events). Inside it add <b className="text-ink">Dictionary</b> with keys:
              <code className="mx-1">title</code> = Repeat Item's Title, <code className="mx-1">start</code> = Start Date, <code className="mx-1">end</code> = End Date, <code className="mx-1">allDay</code> = Is All Day, <code className="mx-1">location</code> = Location, <code className="mx-1">calendar</code> = Calendar.
              Tap each date and set <b className="text-ink">Date Format → ISO 8601</b> (include time).</li>
            <li>After <b className="text-ink">End Repeat</b>, add <b className="text-ink">Get Contents of URL</b> with the address on the left: Method <b className="text-ink">POST</b>, header <code>Authorization</code> = <code>Bearer</code> + space + your device key, Request Body <b className="text-ink">JSON</b> with one field <code>events</code> (type Array) = <i>Repeat Results</i>.</li>
            <li>Run it. LIFEOS replies “LIFEOS saved … events”.</li>
            <li><b className="text-ink">Automation</b> → Time of Day, every hour or a few times a day (or “When I open Calendar”) → run it, without asking.</li>
          </ol>
          <p className="mt-2 text-xs text-ink-faint">Action names can differ slightly between iOS versions. Calendar may ask once to allow Shortcuts access. Notes are not sent unless you add a <code>notes</code> key.</p>
        </details>
      </div>
    </Card>
  );
}

export function HealthDataSection() {
  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <AppleImportCard />
        <ShortcutCard />
        <CalendarShortcutCard />
      </div>
      <Card title="Why not Google Fit or Google Health?" icon={<Info className="size-5" />}>
        <p className="text-sm text-ink-muted">
          Google stopped accepting new developers for the Google Fit APIs in May 2024 and is moving them into the Google Health app, so a new app like LIFEOS can't sign up to read Fit data.
          Your iPhone already records steps and active energy in Apple Health, so the two options above read from there. You can still type steps by hand on the Health page.
          Sleep tracking is turned off in LIFEOS.
        </p>
      </Card>
    </div>
  );
}
