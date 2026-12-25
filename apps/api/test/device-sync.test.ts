import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { DateTime } from 'luxon';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { shortcutNumber } from '../src/services/deviceSync';
import { resetDb, signedInUser } from './helpers';

/**
 * The hosted phone-sync endpoints (/api/device/health and /api/device/calendar), exercised the way the
 * Vercel deployment runs: the iPhone sends only a Bearer device key: no cookie, no CSRF token.
 */
const app = createApp({ registerLimit: 1000 });
const KEY = 'k'.repeat(20) + 'private-link-key-123456';
const hosted = createApp({ singleUser: true, ownerKey: KEY, registerLimit: 1000 });
const host = 'lifeos-three-murex.vercel.app';
beforeAll(resetDb);
const today = () => DateTime.now().setZone('Asia/Kolkata').toISODate()!;
const plus = (d: string, n: number) => DateTime.fromISO(d).plus({ days: n }).toISODate()!;
type User = Awaited<ReturnType<typeof signedInUser>> & { userId: string };
async function user(): Promise<User> {
  const c = await signedInUser(app);
  const u = await prisma.user.findUniqueOrThrow({ where: { email: c.email } });
  return { ...c, userId: u.id };
}

async function device(c: User, name = 'iPhone 15') {
  const b = (await c.post('/api/device/devices', { name }).expect(201)).body as { device: { id: string; keyHint: string; status: string }; token: string };
  return { id: b.device.id, token: b.token, view: b.device };
}
const health = (token: string | null, body: unknown, a = app) => {
  const r = request(a).post('/api/device/health').set('Host', host);
  if (token) r.set('Authorization', `Bearer ${token}`);
  return r.send(body as object);
};
const calendar = (token: string, body: unknown) => request(app).post('/api/device/calendar').set('Authorization', `Bearer ${token}`).send(body as object);
const steps = async (userId: string) => prisma.dailySteps.findMany({ where: { userId, source: 'device' }, orderBy: { date: 'asc' } });

describe('device management', () => {
  it('shows the key once; afterwards only a hint; regenerate replaces it; revoke stops it; strangers cannot touch it', async () => {
    const c = await user();
    const d = await device(c);
    expect(d.token).toMatch(/^lfd_[A-Za-z0-9_-]{20,}$/);
    expect(d.view).toMatchObject({ status: 'waiting', keyHint: `${d.token.slice(0, 8)}…` });
    const info = (await c.get('/api/device/info').expect(200)).body;
    expect(JSON.stringify(info)).not.toContain(d.token);
    // Only the hash is stored.
    const row = await prisma.deviceToken.findUniqueOrThrow({ where: { id: d.id } });
    expect(row.tokenHash).not.toContain(d.token);
    expect(JSON.stringify(row)).not.toContain(d.token);

    await health(d.token, { steps: 100 }).expect(200);
    await c.patch(`/api/device/devices/${d.id}`, { name: 'Phone' }).expect(200);
    const regen = (await c.post(`/api/device/devices/${d.id}/regenerate`, {}).expect(200)).body;
    expect(regen.token).not.toBe(d.token);
    expect(regen.device).toMatchObject({ id: d.id, name: 'Phone' });
    await health(d.token, { steps: 200 }).expect(401); // old key dead
    await health(regen.token, { steps: 300 }).expect(200);

    const other = await user();
    await other.del(`/api/device/devices/${d.id}`).expect(404);
    await other.post(`/api/device/devices/${d.id}/regenerate`, {}).expect(404);
    await other.patch(`/api/device/devices/${d.id}`, { name: 'mine now' }).expect(404);
    expect((await other.get('/api/device/info')).body.devices).toEqual([]);
    expect((await other.get('/api/device/sync-log')).body.logs).toEqual([]);

    await c.del(`/api/device/devices/${d.id}`).expect(204);
    await health(regen.token, { steps: 1 }).expect(401);
    // Data and history stay after revoking.
    expect((await steps(c.userId)).at(-1)?.steps).toBe(300);
    expect((await c.get('/api/device/sync-log').expect(200)).body.logs[0]).toMatchObject({ deviceName: 'Phone', kind: 'HEALTH', ok: true });
  });

  it('device management needs the owner: the private-link gate still protects it on the hosted site', async () => {
    await request(hosted).get('/api/device/info').set('Host', host).expect(401);
    await request(hosted).post('/api/device/devices').set('Host', host).send({ name: 'x' }).expect(401);
  });
});

describe('POST /api/device/health', () => {
  it('works on the hosted site with only a device key (no private-link cookie, no CSRF)', async () => {
    const owner = await prisma.user.upsert({ where: { email: 'owner@lifeos.local' }, update: {}, create: { email: 'owner@lifeos.local', passwordHash: 'x', profile: { create: { timeZone: 'Asia/Kolkata' } } } });
    const token = 'lfd_hosted_test_key_abcdefghijklmnop';
    const { sha256 } = await import('../src/lib/crypto');
    await prisma.deviceToken.create({ data: { userId: owner.id, name: 'iPhone', tokenHash: sha256(token), tokenPrefix: token.slice(0, 8) } });
    const r = await health(token, { steps: 6500, activeEnergyKcal: 245, distanceKm: 4.2 }, hosted).expect(200);
    expect(r.body).toMatchObject({ ok: true, date: today(), saved: { steps: 6500, activeEnergyKcal: 245, distanceKm: 4.2 } });
    expect(r.body.message).toContain('6,500 steps');
    // Without a key: refused, and not the private page (the phone gets a clear message).
    const no = await health(null, { steps: 1 }, hosted).expect(401);
    expect(no.body.error.message).toMatch(/Authorization: Bearer/);
  });

  it('one row per day: repeats update it; missing fields keep their value; dates are honoured; history stays', async () => {
    const c = await user();
    const d = await device(c);
    const t = today();
    await health(d.token, { steps: 6500, activeEnergyKcal: 245, distanceKm: 4.2 }).expect(200);
    await health(d.token, { steps: 6500, activeEnergyKcal: 245, distanceKm: 4.2 }).expect(200); // same request again
    await health(d.token, { steps: '7,010' }).expect(200); // later in the day, steps only
    let rows = await steps(c.userId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ steps: 7010, activeEnergyKcal: 245, distanceKm: 4.2 });
    // Yesterday, sent late (a full ISO date-time works too).
    await health(d.token, { date: plus(t, -1), steps: 9000 }).expect(200);
    await health(d.token, { date: `${plus(t, -2)}T23:10:00+05:30`, activeEnergyKcal: '180,5' }).expect(200);
    rows = await steps(c.userId);
    expect(rows.map((r) => [r.date.toISOString().slice(0, 10), r.steps, r.activeEnergyKcal])).toEqual([[plus(t, -2), null, 180.5], [plus(t, -1), 9000, null], [t, 7010, 245]]);
    // The dashboard and health pages read it.
    expect((await c.get(`/api/health/steps?from=${t}&to=${t}`).expect(200)).body[0]).toMatchObject({ steps: 7010, activeEnergyKcal: 245 });
    const info = (await c.get('/api/device/info')).body;
    expect(info.devices[0]).toMatchObject({ status: 'ok' });
    expect(info.devices[0].lastHealthAt).toBeTruthy();
  });

  it('clear errors: bad numbers, nothing to save, future dates, wrong content type, too large; failures are logged', async () => {
    const c = await user();
    const d = await device(c);
    const bad = await health(d.token, { steps: -5 }).expect(400);
    expect(bad.body.error.details.fields.steps).toMatch(/0 to 200000/);
    await health(d.token, { steps: 'lots' }).expect(400);
    expect((await health(d.token, {}).expect(400)).body.error.details.fields.steps).toMatch(/at least one/);
    await health(d.token, { date: plus(today(), 5), steps: 1 }).expect(400);
    await health(d.token, { date: 'yesterday', steps: 1 }).expect(400);
    const txt = await request(app).post('/api/device/health').set('Authorization', `Bearer ${d.token}`).set('Content-Type', 'text/plain').send('steps=1').expect(415);
    expect(txt.body.error.message).toMatch(/Content-Type: application\/json/);
    await request(app).post('/api/device/health').set('Authorization', `Bearer ${d.token}`).set('Content-Type', 'application/json').send('{"steps":').expect(400);
    await health(d.token, { steps: 1, pad: 'x'.repeat(20_000) }).expect(413);
    expect(await steps(c.userId)).toEqual([]);
    const info = (await c.get('/api/device/info')).body.devices[0];
    expect(info).toMatchObject({ status: 'error' });
    expect(info.lastError).toMatch(/date/);
    const logs = (await c.get('/api/device/sync-log?kind=HEALTH')).body.logs;
    expect(logs.length).toBeGreaterThanOrEqual(4);
    expect(logs.every((l: { ok: boolean }) => !l.ok)).toBe(true);
    // Browsers on other sites get no CORS permission to call it.
    const pre = await request(app).options('/api/device/health').set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'POST');
    expect(pre.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('reads numbers the way Shortcuts sends them', () => {
    expect(shortcutNumber(6500)).toBe(6500);
    expect(shortcutNumber('6500')).toBe(6500);
    expect(shortcutNumber('6,500')).toBe(6500);
    expect(shortcutNumber('12,345.6')).toBe(12345.6);
    expect(shortcutNumber('312,6')).toBe(312.6);
    expect(shortcutNumber('4.2')).toBe(4.2);
    expect(shortcutNumber(' 7 010 ')).toBe(7010);
    expect(shortcutNumber('')).toBeUndefined();
    expect(shortcutNumber(null)).toBeUndefined();
    expect(shortcutNumber('-1')).toBeNaN();
  });
});

describe('POST /api/device/calendar', () => {
  it('mirrors the phone: no duplicates, edits update in place, removed events go, notes stay private, time zones kept', async () => {
    const c = await user();
    const d = await device(c);
    const d1 = plus(today(), 1);
    const d2 = plus(today(), 2);
    const cls = { id: 'EV-1', title: 'College Class', start: `${d1}T09:00:00+05:30`, end: `${d1}T10:00:00+05:30`, allDay: false, location: 'GITAM', calendar: 'Personal', notes: 'Room 204, bring ID' };
    const call = { title: 'Call with Sam', start: `${d2}T08:00:00-05:00`, end: `${d2}T08:30:00-05:00` }; // no id: fingerprint
    const r1 = (await calendar(d.token, { events: [cls, call, cls] }).expect(200)).body;
    expect(r1).toMatchObject({ ok: true, saved: 2, created: 2, updated: 0, deleted: 0 });
    const list = async () => (await c.get(`/api/calendar/events?from=${today()}&to=${plus(today(), 30)}`).expect(200)).body as Array<{ id: string; title: string; location: string | null; description: string | null; start: string; source: string; editable: boolean }>;
    let ev = await list();
    expect(ev).toHaveLength(2);
    const first = ev.find((e) => e.title === 'College Class')!;
    expect(first).toMatchObject({ location: 'GITAM', source: 'device', editable: false });
    expect(first.description).toContain('Personal');
    expect(first.description).not.toContain('Room 204'); // notes not requested
    const stored = await prisma.calendarEvent.findFirstOrThrow({ where: { userId: c.userId, title: 'Call with Sam' } });
    expect(stored.timeZone).toBe('UTC-5');
    expect(DateTime.fromJSDate(stored.startAt).setZone('Asia/Kolkata').toFormat('HH:mm')).toBe('18:30');

    // Same list again: nothing changes.
    expect((await calendar(d.token, { events: [cls, call] }).expect(200)).body).toMatchObject({ created: 0, updated: 0, deleted: 0, unchanged: 2 });
    // Class moved to 11:00 and notes requested; the call was cancelled on the phone.
    const moved = { ...cls, start: `${d1}T11:00:00+05:30`, end: `${d1}T12:00:00+05:30` };
    expect((await calendar(d.token, { includeNotes: true, events: [moved] }).expect(200)).body).toMatchObject({ created: 0, updated: 1, deleted: 1 });
    ev = await list();
    expect(ev).toHaveLength(1);
    const [only] = ev;
    expect(only?.id).toBe(first.id); // same event, updated in place
    expect(DateTime.fromISO(only!.start).setZone('Asia/Kolkata').toFormat('HH:mm')).toBe('11:00');
    expect(only?.description).toContain('Room 204');

    // Events outside the window this send covers are left alone.
    await calendar(d.token, { from: plus(today(), 5), days: 1, events: [] }).expect(200);
    expect(await list()).toHaveLength(1);
    // An empty list for the window means the phone has nothing there: remove.
    expect((await calendar(d.token, { events: [] }).expect(200)).body).toMatchObject({ deleted: 1 });

    const logs = (await c.get('/api/device/sync-log?kind=CALENDAR')).body.logs;
    expect(logs).toHaveLength(5);
    expect((await c.get('/api/device/info')).body.devices[0].lastCalendarAt).toBeTruthy();
  });

  it('two devices of one user share one calendar; another user is never touched', async () => {
    const a = await user();
    const b = await user();
    const da = await device(a);
    const db = await device(b);
    const ev = { title: 'Gym', start: `${plus(today(), 1)}T18:00:00+05:30` };
    await calendar(da.token, { events: [ev] }).expect(200);
    await calendar(db.token, { events: [] }).expect(200);
    expect(await prisma.calendarEvent.count({ where: { userId: a.userId, source: 'device' } })).toBe(1);
    await calendar(db.token, { events: [ev] }).expect(200);
    expect(await prisma.calendarEvent.count({ where: { userId: b.userId, source: 'device' } })).toBe(1);
    expect(await prisma.calendarEvent.count({ where: { userId: a.userId, source: 'device' } })).toBe(1);
  });

  it('refuses unreadable data without deleting anything', async () => {
    const c = await user();
    const d = await device(c);
    await calendar(d.token, { events: [{ title: 'Keep', start: `${plus(today(), 1)}T10:00:00+05:30` }] }).expect(200);
    expect((await calendar(d.token, { events: [{ title: 'x', start: 'soon' }] }).expect(400)).body.error.message).toMatch(/ISO 8601/);
    await calendar(d.token, { events: 'nope' }).expect(400);
    await calendar(d.token, { days: 999, events: [] }).expect(400);
    expect(await prisma.calendarEvent.count({ where: { userId: c.userId, source: 'device' } })).toBe(1);
    expect((await c.get('/api/device/info')).body.devices[0]).toMatchObject({ status: 'error' });
  });
});

describe('calendar endpoint: what the iPhone sees when something is set up wrong', () => {
  it('GET (Shortcut left on GET, or opened in Safari) gets a clear 405, even with the private-link cookie', async () => {
    const agent = request.agent(hosted);
    const t = (await agent.get('/api/auth/csrf').set('Host', host).expect(200)).body.token as string;
    await agent.post('/api/access').set('Host', host).set('x-csrf-token', t).send({ key: KEY }).expect(200);
    for (const p of ['/api/device/calendar', '/api/device/health']) {
      const r = await agent.get(p).set('Host', host).expect(405);
      expect(r.headers.allow).toBe('POST');
      expect(r.body.error.message).toMatch(/Use POST/);
    }
    expect((await request(hosted).get('/api/device/calendar').set('Host', host).expect(405)).body.error.code).toBe('method_not_allowed');
  });

  it('a mistyped path with a device key names the right addresses; the reply has success and synced', async () => {
    const c = await user();
    const d = await device(c, 'iPhone');
    const typo = await request(app).post('/api/device/calender').set('Authorization', `Bearer ${d.token}`).send({ events: [] }).expect(404);
    expect(typo.body.error.message).toContain('POST /api/device/calendar');
    const ev = { title: 'College Class', start: `${plus(today(), 1)}T09:00:00+05:30`, end: `${plus(today(), 1)}T10:00:00+05:30`, allDay: false, location: 'GITAM', calendar: 'Personal' };
    const r = (await calendar(d.token, { events: [ev] }).expect(200)).body;
    expect(r).toMatchObject({ success: true, synced: 1, device: 'iPhone' });
    expect(r.message).toMatch(/^LIFEOS synced 1 event/);
    const row = await prisma.calendarEvent.findFirstOrThrow({ where: { userId: c.userId, title: 'College Class' } });
    expect(row).toMatchObject({ deviceId: d.id, source: 'device', location: 'GITAM', externalKey: expect.stringMatching(/^device:fp:/) });
  });

  it("two phones of one owner keep their own events; a revoked phone's events are taken over by the next sync", async () => {
    const c = await user();
    const phone = await device(c, 'iPhone');
    const ipad = await device(c, 'iPad');
    const day = plus(today(), 2);
    await calendar(phone.token, { events: [{ title: 'From phone', start: `${day}T09:00:00+05:30` }] }).expect(200);
    await calendar(ipad.token, { events: [{ title: 'From iPad', start: `${day}T11:00:00+05:30` }] }).expect(200);
    await calendar(ipad.token, { events: [] }).expect(200); // iPad's empty send leaves the phone's event alone
    expect((await prisma.calendarEvent.findMany({ where: { userId: c.userId, source: 'device' } })).map((e) => e.title)).toEqual(['From phone']);
    await c.del(`/api/device/devices/${phone.id}`).expect(204);
    expect((await prisma.calendarEvent.findFirstOrThrow({ where: { userId: c.userId, title: 'From phone' } })).deviceId).toBeNull();
    await calendar(ipad.token, { events: [] }).expect(200);
    expect(await prisma.calendarEvent.count({ where: { userId: c.userId, source: 'device' } })).toBe(0);
  });
});
