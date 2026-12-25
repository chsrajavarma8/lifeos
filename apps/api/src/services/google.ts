import { DateTime } from 'luxon';
import type { EventCategory, GoogleAccount, SyncedCalendar } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { decryptSecret, encryptSecret } from '../lib/crypto';
import { logger } from '../lib/logger';
import { env } from '../env';
import { resolveSecret } from './secrets';

/**
 * Google Calendar, read-only. Endpoints and parameters follow Google's OAuth 2.0 web-server flow and the
 * Calendar API v3 sync guide: full sync stores nextSyncToken; incremental sync sends syncToken; 410 Gone
 * means clear and run a full sync; cancelled events are removed.
 */
export const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
export const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
export const CALENDAR_API = 'https://www.googleapis.com/calendar/v3';
export const GOOGLE_SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/calendar.readonly'];
/** How far back a full sync reads. */
export const FULL_SYNC_DAYS_BACK = 365;

export const redirectUri = () => `${env.APP_URL.replace(/\/$/, '')}/api/google/callback`;

export class GoogleError extends Error {
  constructor(message: string, public code: 'not_configured' | 'not_connected' | 'expired' | 'google' | 'gone', public status = 0) { super(message); }
}

/** Swappable in tests; production uses global fetch. */
let fetcher: typeof fetch = (...a) => fetch(...a);
export function setGoogleFetch(f: typeof fetch | null) { fetcher = f ?? ((...a) => fetch(...a)); }

export async function oauthClient(userId: string) {
  const r = await resolveSecret(userId, 'GOOGLE_OAUTH');
  const clientId = typeof r.config.clientId === 'string' ? r.config.clientId : null;
  if (!clientId || !r.secret) throw new GoogleError('Google Calendar is not set up yet. Add your OAuth client ID and secret in Settings → Integrations.', 'not_configured');
  return { clientId, clientSecret: r.secret };
}

export function authUrl(clientId: string, state: string, loginHint?: string) {
  const p = new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri(), response_type: 'code', scope: GOOGLE_SCOPES.join(' '),
    access_type: 'offline', include_granted_scopes: 'true', prompt: 'consent', state,
  });
  if (loginHint) p.set('login_hint', loginHint);
  return `${GOOGLE_AUTH_URL}?${p.toString()}`;
}

interface TokenResponse { access_token: string; expires_in: number; refresh_token?: string; scope?: string; token_type?: string; error?: string; error_description?: string }

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetcher(GOOGLE_TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
  const json = (await res.json().catch(() => ({}))) as TokenResponse;
  if (!res.ok) {
    if (json.error === 'invalid_grant') throw new GoogleError('Google access has expired or was revoked. Connect Google Calendar again.', 'expired', res.status);
    throw new GoogleError(`Google sign-in failed (${json.error ?? res.status}).`, 'google', res.status);
  }
  return json;
}

/** Exchanges the authorization code, reads the Google account id, and stores encrypted tokens. */
export async function completeConnect(userId: string, code: string) {
  const { clientId, clientSecret } = await oauthClient(userId);
  const tok = await tokenRequest({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri(), grant_type: 'authorization_code' });
  const infoRes = await fetcher(GOOGLE_USERINFO_URL, { headers: { Authorization: `Bearer ${tok.access_token}` } });
  if (!infoRes.ok) throw new GoogleError('Could not read your Google account.', 'google', infoRes.status);
  const info = (await infoRes.json()) as { sub: string; email?: string };
  const existing = await prisma.googleAccount.findUnique({ where: { userId } });
  const refreshEnc = tok.refresh_token ? encryptSecret(tok.refresh_token) : existing?.googleSub === info.sub ? existing.refreshTokenEnc : null;
  if (!refreshEnc) throw new GoogleError('Google did not return offline access. Remove LIFEOS from your Google account permissions and connect again.', 'google');
  const data = {
    googleSub: info.sub, email: info.email ?? null, accessTokenEnc: encryptSecret(tok.access_token), refreshTokenEnc: refreshEnc,
    accessTokenExpiresAt: new Date(Date.now() + tok.expires_in * 1000), scopes: (tok.scope ?? '').split(' ').filter(Boolean), status: 'ACTIVE' as const, lastError: null,
  };
  // A different Google account replaces the old one and its calendars.
  if (existing && existing.googleSub !== info.sub) await prisma.googleAccount.delete({ where: { id: existing.id } });
  const account = await prisma.googleAccount.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  await refreshCalendarList(account);
  return account;
}

async function accessToken(account: GoogleAccount): Promise<string> {
  if (account.status !== 'ACTIVE') throw new GoogleError('Google access has expired. Connect Google Calendar again.', 'expired');
  if (account.accessTokenEnc && account.accessTokenExpiresAt && account.accessTokenExpiresAt.getTime() > Date.now() + 60_000) return decryptSecret(account.accessTokenEnc);
  if (!account.refreshTokenEnc) throw new GoogleError('Connect Google Calendar again.', 'expired');
  const { clientId, clientSecret } = await oauthClient(account.userId);
  try {
    const tok = await tokenRequest({ grant_type: 'refresh_token', refresh_token: decryptSecret(account.refreshTokenEnc), client_id: clientId, client_secret: clientSecret });
    await prisma.googleAccount.update({ where: { id: account.id }, data: { accessTokenEnc: encryptSecret(tok.access_token), accessTokenExpiresAt: new Date(Date.now() + tok.expires_in * 1000) } });
    return tok.access_token;
  } catch (e) {
    if (e instanceof GoogleError && e.code === 'expired') await prisma.googleAccount.update({ where: { id: account.id }, data: { status: 'EXPIRED', lastError: e.message, accessTokenEnc: null } });
    throw e;
  }
}

async function gget<T>(account: GoogleAccount, path: string, params: Record<string, string>): Promise<T> {
  const token = await accessToken(account);
  const res = await fetcher(`${CALENDAR_API}${path}?${new URLSearchParams(params).toString()}`, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 410) throw new GoogleError('Sync token expired.', 'gone', 410);
  if (res.status === 401) throw new GoogleError('Google rejected the access token. Connect Google Calendar again.', 'expired', 401);
  if (!res.ok) throw new GoogleError(`Google Calendar returned an error (${res.status}).`, 'google', res.status);
  return (await res.json()) as T;
}

interface CalendarListEntry { id: string; summary?: string; summaryOverride?: string; backgroundColor?: string; timeZone?: string; accessRole?: string; primary?: boolean; deleted?: boolean }

export async function refreshCalendarList(account: GoogleAccount) {
  const seen: string[] = [];
  let pageToken: string | undefined;
  do {
    const page = await gget<{ items?: CalendarListEntry[]; nextPageToken?: string }>(account, '/users/me/calendarList', { maxResults: '250', ...(pageToken ? { pageToken } : {}) });
    for (const c of page.items ?? []) {
      if (c.deleted) continue;
      seen.push(c.id);
      const data = { summary: c.summaryOverride ?? c.summary ?? c.id, colorHex: c.backgroundColor ?? null, timeZone: c.timeZone ?? null, accessRole: c.accessRole ?? null, primary: Boolean(c.primary) };
      await prisma.syncedCalendar.upsert({
        where: { googleAccountId_googleCalendarId: { googleAccountId: account.id, googleCalendarId: c.id } },
        // New calendars start unselected, except the primary one.
        create: { userId: account.userId, googleAccountId: account.id, googleCalendarId: c.id, selected: Boolean(c.primary), ...data },
        update: data,
      });
    }
    pageToken = page.nextPageToken;
  } while (pageToken);
  await prisma.syncedCalendar.deleteMany({ where: { googleAccountId: account.id, googleCalendarId: { notIn: seen } } });
}

interface GTime { date?: string; dateTime?: string; timeZone?: string }
interface GEvent {
  id: string; status?: 'confirmed' | 'tentative' | 'cancelled'; summary?: string; description?: string; location?: string;
  start?: GTime; end?: GTime; recurringEventId?: string; originalStartTime?: GTime; etag?: string; transparency?: 'opaque' | 'transparent';
}

const dbDate = (d: string) => new Date(`${d}T00:00:00.000Z`);

/** Maps a Google event to our columns. Titles, descriptions and locations are stored as plain data. */
export function mapEvent(e: GEvent, category: EventCategory, calTz: string | null) {
  const allDay = Boolean(e.start?.date);
  const tz = e.start?.timeZone ?? calTz ?? null;
  const startAt = allDay ? dbDate(e.start!.date!) : new Date(e.start!.dateTime!);
  const endAt = allDay ? dbDate(e.end?.date ?? e.start!.date!) : new Date(e.end?.dateTime ?? e.start!.dateTime!);
  const orig = e.originalStartTime;
  return {
    title: (e.summary ?? '').trim().slice(0, 500) || '(No title)',
    description: e.description?.slice(0, 20_000) ?? null,
    location: e.location?.slice(0, 500) ?? null,
    category, allDay, startAt, endAt,
    startDate: allDay ? dbDate(e.start!.date!) : null,
    endDate: allDay ? dbDate(e.end?.date ?? DateTime.fromISO(e.start!.date!).plus({ days: 1 }).toISODate()!) : null,
    timeZone: tz,
    status: e.status === 'tentative' ? ('TENTATIVE' as const) : ('CONFIRMED' as const),
    recurringEventId: e.recurringEventId ?? null,
    originalStartAt: orig ? (orig.date ? dbDate(orig.date) : new Date(orig.dateTime!)) : null,
    etag: e.etag ?? null,
    isBusy: e.transparency !== 'transparent',
    recurrence: [] as string[],
    source: 'google' as const,
  };
}

export interface SyncResult { calendarId: string; summary: string; kind: 'FULL' | 'INCREMENTAL'; added: number; updated: number; removed: number }

async function syncCalendar(account: GoogleAccount, cal: SyncedCalendar): Promise<SyncResult> {
  const kind = cal.syncToken ? 'INCREMENTAL' : 'FULL';
  const log = await prisma.syncLog.create({ data: { userId: cal.userId, syncedCalendarId: cal.id, kind } });
  const counts = { added: 0, updated: 0, removed: 0 };
  try {
    let pageToken: string | undefined;
    let nextSyncToken: string | undefined;
    const base: Record<string, string> = cal.syncToken
      ? { syncToken: cal.syncToken, singleEvents: 'true', maxResults: '2500' }
      : { singleEvents: 'true', maxResults: '2500', timeMin: DateTime.utc().minus({ days: FULL_SYNC_DAYS_BACK }).toISO()! };
    do {
      const page = await gget<{ items?: GEvent[]; nextPageToken?: string; nextSyncToken?: string }>(account, `/calendars/${encodeURIComponent(cal.googleCalendarId)}/events`, { ...base, ...(pageToken ? { pageToken } : {}) });
      for (const e of page.items ?? []) {
        const where = { syncedCalendarId_googleEventId: { syncedCalendarId: cal.id, googleEventId: e.id } };
        if (e.status === 'cancelled' || !e.start) {
          const del = await prisma.calendarEvent.deleteMany({ where: { syncedCalendarId: cal.id, googleEventId: e.id } });
          counts.removed += del.count;
          continue;
        }
        const data = mapEvent(e, cal.category, cal.timeZone);
        const existed = await prisma.calendarEvent.findUnique({ where, select: { id: true } });
        await prisma.calendarEvent.upsert({ where, create: { userId: cal.userId, syncedCalendarId: cal.id, googleEventId: e.id, ...data }, update: data });
        counts[existed ? 'updated' : 'added']++;
      }
      pageToken = page.nextPageToken;
      nextSyncToken = page.nextSyncToken ?? nextSyncToken;
    } while (pageToken);
    await prisma.syncedCalendar.update({ where: { id: cal.id }, data: { syncToken: nextSyncToken ?? null, lastSyncedAt: new Date() } });
    await prisma.syncLog.update({ where: { id: log.id }, data: { status: 'SUCCESS', ...counts, finishedAt: new Date() } });
    return { calendarId: cal.id, summary: cal.summary, kind, ...counts };
  } catch (e) {
    const err = e instanceof GoogleError ? e : new GoogleError('Sync failed.', 'google');
    await prisma.syncLog.update({ where: { id: log.id }, data: { status: 'FAILED', ...counts, errorCode: err.code, message: err.message, finishedAt: new Date() } });
    if (err.code === 'gone') {
      // The sync token is no longer valid: clear this calendar's copy and run a full sync.
      await prisma.calendarEvent.deleteMany({ where: { syncedCalendarId: cal.id } });
      const fresh = await prisma.syncedCalendar.update({ where: { id: cal.id }, data: { syncToken: null } });
      return syncCalendar(account, fresh);
    }
    throw err;
  }
}

/** Syncs every selected calendar. Errors are recorded per calendar and on the account, never with token data. */
export async function syncAll(userId: string): Promise<SyncResult[]> {
  const account = await prisma.googleAccount.findUnique({ where: { userId } });
  if (!account) throw new GoogleError('Google Calendar is not connected.', 'not_connected');
  await refreshCalendarList(account);
  const cals = await prisma.syncedCalendar.findMany({ where: { googleAccountId: account.id, selected: true } });
  const out: SyncResult[] = [];
  for (const c of cals) out.push(await syncCalendar(account, c));
  await prisma.googleAccount.update({ where: { id: account.id }, data: { lastError: null } });
  logger.info({ calendars: out.length }, 'google sync finished');
  return out;
}

/** Revokes the token at Google (best effort) and deletes the account, its calendars and their events. */
export async function disconnect(userId: string) {
  const account = await prisma.googleAccount.findUnique({ where: { userId } });
  if (!account) return;
  const token = account.refreshTokenEnc ? decryptSecret(account.refreshTokenEnc) : account.accessTokenEnc ? decryptSecret(account.accessTokenEnc) : null;
  if (token) {
    try { await fetcher(GOOGLE_REVOKE_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }).toString() }); }
    catch { logger.warn('google revoke request failed'); }
  }
  await prisma.googleAccount.delete({ where: { id: account.id } });
}
