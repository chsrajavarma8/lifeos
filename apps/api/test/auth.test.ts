import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { client, resetDb, signedInUser } from './helpers';

const app = createApp({ loginLimit: 5, registerLimit: 1000 });

beforeAll(resetDb);

describe('auth', () => {
  it('registers, reads /me, logs out', async () => {
    const c = await client(app);
    await c.post('/api/auth/register', { email: 'Asha@Example.com', password: 'a long password', name: 'Asha' }).expect(201);
    const me = await c.get('/api/auth/me').expect(200);
    expect(me.body.user.email).toBe('asha@example.com');
    expect(me.body.profile).toMatchObject({ name: 'Asha', timeZone: 'Asia/Kolkata', currency: 'INR' });
    expect(me.body.onboarding.completedAt).toBeNull();
    expect(JSON.stringify(me.body)).not.toContain('passwordHash');
    await c.post('/api/auth/logout').expect(200);
    await c.get('/api/auth/me').expect(401);
  });

  it('stores an Argon2id hash and only a hash of the session token', async () => {
    const c = await client(app);
    const res = await c.post('/api/auth/register', { email: 'hash@example.com', password: 'a long password' }).expect(201);
    const raw = /lifeos_sid=([^;]+)/.exec(([] as string[]).concat(res.headers['set-cookie'] ?? []).join(';'))![1]!;
    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'hash@example.com' }, include: { sessions: true } });
    expect(user.passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(user.sessions[0]!.tokenHash).toHaveLength(64);
    expect(user.sessions[0]!.tokenHash).not.toBe(raw);
  });

  it('keeps users apart: each session sees only its own account', async () => {
    const a = await signedInUser(app, 'A');
    const b = await signedInUser(app, 'B');
    expect((await a.get('/api/auth/me')).body.user.email).toBe(a.email);
    expect((await b.get('/api/auth/me')).body.user.email).toBe(b.email);
  });

  it('sets httpOnly SameSite session cookie', async () => {
    const c = await client(app);
    const res = await c.post('/api/auth/register', { email: 'cookie@example.com', password: 'a long password' }).expect(201);
    const set = ([] as string[]).concat(res.headers['set-cookie'] ?? []).join(';');
    expect(set).toMatch(/lifeos_sid=/);
    expect(set).toMatch(/HttpOnly/i);
    expect(set).toMatch(/SameSite=Lax/i);
  });

  it('rejects duplicate emails and weak passwords with field messages', async () => {
    const c = await client(app);
    await c.post('/api/auth/register', { email: 'dup@example.com', password: 'a long password' }).expect(201);
    const c2 = await client(app);
    const dup = await c2.post('/api/auth/register', { email: 'dup@example.com', password: 'a long password' }).expect(409);
    expect(dup.body.error.message).toMatch(/already exists/);
    const weak = await c2.post('/api/auth/register', { email: 'weak@example.com', password: 'short' }).expect(400);
    expect(weak.body.error.details.fields.password).toMatch(/10 characters/);
  });

  it('gives the same message for unknown email and wrong password', async () => {
    const c = await client(app);
    await c.post('/api/auth/register', { email: 'known@example.com', password: 'a long password' }).expect(201);
    const c2 = await client(app);
    const a = await c2.post('/api/auth/login', { email: 'known@example.com', password: 'wrong password' }).expect(401);
    const b = await c2.post('/api/auth/login', { email: 'nobody@example.com', password: 'wrong password' }).expect(401);
    expect(a.body.error.message).toBe(b.body.error.message);
    await c2.post('/api/auth/login', { email: 'known@example.com', password: 'a long password' }).expect(200);
    await c2.get('/api/auth/me').expect(200);
  });

  it('rate-limits login attempts', async () => {
    const limited = createApp({ loginLimit: 3 });
    const c = await client(limited);
    for (let i = 0; i < 3; i++) await c.post('/api/auth/login', { email: 'x@example.com', password: 'nope' });
    const res = await c.post('/api/auth/login', { email: 'x@example.com', password: 'nope' }).expect(429);
    expect(res.body.error.code).toBe('rate_limited');
  });

  it('change-password signs out other sessions', async () => {
    const a = await signedInUser(app);
    const b = await client(app);
    await b.post('/api/auth/login', { email: a.email, password: 'correct horse battery' }).expect(200);
    await a.post('/api/auth/change-password', { currentPassword: 'correct horse battery', newPassword: 'another long password' }).expect(200);
    await a.get('/api/auth/me').expect(200);
    await b.get('/api/auth/me').expect(401);
  });
});

describe('csrf', () => {
  it('rejects unsafe requests without the token', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'a@example.com', password: 'x' }).expect(403);
    expect(res.body.error.code).toBe('csrf');
  });
  it('rejects a mismatched token', async () => {
    const c = await client(app);
    await c.agent.post('/api/auth/login').set('x-csrf-token', 'not-the-right-token-value').send({}).expect(403);
  });
});

describe('api basics', () => {
  it('returns JSON 404 for unknown endpoints', async () => {
    const c = await signedInUser(app);
    const res = await c.get('/api/nope').expect(404);
    expect(res.body.error.code).toBe('not_found');
  });
  it('requires auth', async () => {
    await request(app).get('/api/auth/me').expect(401);
  });
  it('sends security headers with a CSP', async () => {
    const res = await request(app).get('/api/health').expect(200);
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
  it('reports bad JSON clearly', async () => {
    const c = await client(app);
    const res = await c.agent.post('/api/auth/login').set('x-csrf-token', c.csrf).set('content-type', 'application/json').send('{bad').expect(400);
    expect(res.body.error.code).toBe('bad_json');
  });
});

describe('single-user local mode', () => {
  const local = createApp({ singleUser: true });
  it('acts as the owner without signing in, and is stable across requests', async () => {
    const a = await request(local).get('/api/auth/me').set('Host', 'localhost:4000').expect(200);
    const b = await request(local).get('/api/auth/me').set('Host', '127.0.0.1:4000').expect(200);
    expect(a.body.mode).toBe('single');
    expect(a.body.user.id).toBe(b.body.user.id);
  });
  it('refuses non-local Host headers (DNS rebinding)', async () => {
    const res = await request(local).get('/api/auth/me').set('Host', 'evil.example.com').expect(403);
    expect(res.body.error.code).toBe('not_local');
  });
  it('still requires CSRF for writes', async () => {
    await request(local).post('/api/auth/logout').set('Host', 'localhost').expect(403);
  });
  it('disables sign-up', async () => {
    const c = await client(local);
    await c.post('/api/auth/register', { email: 'x@example.com', password: 'a long password' }).expect(403);
  });
});
