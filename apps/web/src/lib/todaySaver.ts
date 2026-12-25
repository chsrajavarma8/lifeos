import { useSyncExternalStore } from 'react';
import { ApiError, api, readCsrfCookie } from './api';

/**
 * Batched saving for the dashboard's quick taps (water and the checklist / reading pages).
 *
 * - Every tap changes the screen at once (optimistic).
 * - Nothing is sent until SAVE_DELAY_MS after the LAST tap; each tap restarts the timer.
 * - One request carries only the final state of what changed, and items back at their saved value are left out.
 * - Leaving or hiding the page sends what is waiting straight away.
 * - If the save fails it is retried once; then the last saved values come back and a short message is shown.
 */
export const SAVE_DELAY_MS = 800;
/** Waits between tries while offline or the server is unavailable (then every minute until it works). */
export const RETRY_DELAYS_MS = [2_000, 5_000, 15_000, 30_000, 60_000];
/** No connection, a timeout, rate limiting or a server error: worth trying again. A rejection (4xx) is not. */
const isTransient = (e: unknown) => e instanceof ApiError && (e.status === 0 || e.status === 408 || e.status === 429 || e.status >= 500);
export const SAVE_URL = '/api/today/save';

export type HabitValue = { done: boolean } | { count: number };
interface Changes { waterMl?: number; habits: Record<string, HabitValue> }
interface Batch { date: string; waterMl?: number; habits: Array<{ id: string } & HabitValue> }
export interface SavedResult { date: string; waterMl?: number; habits: Array<{ id: string; done: boolean; count: number }> }

const same = (a: HabitValue, b: HabitValue) => ('done' in a && 'done' in b ? a.done === b.done : 'count' in a && 'count' in b ? a.count === b.count : false);

class TodaySaver {
  private date: string | null = null;
  /** Values the server has (the "original state" a change is compared with). */
  private saved: Changes = { habits: {} };
  /** What the screen shows that the server doesn't have yet. */
  private pending: Changes = { habits: {} };
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight: Promise<void> | null = null;
  private version = 0;
  private listeners = new Set<() => void>();
  private onSaved: ((r: SavedResult) => void) | null = null;
  private onFailed: ((message: string) => void) | null = null;
  /** For tests and the Done check: how many save requests were sent. */
  requests = 0;

  configure(o: { onSaved: (r: SavedResult) => void; onFailed: (message: string) => void }) { this.onSaved = o.onSaved; this.onFailed = o.onFailed; }
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
  getVersion = () => this.version;
  private emit() { this.version++; for (const l of this.listeners) l(); }

  /** The value the screen should show: what is waiting to be saved, else the server's value. */
  water(date: string, server: number) { return this.date === date && this.pending.waterMl !== undefined ? this.pending.waterMl : server; }
  habit<T extends HabitValue>(date: string, id: string, server: T): T { return (this.date === date ? (this.pending.habits[id] as T | undefined) : undefined) ?? server; }
  get hasPending() { return this.pending.waterMl !== undefined || Object.keys(this.pending.habits).length > 0; }

  private forDate(date: string) {
    if (this.date !== date) { if (this.hasPending) void this.flush(); this.date = date; this.saved = { habits: {} }; this.pending = { habits: {} }; }
  }

  setWater(date: string, server: number, next: number) {
    this.forDate(date);
    if (this.saved.waterMl === undefined) this.saved.waterMl = server;
    const v = Math.max(0, Math.round(next));
    if (v === this.saved.waterMl) delete this.pending.waterMl; else this.pending.waterMl = v;
    this.changed();
  }
  setHabit(date: string, id: string, server: HabitValue, next: HabitValue) {
    this.forDate(date);
    if (!(id in this.saved.habits)) this.saved.habits[id] = server;
    if (same(next, this.saved.habits[id]!)) delete this.pending.habits[id]; else this.pending.habits[id] = next;
    this.changed();
  }

  private changed() {
    this.emit();
    if (this.timer) clearTimeout(this.timer);
    // While waiting for a connection, the retry timer sends (growing waits); new taps just join the batch.
    this.timer = this.hasPending && !this.waiting ? setTimeout(() => void this.flush(), SAVE_DELAY_MS) : null;
  }

  private batch(): Batch | null {
    if (!this.date || !this.hasPending) return null;
    return {
      date: this.date,
      ...(this.pending.waterMl !== undefined ? { waterMl: this.pending.waterMl } : {}),
      habits: Object.entries(this.pending.habits).map(([id, v]) => ({ id, ...v })),
    };
  }

  /** Send what is waiting now (one request). Later taps wait for this one, then go in the next batch. */
  async flush(): Promise<void> {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (this.inFlight) { await this.inFlight; if (this.hasPending && !this.timer) return this.flush(); return; }
    const b = this.batch();
    if (!b) return;
    const sent: Changes = { waterMl: this.pending.waterMl, habits: { ...this.pending.habits } };
    this.inFlight = (async () => {
      let result: SavedResult | null = null;
      let lastError: unknown = null;
      for (let attempt = 0; attempt < 2 && !result; attempt++) {
        this.requests++;
        try { result = await api.post<SavedResult>(SAVE_URL, b); } catch (e) { lastError = e; }
      }
      if (result) {
        // The server now has these values. Keep anything tapped since this batch left.
        if (sent.waterMl !== undefined) { this.saved.waterMl = sent.waterMl; if (this.pending.waterMl === sent.waterMl) delete this.pending.waterMl; }
        for (const [id, v] of Object.entries(sent.habits)) {
          this.saved.habits[id] = v;
          const now = this.pending.habits[id];
          if (now && same(now, v)) delete this.pending.habits[id];
        }
        this.onSaved?.(result);
        this.setWaiting(false);
      } else if (isTransient(lastError)) {
        // No connection, or the server is briefly unavailable: keep the taps on screen and try again later
        // (sooner when the browser says it's back online). Nothing is lost.
        this.setWaiting(true);
        this.scheduleRetry();
      } else {
        // Two failures: show the last saved state again.
        this.pending = { habits: {} };
        this.setWaiting(false);
        this.onFailed?.('Couldn’t save your last changes. Showing what was saved.');
      }
      this.emit();
    })().finally(() => { this.inFlight = null; });
    await this.inFlight;
    if (this.hasPending && !this.timer && !this.waiting) this.changed();
  }

  /** The page is closing or hidden: send now, in a request the browser finishes even if the page goes. */
  flushOnExit = () => {
    const b = this.batch();
    if (!b || this.inFlight) return;
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const csrf = readCsrfCookie();
    if (!csrf) { void this.flush(); return; }
    this.requests++;
    void fetch(SAVE_URL, { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify(b) })
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
        // Still open (the tab was only hidden): treat it like a normal save.
        const sent = this.pending;
        this.saved = { waterMl: sent.waterMl ?? this.saved.waterMl, habits: { ...this.saved.habits, ...sent.habits } };
        this.pending = { habits: {} };
        return res.json().then((r: SavedResult) => { this.onSaved?.(r); this.emit(); });
      })
      .catch(() => { if (this.hasPending) void this.flush(); });
  };

  /** True while changes are kept on screen waiting for a connection. */
  waiting = false;
  private retries = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private setWaiting(v: boolean) {
    if (!v) { this.retries = 0; if (this.retryTimer) { clearTimeout(this.retryTimer); this.retryTimer = null; } }
    if (this.waiting !== v) { this.waiting = v; this.emit(); }
  }
  private scheduleRetry() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    const delay = RETRY_DELAYS_MS[Math.min(this.retries, RETRY_DELAYS_MS.length - 1)]!;
    this.retries++;
    this.retryTimer = setTimeout(() => { this.retryTimer = null; if (this.hasPending) void this.flush(); }, delay);
  }
  /** The browser is back online: send what's waiting now. */
  retryNow = () => { if (this.waiting && this.hasPending) { if (this.retryTimer) clearTimeout(this.retryTimer); this.retryTimer = null; void this.flush(); } };

  /** Tests only. */
  reset() { this.setWaiting(false); if (this.timer) clearTimeout(this.timer); this.timer = null; this.date = null; this.saved = { habits: {} }; this.pending = { habits: {} }; this.requests = 0; this.emit(); }
}

export const todaySaver = new TodaySaver();

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', todaySaver.flushOnExit);
  window.addEventListener('online', todaySaver.retryNow);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') todaySaver.flushOnExit(); });
}

/** Re-render when waiting changes come or go. */
export function useTodaySaver() {
  useSyncExternalStore(todaySaver.subscribe, todaySaver.getVersion, todaySaver.getVersion);
  return todaySaver;
}
