import type { z } from 'zod';
import { badRequest } from './errors';

/** Parse untrusted input with a Zod schema; on failure throw a 400 with field-level messages. */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const fields: Record<string, string> = {};
    for (const issue of result.error.issues) {
      const key = issue.path.join('.') || '_';
      fields[key] ??= issue.message;
    }
    throw badRequest('Some fields need attention', { fields });
  }
  return result.data;
}
