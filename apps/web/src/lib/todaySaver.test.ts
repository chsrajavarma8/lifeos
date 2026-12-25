import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const post = vi.fn();
vi.mock('./api', () => ({ api: { post: (...a: unknown[]) => post(...a) }, readCsrfCookie: () => 'csrf' }));
const { SAVE_DELAY_MS, todaySaver } = await import('./todaySaver');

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

  it('on failure: retries once, then shows the last saved state and a message', async () => {
    post.mockRejectedValue(new Error('offline'));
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
