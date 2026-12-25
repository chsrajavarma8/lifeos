import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';

const KEY = 'k'.repeat(20) + 'private-link-key-123456';
const app = createApp({ singleUser: true, ownerKey: KEY, registerLimit: 1000 });
const host = 'lifeos-me.vercel.app'; // a public host name: the local-only check must not apply

async function csrf(agent: ReturnType<typeof request.agent>) {
  const r = await agent.get('/api/auth/csrf').set('Host', host).expect(200);
  return r.body.token as string;
}

describe('private link (hosted single-user mode)', () => {
  it('strangers get "private" everywhere; the right key unlocks this browser; wrong keys never do', async () => {
    const stranger = request.agent(app);
    for (const path of ['/api/auth/me', '/api/dashboard', '/api/notes', '/api/settings/preferences']) {
      const r = await stranger.get(path).set('Host', host).expect(401);
      expect(r.body.error.code).toBe('private');
    }
    const t = await csrf(stranger);
    await stranger.post('/api/notes').set('Host', host).set('x-csrf-token', t).send({ body: 'sneaky' }).expect(401);
    // Wrong key: refused, no cookie.
    const bad = await stranger.post('/api/access').set('Host', host).set('x-csrf-token', t).send({ key: 'guess' }).expect(401);
    expect(String(bad.headers['set-cookie'] ?? '')).not.toContain('lifeos_owner');
    // A forged cookie with the key itself in it is not accepted either.
    await request(app).get('/api/auth/me').set('Host', host).set('Cookie', `lifeos_owner=${KEY}`).expect(401);

    const me = request.agent(app);
    const t2 = await csrf(me);
    // Presenting the key needs the CSRF token too.
    await me.post('/api/access').set('Host', host).send({ key: KEY }).expect(403);
    const ok = await me.post('/api/access').set('Host', host).set('x-csrf-token', t2).send({ key: KEY }).expect(200);
    const cookie = String(ok.headers['set-cookie']);
    expect(cookie).toMatch(/lifeos_owner=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).not.toContain(KEY);
    const who = (await me.get('/api/auth/me').set('Host', host).expect(200)).body;
    expect(who.mode).toBe('single');
    await me.get('/api/dashboard').set('Host', host).expect(200);
  });

  it('a different OWNER_KEY signs every browser out', async () => {
    const me = request.agent(app);
    const t = await csrf(me);
    await me.post('/api/access').set('Host', host).set('x-csrf-token', t).send({ key: KEY }).expect(200);
    const rotated = createApp({ singleUser: true, ownerKey: KEY + '-new', registerLimit: 1000 });
    // Reuse the cookie jar against the rotated app.
    const jar = me.jar.getCookies({ domain: host, path: '/', secure: false, script: false });
    await request(rotated).get('/api/auth/me').set('Host', host).set('Cookie', jar.map((c) => `${c.name}=${c.value}`).join('; ')).expect(401);
  });

  it('on the laptop (no OWNER_KEY) the local-only check still applies', async () => {
    const local = createApp({ singleUser: true, ownerKey: '', registerLimit: 1000 });
    await request(local).get('/api/auth/me').set('Host', host).expect(403);
    await request(local).get('/api/auth/me').set('Host', '127.0.0.1:4000').expect(200);
  });
});

describe('serverless database pool', () => {
  it('limits each Vercel instance to one connection unless the URL already sets it', async () => {
    const { databaseUrl } = await import('../src/lib/prisma');
    expect(databaseUrl('postgresql://u:p@h:5432/db', true)).toBe('postgresql://u:p@h:5432/db?connection_limit=1&pool_timeout=20');
    expect(databaseUrl('postgresql://u:p@h:5432/db?schema=public', true)).toBe('postgresql://u:p@h:5432/db?schema=public&connection_limit=1&pool_timeout=20');
    expect(databaseUrl('postgresql://u:p@h/db?connection_limit=5', true)).toBe('postgresql://u:p@h/db?connection_limit=5');
    expect(databaseUrl('postgresql://u:p@h/db', false)).toBe('postgresql://u:p@h/db');
  });
});

describe('csrf cookie', () => {
  it('a first visit gets exactly one security token, and it matches the one returned', async () => {
    const app2 = createApp({ registerLimit: 1000 });
    const r = await request(app2).get('/api/auth/csrf').expect(200);
    const set = ([] as string[]).concat(r.headers['set-cookie'] ?? []).filter((c) => c.includes('lifeos_csrf='));
    expect(set).toHaveLength(1);
    expect(set[0]).toContain(`=${r.body.token};`);
  });
});
