import { useState } from 'react';
import { DateTime } from 'luxon';
import { Activity, AlertTriangle, CalendarSync, CheckCircle2, Copy, History, Info, KeyRound, RefreshCw, Smartphone, Trash2 } from 'lucide-react';
import { api, useApi, useApiMutation } from '../../lib/queries';
import { Badge, Button, Card, ErrorState, Field, Loading, Modal, useToast } from '../../components/ui';

interface Device {
  id: string; name: string; keyHint: string; status: 'waiting' | 'ok' | 'error'; lastError: string | null;
  lastUsedAt: string | null; lastHealthAt: string | null; lastCalendarAt: string | null; rotatedAt: string | null; createdAt: string;
}
interface DeviceInfo {
  receiver: { enabled: boolean; port: number | null; urls: string[] };
  devices: Device[];
  lastReceived: { at: string; date: string; steps: number | null; activeEnergyKcal: number | null; distanceKm: number | null } | null;
  calendar: { events: number; lastAt: string | null };
}
interface SyncLog { id: string; deviceName: string; kind: 'HEALTH' | 'CALENDAR'; ok: boolean; message: string; createdAt: string }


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

const ago = (iso: string | null) => (iso ? DateTime.fromISO(iso).toRelative() : null);
const code = 'rounded bg-white/70 px-1';

/**
 * Your hosted LIFEOS address (e.g. on Vercel), so the phone can send from any network. Not a secret: set
 * LIFEOS_PUBLIC_SITE_URL in apps/web/.env.local on the laptop copy. Unset: the laptop's own address is shown.
 */
const PRODUCTION_ORIGIN = ((import.meta.env.LIFEOS_PUBLIC_SITE_URL as string | undefined) ?? '').trim().replace(/\/$/, '') || null;

/** The address the phone should use: this site when hosted; the production site from the laptop copy. */
function useEndpoints() {
  const here = window.location.origin;
  const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(here);
  const origin = local && PRODUCTION_ORIGIN ? PRODUCTION_ORIGIN : here;
  return { local, hostedKnown: Boolean(PRODUCTION_ORIGIN), health: `${origin}/api/device/health`, calendar: `${origin}/api/device/calendar` };
}

function StatusBadge({ d }: { d: Device }) {
  if (d.status === 'ok') return <Badge tone="health"><CheckCircle2 aria-hidden className="size-3" />Connected</Badge>;
  if (d.status === 'error') return <Badge tone="highlight"><AlertTriangle aria-hidden className="size-3" />Last sync failed</Badge>;
  return <Badge>Waiting for first sync</Badge>;
}

/** Shows a key exactly once, right after it is made. */
function KeyModal({ token, onClose }: { token: string | null; onClose: () => void }) {
  return (
    <Modal open={token !== null} onClose={onClose} title="Your device key" description="Copy it into both Shortcuts now. It is shown only this once; LIFEOS keeps just a fingerprint of it, so it can't show it again.">
      {token && <CopyLine text={token} label="device key" />}
      <p className="mt-3 text-xs text-ink-muted">In each Shortcut, the Authorization header is <code className={code}>Bearer</code>, a space, then this key.</p>
      <div className="mt-4 flex justify-end"><Button onClick={onClose}>I've copied it</Button></div>
    </Modal>
  );
}

function DevicesCard() {
  const toast = useToast();
  const info = useApi<DeviceInfo>('/api/device/info', { refetchInterval: 30_000 });
  const create = useApiMutation((name: string) => api.post<{ device: Device; token: string }>('/api/device/devices', { name }));
  const regen = useApiMutation((id: string) => api.post<{ device: Device; token: string }>(`/api/device/devices/${id}/regenerate`, {}));
  const revoke = useApiMutation((id: string) => api.del(`/api/device/devices/${id}`));
  const [name, setName] = useState('');
  const [fresh, setFresh] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'regen' | 'revoke'; d: Device } | null>(null);
  if (info.isLoading) return <Card title="Devices" icon={<Smartphone className="size-5" />}><Loading /></Card>;
  if (!info.data) return <ErrorState message={info.error?.message} onRetry={() => void info.refetch()} />;
  const { devices } = info.data;

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    create.mutate(name.trim() || 'My iPhone', { onSuccess: (r) => { setFresh(r.token); setName(''); }, onError: (err) => toast(err.message) });
  };
  const act = () => {
    if (!confirm) return;
    const { kind, d } = confirm;
    setConfirm(null);
    if (kind === 'regen') regen.mutate(d.id, { onSuccess: (r) => setFresh(r.token), onError: (err) => toast(err.message) });
    else revoke.mutate(d.id, { onSuccess: () => toast(`${d.name} can no longer send data`), onError: (err) => toast(err.message) });
  };

  return (
    <Card title="Devices" icon={<Smartphone className="size-5" />} accent="productivity" className="lg:col-span-2"
      info="Each phone gets its own key. LIFEOS stores only a fingerprint of the key, so it can't be read back. Revoking a device stops its key at once; what it already sent stays.">
      <div className="space-y-4 text-sm">
        {devices.length === 0 ? (
          <p className="text-ink-muted">No devices yet. Add your iPhone below, then build the two Shortcuts.</p>
        ) : (
          <ul className="space-y-2">
            {devices.map((d) => (
              <li key={d.id} className="rounded-2xl bg-white/60 px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <KeyRound aria-hidden className="size-4 text-ink-muted" />
                  <span className="font-semibold text-ink">{d.name}</span>
                  <code className="text-xs text-ink-faint">{d.keyHint}</code>
                  <StatusBadge d={d} />
                  <span className="ml-auto flex gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setConfirm({ kind: 'regen', d })}><RefreshCw aria-hidden className="size-4" />New key</Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirm({ kind: 'revoke', d })}><Trash2 aria-hidden className="size-4" />Revoke</Button>
                  </span>
                </div>
                <dl className="mt-2 grid gap-x-6 gap-y-1 text-xs text-ink-muted sm:grid-cols-3">
                  <div><dt className="inline">Health: </dt><dd className="inline text-ink">{ago(d.lastHealthAt) ?? 'not synced yet'}</dd></div>
                  <div><dt className="inline">Calendar: </dt><dd className="inline text-ink">{ago(d.lastCalendarAt) ?? 'not synced yet'}</dd></div>
                  <div><dt className="inline">Added: </dt><dd className="inline text-ink">{DateTime.fromISO(d.createdAt).toFormat('d LLL yyyy')}{d.rotatedAt ? ` · key renewed ${ago(d.rotatedAt)}` : ''}</dd></div>
                </dl>
                {d.lastError && <p role="alert" className="mt-2 rounded-xl bg-highlight-soft px-3 py-1.5 text-xs text-ink">{d.lastError}</p>}
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={add} className="flex flex-wrap items-end gap-2">
          <Field label="Device name" className="min-w-48 flex-1">
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="My iPhone" />
          </Field>
          <Button type="submit" variant="secondary" loading={create.isPending} disabled={devices.length >= 10}>Add device and get a key</Button>
        </form>
      </div>

      <KeyModal token={fresh} onClose={() => setFresh(null)} />
      <Modal open={confirm !== null} onClose={() => setConfirm(null)}
        title={confirm?.kind === 'regen' ? `New key for ${confirm.d.name}?` : `Revoke ${confirm?.d.name}?`}
        description={confirm?.kind === 'regen'
          ? 'The current key stops working straight away. Put the new key into both Shortcuts on the phone.'
          : 'Its key stops working straight away. Steps and events it already sent stay in LIFEOS.'}>
        <div className="mt-2 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirm(null)}>Cancel</Button>
          <Button variant={confirm?.kind === 'revoke' ? 'danger' : 'primary'} onClick={act}>{confirm?.kind === 'regen' ? 'Make a new key' : 'Revoke'}</Button>
        </div>
      </Modal>
    </Card>
  );
}

function WifiNote({ info }: { info: DeviceInfo | undefined }) {
  const ep = useEndpoints();
  if (!ep.local) return null;
  return (
    <p className="rounded-xl bg-highlight-soft px-3 py-2 text-xs text-ink">
      {ep.hostedKnown
        ? "You're on the laptop copy of LIFEOS. The address above is your hosted site: add the device and its key there (Settings → iPhone on the hosted site), not here."
        : "You're on the laptop copy of LIFEOS. To send from anywhere, put your hosted site's address in LIFEOS_PUBLIC_SITE_URL (apps/web/.env.local); this laptop address only works on the same Wi-Fi."}
      {info?.receiver.enabled && info.receiver.urls[0] ? <> Home Wi-Fi only: <code className={code}>{info.receiver.urls[0]}</code>.</> : null}
    </p>
  );
}

function HealthSyncCard() {
  const ep = useEndpoints();
  const info = useApi<DeviceInfo>('/api/device/info');
  const last = info.data?.lastReceived;
  return (
    <Card title="Apple Health sync" icon={<Activity className="size-5" />} accent="health"
      info="A Shortcut on your iPhone reads today's steps, active energy and walking + running distance from Apple Health and sends them here over HTTPS. Sending again the same day updates that day.">
      <div className="space-y-3 text-sm">
        <CopyLine text={ep.health} label="health address" />
        <WifiNote info={info.data} />
        <p className="text-ink-muted">
          {last ? <>Last received {ago(last.at)} for {DateTime.fromISO(last.date).toFormat('d LLL')}: <b className="text-ink">{[last.steps !== null && `${last.steps.toLocaleString('en-IN')} steps`, last.activeEnergyKcal !== null && `${Math.round(last.activeEnergyKcal)} kcal`, last.distanceKm !== null && `${last.distanceKm} km`].filter(Boolean).join(', ')}</b>.</> : 'Nothing received from Apple Health yet.'}
        </p>
        <details className="rounded-2xl bg-white/55 p-3">
          <summary className="cursor-pointer font-semibold text-ink">Build the Health Shortcut (about 5 minutes)</summary>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-ink-muted">
            <li>Open <b className="text-ink">Shortcuts</b> → <b className="text-ink">+</b>. Name it “LIFEOS Health”.</li>
            <li>Add <b className="text-ink">Find Health Samples</b>: Type <i>Steps</i>, Start Date <i>is today</i>. Add <b className="text-ink">Calculate Statistics</b> → <i>Sum</i>.</li>
            <li>Do the same for <i>Active Energy</i> and <i>Walking + Running Distance</i> (unit km).</li>
            <li>Add <b className="text-ink">Get Contents of URL</b> with the address above. Tap ▸ Show More: Method <b className="text-ink">POST</b>; Headers <code className={code}>Authorization</code> = <code className={code}>Bearer YOUR_DEVICE_KEY</code> and <code className={code}>Content-Type</code> = <code className={code}>application/json</code>; Request Body <b className="text-ink">JSON</b> with Number fields <code>steps</code>, <code>activeEnergyKcal</code>, <code>distanceKm</code> set to the three sums.</li>
            <li>Add <b className="text-ink">Show Result</b> (Contents of URL) and run it once. You should see “LIFEOS saved … steps”.</li>
            <li><b className="text-ink">Automation</b> → <b className="text-ink">+</b> → <b className="text-ink">Time of Day</b>, e.g. every 2 hours or 9 PM daily → LIFEOS Health → <b className="text-ink">Run Immediately</b>.</li>
          </ol>
          <p className="mt-2 text-xs text-ink-faint">Missing fields are fine: only what you send is changed. To send a past day add a Text field <code>date</code> like 2026-12-24.</p>
        </details>
      </div>
    </Card>
  );
}

function CalendarSyncCard() {
  const ep = useEndpoints();
  const info = useApi<DeviceInfo>('/api/device/info');
  const d = info.data;
  return (
    <Card title="iPhone Calendar sync" icon={<CalendarSync className="size-5" />} accent="productivity"
      info="A Shortcut sends the next 30 days of your iPhone's Calendar (including iCloud, Google or Outlook calendars on the phone). New events are added, changed ones updated, and ones you deleted or cancelled on the phone are removed. They are read-only in LIFEOS; events you made in LIFEOS are never touched.">
      <div className="space-y-3 text-sm">
        <CopyLine text={ep.calendar} label="calendar address" />
        <WifiNote info={d} />
        <p className="text-ink-muted">
          {d?.calendar.lastAt ? <>Last synced {ago(d.calendar.lastAt)} · <b className="text-ink">{d.calendar.events}</b> iPhone {d.calendar.events === 1 ? 'event' : 'events'} in LIFEOS.</> : 'Nothing received from the iPhone Calendar yet.'}
        </p>
        <details className="rounded-2xl bg-white/55 p-3">
          <summary className="cursor-pointer font-semibold text-ink">Build the Calendar Shortcut</summary>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-ink-muted">
            <li>New Shortcut “LIFEOS Calendar” → <b className="text-ink">Find Calendar Events</b> where <i>Start Date is in the next 30 days</i>, sort by Start Date, no limit.</li>
            <li><b className="text-ink">Repeat with Each</b> event → inside it a <b className="text-ink">Dictionary</b>: <code>title</code> = Title, <code>start</code> = Start Date, <code>end</code> = End Date, <code>allDay</code> = Is All Day (Boolean), <code>location</code> = Location, <code>calendar</code> = Calendar. Tap each date → <b className="text-ink">Date Format: ISO 8601</b>, include time.</li>
            <li>After <b className="text-ink">End Repeat</b>: <b className="text-ink">Get Contents of URL</b> with the address above. Tap ▸ Show More and set <b className="text-ink">Method: POST</b> (it starts as GET). Headers <code className={code}>Authorization</code> = <code className={code}>Bearer YOUR_DEVICE_KEY</code> and <code className={code}>Content-Type</code> = <code className={code}>application/json</code>. Request Body <b className="text-ink">JSON</b> with an Array field <code>events</code> = <i>Repeat Results</i>.</li>
            <li>Add <b className="text-ink">Show Result</b> and run it once: “LIFEOS synced … events”.</li>
            <li><b className="text-ink">Automation</b> → Time of Day every few hours (or “When Calendar is closed”) → Run Immediately.</li>
          </ol>
          <div className="mt-3 rounded-xl bg-white/70 p-2 text-xs text-ink-muted">
            <p className="font-semibold text-ink">If it doesn't work</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              <li>“Use POST” or “This endpoint does not exist”: the Method is still GET, or the address was opened in Safari. Set Method to POST in the Shortcut.</li>
              <li>“Missing device key” / “Unknown or revoked”: check the Authorization header is <code>Bearer</code>, one space, then the whole key.</li>
              <li>“None of the events could be read”: set each date's format to ISO 8601 with time.</li>
            </ul>
          </div>
          <p className="mt-2 text-xs text-ink-faint">Notes stay on the phone. To send them, add a <code>notes</code> key and, next to <code>events</code>, a Boolean field <code>includeNotes</code> = true. If Google Calendar is also connected in Integrations, the same event may show twice.</p>
        </details>
      </div>
    </Card>
  );
}

function SyncHistoryCard() {
  const log = useApi<{ logs: SyncLog[] }>('/api/device/sync-log', { refetchInterval: 30_000 });
  return (
    <Card title="Sync history" icon={<History className="size-5" />} className="lg:col-span-2" info="The last 50 syncs from your devices, newest first. Failed ones say what to fix.">
      {log.isLoading ? <Loading /> : !log.data ? <ErrorState message={log.error?.message} onRetry={() => void log.refetch()} /> : log.data.logs.length === 0 ? (
        <p className="text-sm text-ink-muted">No syncs yet. Run one of the Shortcuts once and it shows up here.</p>
      ) : (
        <ul className="max-h-80 divide-y divide-white/60 overflow-y-auto text-sm">
          {log.data.logs.map((l) => (
            <li key={l.id} className="flex items-start gap-3 py-2">
              {l.ok ? <CheckCircle2 aria-label="Succeeded" className="mt-0.5 size-4 shrink-0 text-health" /> : <AlertTriangle aria-label="Failed" className="mt-0.5 size-4 shrink-0 text-danger" />}
              <span className="w-20 shrink-0 font-medium text-ink">{l.kind === 'HEALTH' ? 'Health' : 'Calendar'}</span>
              <span className={l.ok ? 'min-w-0 flex-1 text-ink-muted' : 'min-w-0 flex-1 text-ink'}>{l.message}</span>
              <span className="shrink-0 text-right text-xs text-ink-faint" title={DateTime.fromISO(l.createdAt).toFormat('d LLL yyyy, HH:mm:ss')}>{l.deviceName} · {ago(l.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function HealthDataSection() {
  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <DevicesCard />
        <HealthSyncCard />
        <CalendarSyncCard />
        <SyncHistoryCard />
        <Card title="Why not Google Fit or Google Health?" icon={<Info className="size-5" />}>
          <p className="text-sm text-ink-muted">
            Google stopped accepting new developers for the Google Fit APIs in May 2024, so LIFEOS can't read Fit data.
            Your iPhone already records steps and active energy in Apple Health, so the Shortcut reads from there. You can still type steps by hand on the Health page.
          </p>
        </Card>
      </div>
    </div>
  );
}
