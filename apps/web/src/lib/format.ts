import { DateTime } from 'luxon';

/** Integer minor units -> "₹1,234.50". */
export function money(minor: number | null | undefined, currency = 'INR'): string {
  if (minor === null || minor === undefined) return '—';
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: minor % 100 === 0 ? 0 : 2 }).format(minor / 100);
}

export const ml = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 2).replace(/0$/, '')} L` : `${v} ml`);

export function minutes(total: number | null | undefined): string {
  if (total === null || total === undefined) return '—';
  const h = Math.floor(total / 60);
  const m = Math.round(total % 60);
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
}

export const pct = (v: number | null) => (v === null ? null : `${Math.round(v)}%`);

export const num = (v: number, digits = 0) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: digits }).format(v);

export const fmtDate = (d: string, f = 'ccc d LLL') => DateTime.fromISO(d).toFormat(f);

export function fmtTime(iso: string, zone: string, f = 'HH:mm') {
  return DateTime.fromISO(iso).setZone(zone).toFormat(f);
}

/** Download text as a file (CSV/JSON exports). */
export function downloadText(filename: string, text: string, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
