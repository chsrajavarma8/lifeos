import type { Express } from 'express';
import { prisma } from './prisma';

/**
 * Measurement only (PERF_STATS=1, never in production): counts every SQL query Prisma sends, so a
 * script can read the count before and after loading a page. Off by default; adds nothing when off.
 */
export const perfEnabled = process.env.PERF_STATS === '1' && process.env.NODE_ENV !== 'production' && !process.env.VERCEL;
let queries = 0;
if (perfEnabled) {
  (prisma as unknown as { $on: (e: 'query', cb: () => void) => void }).$on('query', () => { queries++; });
}
export function mountPerfStats(app: Express) {
  if (!perfEnabled) return;
  app.get('/__perf/queries', (_req, res) => { res.json({ queries }); });
}
