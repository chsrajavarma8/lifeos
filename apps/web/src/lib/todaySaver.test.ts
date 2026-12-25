import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const post = vi.fn();
class ApiError extends Error { constructor(public status: number, public code: string, message: string) { super(message); } }
vi.mock('./api', () => ({ ApiError, api: { post: (...a: unknown[]) => post(...a) }, readCsrfCookie: () => 'csrf' }));
const { RETRY_DELAYS_MS, SAVE_DELAY_MS, todaySaver } = await import('./todaySaver');

const D = '2026-12-25';
beforeEach(() => { vi.useFakeTimers(); post.mockReset(); todaySaver.reset(); });
afterEach(() => vi.useRealTimers());

describe('batched saving of quick taps', () => {
  it('10 quick taps send 1 request with the final state, after the delay from the last tap', async () => {
    post.mockImplementation(async (_u: string, b: { waterMl: number }) => ({ date: D, waterMl: b.waterMl, habits: [] }));
    let ml = 0;
    for (let i = 0; i < 10; i++) { ml += 250; todaySaver.setWater(D, 0, ml); vi.advanceTimersByTime(100); }
    expect(todaySaver.water(D, 0)).toBe(2500); // shown at once
    expect(post).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith('/api/today/save', { date: D, waterMl: 2500, habits: [] });
  });

  it('never below zero; items back at their saved state are not sent', async () => {
    post.mockResolvedValue({ date: D, habits: [{ id: 'h2', done: true, count: 1 }] });
    todaySaver.setWater(D, 250, 0);
    todaySaver.setWater(D, 250, -500);
    expect(todaySaver.water(D, 250)).toBe(0);
    todaySaver.setWater(D, 250, 250); // back where it started
    todaySaver.setHabit(D, 'h1', { done: false }, { done: true });
    todaySaver.setHabit(D, 'h1', { done: false }, { done: false });
    todaySaver.setHabit(D, 'h2', { done: false }, { done: true });
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]![1]).toEqual({ date: D, habits: [{ id: 'h2', done: true }] });
  });

  it('nothing changed in the end: no request at all', async () => {
    todaySaver.setHabit(D, 'h1', { done: false }, { done: true });
    todaySaver.setHabit(D, 'h1', { done: false }, { done: false });
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS * 2);
    expect(post).not.toHaveBeenCalled();
  });

  it('offline: taps stay on screen (nothing undone), retried later and saved when the connection is back', async () => {
    post.mockRejectedValue(new ApiError(0, 'network', 'Can’t reach the server.'));
    const failed = vi.fn(); const saved = vi.fn();
    todaySaver.configure({ onSaved: saved, onFailed: failed });
    todaySaver.setWater(D, 500, 750);
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(post).toHaveBeenCalledTimes(2);
    expect(todaySaver.water(D, 500)).toBe(750); // kept
    expect(todaySaver.waiting).toBe(true);
    expect(failed).not.toHaveBeenCalled();
    // A later tap joins the same waiting batch.
    todaySaver.setWater(D, 500, 1000);
    post.mockReset();
    post.mockImplementation(async (_u: string, b: { waterMl: number }) => ({ date: D, waterMl: b.waterMl, habits: [] }));
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS + RETRY_DELAYS_MS[0]!);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]![1]).toMatchObject({ waterMl: 1000 });
    expect(todaySaver.waiting).toBe(false);
    expect(saved).toHaveBeenCalled();
  });

  it('server errors are retried with growing waits, never lost', async () => {
    post.mockRejectedValue(new ApiError(503, 'unavailable', 'Down'));
    todaySaver.configure({ onSaved: () => undefined, onFailed: () => undefined });
    todaySaver.setHabit(D, 'h1', { done: false }, { done: true });
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(post).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[0]!);
    expect(post).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[1]! - 1);
    expect(post).toHaveBeenCalledTimes(4); // waits longer the second time
    await vi.advanceTimersByTimeAsync(1);
    expect(post).toHaveBeenCalledTimes(6);
    expect(todaySaver.habit(D, 'h1', { done: false }).done).toBe(true);
  });

  it('rejected by the server (e.g. 400): retries once, then shows the last saved state and a message', async () => {
    post.mockRejectedValue(new ApiError(400, 'bad_request', 'No'));
    const failed = vi.fn();
    todaySaver.configure({ onSaved: () => undefined, onFailed: failed });
    todaySaver.setWater(D, 500, 750);
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(post).toHaveBeenCalledTimes(2);
    expect(todaySaver.water(D, 500)).toBe(500);
    expect(failed).toHaveBeenCalledWith(expect.stringMatching(/Couldn’t save/));
  });

  it('hiding the page sends what is waiting at once, as a keepalive request', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ date: D, habits: [{ id: 'r', done: false, count: 3 }] }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    todaySaver.setHabit(D, 'r', { count: 0 }, { count: 3 });
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/today/save');
    expect(init).toMatchObject({ method: 'POST', keepalive: true });
    expect(JSON.parse(String(init.body))).toEqual({ date: D, habits: [{ id: 'r', count: 3 }] });
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS * 2);
    expect(post).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
