import fs from 'node:fs';
import readline from 'node:readline';
import type { Readable } from 'node:stream';
import yauzl from 'yauzl';
import { localDateToDbDate, type LocalDate } from '@lifeos/shared';
import { prisma } from '../lib/prisma';

/**
 * Apple Health "Export All Health Data" import. The export holds an XML file with one <Record …/> per sample.
 * We read it line by line (exports can be hundreds of MB), add samples up per day, type and source app,
 * then keep the largest source per day. iPhone and Apple Watch both count the same steps, so adding the
 * sources together would double count.
 */
export const APPLE_TYPES = {
  HKQuantityTypeIdentifierStepCount: 'steps',
  HKQuantityTypeIdentifierActiveEnergyBurned: 'kcal',
  HKQuantityTypeIdentifierDistanceWalkingRunning: 'km',
  HKQuantityTypeIdentifierAppleExerciseTime: 'exerciseMin',
  HKQuantityTypeIdentifierFlightsClimbed: 'flights',
} as const;
type Metric = (typeof APPLE_TYPES)[keyof typeof APPLE_TYPES];

export interface DayTotals { date: LocalDate; steps: number | null; kcal: number | null; km: number | null; exerciseMin: number | null; flights: number | null }

function convert(metric: Metric, value: number, unit: string): number {
  const u = unit.toLowerCase();
  if (metric === 'kcal' && u === 'kj') return value / 4.184;
  if (metric === 'km') { if (u === 'mi') return value * 1.609344; if (u === 'm') return value / 1000; }
  return value;
}

const ATTR = /(\w+)="([^"]*)"/g;

/** Parses export XML lines into per-day totals. `since` skips older days. */
export async function parseAppleHealthXml(input: Readable, since?: LocalDate): Promise<{ days: DayTotals[]; records: number }> {
  // day -> metric -> source -> sum
  const acc = new Map<string, Map<Metric, Map<string, number>>>();
  let records = 0;
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.includes('<Record ')) continue;
    const typeAt = line.indexOf('type="');
    if (typeAt < 0) continue;
    const type = line.slice(typeAt + 6, line.indexOf('"', typeAt + 6)) as keyof typeof APPLE_TYPES;
    const metric = APPLE_TYPES[type];
    if (!metric) continue;
    const a: Record<string, string> = {};
    for (const m of line.matchAll(ATTR)) a[m[1]!] = m[2]!;
    const value = Number(a.value);
    const day = (a.startDate ?? '').slice(0, 10); // local date as recorded on the phone
    if (!Number.isFinite(value) || value < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    if (since && day < since) continue;
    records++;
    const byMetric = acc.get(day) ?? new Map<Metric, Map<string, number>>();
    const bySource = byMetric.get(metric) ?? new Map<string, number>();
    const src = a.sourceName ?? 'unknown';
    bySource.set(src, (bySource.get(src) ?? 0) + convert(metric, value, a.unit ?? ''));
    byMetric.set(metric, bySource);
    acc.set(day, byMetric);
  }
  const best = (m: Map<Metric, Map<string, number>>, k: Metric) => { const s = m.get(k); return s ? Math.max(...s.values()) : null; };
  const days = [...acc.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, m]) => {
    const r = (v: number | null, d = 0) => (v === null ? null : Math.round(v * 10 ** d) / 10 ** d);
    return { date, steps: r(best(m, 'steps')), kcal: r(best(m, 'kcal'), 1), km: r(best(m, 'km'), 2), exerciseMin: r(best(m, 'exerciseMin')), flights: r(best(m, 'flights')) };
  });
  return { days, records };
}

/** Opens export.xml inside an Apple Health export zip. */
export function openXmlInZip(zipPath: string): Promise<Readable> {
  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true }, (err, zip) => {
      if (err || !zip) return reject(new Error('This is not a readable zip file.'));
      let found = false;
      zip.on('entry', (entry: yauzl.Entry) => {
        // The main file; skip export_cda.xml and workout routes.
        if (/(^|\/)export\.xml$/.test(entry.fileName)) {
          found = true;
          zip.openReadStream(entry, (e, stream) => (e || !stream ? reject(new Error('Could not read export.xml in the zip.')) : resolve(stream)));
        } else zip.readEntry();
      });
      zip.on('end', () => { if (!found) reject(new Error('No export.xml found. Use the file from Health → your picture → Export All Health Data.')); });
      zip.readEntry();
    });
  });
}

export async function parseAppleHealthFile(filePath: string, kind: 'zip' | 'xml', since?: LocalDate) {
  const stream = kind === 'zip' ? await openXmlInZip(filePath) : fs.createReadStream(filePath);
  return parseAppleHealthXml(stream, since);
}

/** Saves day totals as one row per day and source. Days without steps are skipped (steps are required). */
export async function saveDailyActivity(userId: string, days: DayTotals[], source: 'import' | 'device') {
  let saved = 0;
  let skipped = 0;
  for (let i = 0; i < days.length; i += 200) {
    const batch = days.slice(i, i + 200);
    await prisma.$transaction(batch.flatMap((d) => {
      if (d.steps === null) { skipped++; return []; }
      saved++;
      const data = { steps: Math.round(d.steps), activeMinutes: d.exerciseMin === null ? null : Math.round(d.exerciseMin), activeEnergyKcal: d.kcal, distanceKm: d.km, flightsClimbed: d.flights === null ? null : Math.round(d.flights) };
      const date = localDateToDbDate(d.date);
      return [prisma.dailySteps.upsert({ where: { userId_date_source: { userId, date, source } }, create: { userId, date, source, ...data }, update: data })];
    }));
  }
  return { saved, skipped };
}
