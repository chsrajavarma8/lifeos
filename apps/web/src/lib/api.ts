/**
 * Same-origin JSON client. Auth is an httpOnly cookie the browser sends automatically;
 * this code never sees or stores a session token, API key or OAuth token.
 */

export interface ApiErrorBody {
  error: { code: string; message: string; details?: { fields?: Record<string, string> } };
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fields: Record<string, string> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const CSRF_COOKIE_NAMES = ['__Host-lifeos_csrf', 'lifeos_csrf'];

export function readCsrfCookie(): string | null {
  for (const part of document.cookie.split('; ')) {
    const [k, ...v] = part.split('=');
    if (k && CSRF_COOKIE_NAMES.includes(k)) return decodeURIComponent(v.join('='));
  }
  return null;
}

async function csrfToken(): Promise<string> {
  const existing = readCsrfCookie();
  if (existing) return existing;
  const res = await fetch('/api/auth/csrf', { credentials: 'same-origin' });
  const body = (await res.json()) as { token: string };
  return body.token;
}

async function request<T>(method: string, url: string, body?: unknown, retried = false): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') headers['X-CSRF-Token'] = await csrfToken();

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'network', 'Can’t reach the server. Check your connection and try again.');
  }

  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) {
    const err = (data as ApiErrorBody | null)?.error;
    // A stale CSRF cookie: fetch a fresh one and retry once.
    if (res.status === 403 && err?.code === 'csrf' && !retried) {
      await fetch('/api/auth/csrf', { credentials: 'same-origin' });
      return request<T>(method, url, body, true);
    }
    throw new ApiError(
      res.status,
      err?.code ?? 'http_error',
      err?.message ?? `Request failed (${res.status})`,
      err?.details?.fields ?? {},
    );
  }
  return data as T;
}

export const api = {
  get: <T>(url: string) => request<T>('GET', url),
  post: <T>(url: string, body?: unknown) => request<T>('POST', url, body ?? {}),
  put: <T>(url: string, body?: unknown) => request<T>('PUT', url, body ?? {}),
  patch: <T>(url: string, body?: unknown) => request<T>('PATCH', url, body ?? {}),
  del: <T>(url: string) => request<T>('DELETE', url),
};
