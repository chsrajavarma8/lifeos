import { dbDateToLocalDate } from '@lifeos/shared';

/** Column names that are Postgres DATE (local calendar dates) anywhere in the schema. */
const LOCAL_DATE_KEYS = new Set([
  'date', 'startDate', 'endDate', 'targetDate', 'dueDate', 'appliedOn', 'earnedOn', 'month',
  'weekStart', 'nextDueDate', 'rangeStart', 'rangeEnd', 'postponedFrom', 'lastPracticedOn',
]);

/** Never leave the server, whatever route serializes a row. */
const SECRET_KEYS = new Set(['passwordHash', 'accessTokenEnc', 'refreshTokenEnc', 'tokenHash', 'p256dh', 'auth']);

/** Convert a Prisma row (or array/nested rows) to JSON-safe output: DATE columns as 'YYYY-MM-DD'. */
export function toJson<T>(value: T): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map((v) => toJson(v));
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEYS.has(k)) continue;
      if (k === 'userId') continue;
      out[k] = v instanceof Date && LOCAL_DATE_KEYS.has(k) ? dbDateToLocalDate(v) : toJson(v);
    }
    return out;
  }
  return value;
}
