import { z } from 'zod';
import { isLocalDate, isValidTimeZone } from '../dates';

export const SOURCES = ['manual', 'google', 'import', 'device', 'demo'] as const;
export const sourceSchema = z.enum(SOURCES);
export type Source = z.infer<typeof sourceSchema>;

export const localDateSchema = z
  .string()
  .refine(isLocalDate, { message: 'Use a date in the form YYYY-MM-DD' });

export const timeOfDaySchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Use a time in the form HH:mm' });

export const timeZoneSchema = z
  .string()
  .min(1)
  .refine(isValidTimeZone, { message: 'Unknown time zone' });

export const idSchema = z.string().min(1).max(64);

/** Money is always integer minor units (paise for INR). */
export const moneyMinorSchema = z.number().int().safe();
