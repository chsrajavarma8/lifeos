import { useMutation, useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiError } from './api';

/** GET with a cache key; components handle loading / error / empty explicitly. */
export function useApi<T>(url: string | null, options: Partial<UseQueryOptions<T>> = {}) {
  return useQuery<T>({
    queryKey: [url],
    queryFn: () => api.get<T>(url!),
    enabled: url !== null,
    ...options,
  });
}

/**
 * Mutation that refreshes every active query afterwards. Modules share one database,
 * so a water log must also refresh the dashboard, analytics and goals.
 */
export function useApiMutation<TVars = unknown, TRes = unknown>(fn: (vars: TVars) => Promise<TRes>) {
  const qc = useQueryClient();
  return useMutation<TRes, Error, TVars>({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries(),
  });
}

/** Form submit helper: field errors from the API, a general error, and pending state. */
export function useSubmit<T>(fn: (data: T) => Promise<unknown>) {
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const qc = useQueryClient();
  async function submit(data: T): Promise<boolean> {
    setFields({});
    setError(null);
    setPending(true);
    try {
      await fn(data);
      await qc.invalidateQueries();
      return true;
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) setFields(e.fields);
      else setError(e instanceof Error ? e.message : 'Something went wrong');
      return false;
    } finally {
      setPending(false);
    }
  }
  return { submit, fields, error, pending, reset: () => { setFields({}); setError(null); } };
}

/** Read a form into a plain object. Empty strings become null; data-type attributes coerce values. */
export function formValues(form: HTMLFormElement): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const el of Array.from(form.elements) as Array<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) {
    if (!el.name || el.disabled) continue;
    const kind = el.dataset.type;
    if (el instanceof HTMLInputElement && el.type === 'checkbox') {
      if (kind === 'list') {
        const arr = (out[el.name] as unknown[] | undefined) ?? [];
        if (el.checked) arr.push(el.dataset.num ? Number(el.value) : el.value);
        out[el.name] = arr;
      } else out[el.name] = el.checked;
      continue;
    }
    if (el instanceof HTMLInputElement && el.type === 'radio') {
      if (el.checked) out[el.name] = el.value;
      else if (!(el.name in out)) out[el.name] = null;
      continue;
    }
    const raw = el.value.trim();
    if (raw === '') out[el.name] = kind === 'csv' ? [] : null;
    else if (kind === 'number' || (el instanceof HTMLInputElement && el.type === 'number')) out[el.name] = Number(raw);
    else if (kind === 'csv') out[el.name] = raw.split(',').map((s) => s.trim()).filter(Boolean);
    else if (kind === 'bool') out[el.name] = raw === 'true' ? true : raw === 'false' ? false : null;
    else out[el.name] = raw;
  }
  return out;
}

export { api };
