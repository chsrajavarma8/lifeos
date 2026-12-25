import { PrismaClient } from '@prisma/client';

/**
 * On Vercel every function instance has its own pool. Supabase's session pooler allows only a few
 * clients in total, so each instance keeps a single connection unless the URL says otherwise.
 */
export function databaseUrl(url: string | undefined, serverless: boolean): string | undefined {
  if (!url || !serverless || /[?&]connection_limit=/.test(url)) return url;
  return `${url}${url.includes('?') ? '&' : '?'}connection_limit=1&pool_timeout=20`;
}

const url = databaseUrl(process.env.DATABASE_URL, Boolean(process.env.VERCEL));
const perf = process.env.PERF_STATS === '1' && process.env.NODE_ENV !== 'production' && !process.env.VERCEL;
export const prisma = new PrismaClient({
  log: perf ? [{ emit: 'event', level: 'query' }, 'warn', 'error'] : ['warn', 'error'],
  ...(url ? { datasourceUrl: url } : {}),
}) as PrismaClient;
