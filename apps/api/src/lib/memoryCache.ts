/**
 * Small in-memory caches with expiry times. Per server instance (on Vercel each warm function has its own);
 * a miss just recomputes, so this only ever saves work, never changes results.
 *
 * Keys are strings like `dash:<userId>:<date>`, so one user's entries can be cleared without touching
 * anyone else's (`deletePrefix('dash:<userId>:')`).
 */
export class TtlCache<V> {
  private readonly map = new Map<string, { value: V; at: number; expires: number }>();
  constructor(private readonly maxEntries = 500) {}

  /** The value and its age in ms, or undefined when missing or expired. */
  entry(key: string): { value: V; ageMs: number } | undefined {
    const e = this.map.get(key);
    if (!e) return undefined;
    if (Date.now() > e.expires) { this.map.delete(key); return undefined; }
    return { value: e.value, ageMs: Date.now() - e.at };
  }
  get(key: string): V | undefined { return this.entry(key)?.value; }
  set(key: string, value: V, ttlMs: number) {
    if (this.map.size >= this.maxEntries && !this.map.has(key)) this.map.delete(this.map.keys().next().value as string);
    this.map.set(key, { value, at: Date.now(), expires: Date.now() + ttlMs });
  }
  delete(key: string) { this.map.delete(key); }
  deletePrefix(prefix: string) { for (const k of [...this.map.keys()]) if (k.startsWith(prefix)) this.map.delete(k); }
  clear() { this.map.clear(); }
  get size() { return this.map.size; }
}

const pending = new Map<string, Promise<unknown>>();
/** Identical concurrent requests share one call: the second caller awaits the first one's promise. */
export function shared<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const running = pending.get(key) as Promise<T> | undefined;
  if (running) return running;
  const p = fn().finally(() => pending.delete(key));
  pending.set(key, p);
  return p;
}

/**
 * Stale-while-revalidate: return a cached value at once; if it is older than `freshMs`, refresh it in the
 * background (one refresh at a time per key). A cold key waits for the first load.
 */
export async function swr<V>(cache: TtlCache<V>, key: string, opts: { freshMs: number; maxAgeMs: number }, load: () => Promise<V>): Promise<{ value: V; cached: boolean }> {
  const hit = cache.entry(key);
  const refresh = () => shared(`swr:${key}`, async () => { const v = await load(); cache.set(key, v, opts.maxAgeMs); return v; });
  if (hit) {
    if (hit.ageMs > opts.freshMs) void refresh().catch(() => undefined);
    return { value: hit.value, cached: true };
  }
  return { value: await refresh(), cached: false };
}

/** Per-user cached screens (the dashboard). Cleared for a user whenever they change something. */
export const userCache = new TtlCache<unknown>(1000);
export const clearUserCache = (userId: string) => userCache.deletePrefix(`${userId}:`);
