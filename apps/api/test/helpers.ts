import request from 'supertest';
import type { Express } from 'express';
import { prisma } from '../src/lib/prisma';

/** Empty every table (except migrations) between test files. */
export async function resetDb() {
  const rows = await prisma.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (rows.length === 0) return;
  const list = rows.map((r) => `"public"."${r.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

/** A cookie-keeping client that sends the CSRF token on unsafe requests. */
export async function client(app: Express) {
  const agent = request.agent(app);
  const res = await agent.get('/api/auth/csrf').expect(200);
  const csrf = (res.body as { token: string }).token;
  return {
    agent,
    csrf,
    get: (url: string) => agent.get(url),
    post: (url: string, body?: object) => agent.post(url).set('x-csrf-token', csrf).send(body ?? {}),
    patch: (url: string, body?: object) => agent.patch(url).set('x-csrf-token', csrf).send(body ?? {}),
    put: (url: string, body?: object) => agent.put(url).set('x-csrf-token', csrf).send(body ?? {}),
    del: (url: string) => agent.delete(url).set('x-csrf-token', csrf),
  };
}

let counter = 0;
export async function signedInUser(app: Express, name = 'Test') {
  const c = await client(app);
  const email = `user${Date.now()}${counter++}@example.com`;
  await c.post('/api/auth/register', { email, password: 'correct horse battery', name }).expect(201);
  return { ...c, email };
}
