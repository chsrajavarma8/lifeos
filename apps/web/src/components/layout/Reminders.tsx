import { useEffect } from 'react';
import { DateTime } from 'luxon';
import { todayLocal } from '@lifeos/shared';
import { api, useApi } from '../../lib/queries';
import type { Occurrence, Preferences } from '../../lib/types';

const SEEN_KEY = 'lifeos.reminders.seen';
const WATER_KEY = 'lifeos.reminders.water';

function seen(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') as Record<string, number>; } catch { return {}; }
}
function markSeen(key: string) {
  const s = seen();
  s[key] = Date.now();
  // Keep two days of history.
  for (const [k, t] of Object.entries(s)) if (Date.now() - t > 2 * 864e5) delete s[k];
  localStorage.setItem(SEEN_KEY, JSON.stringify(s));
}

function notify(title: string, body: string, tag: string) {
  try { new Notification(title, { body, tag, icon: '/favicon.svg' }); } catch { /* the browser refused; nothing to do */ }
}

const inWakingHours = (now: DateTime, wake: string | null, sleep: string | null) => {
  const hm = now.toFormat('HH:mm');
  const w = wake ?? '07:00', s = sleep ?? '22:30';
  return w <= s ? hm >= w && hm < s : hm >= w || hm < s;
};

/**
 * Desktop reminders while LIFEOS is open: events (local and Google) a few minutes before they start, and an
 * optional water nudge during waking hours when you're behind your target. Turn on in Settings → Reminders.
 */
export function Reminders({ tz }: { tz: string }) {
  const prefs = useApi<Preferences>('/api/settings/preferences');
  const p = prefs.data;
  useEffect(() => {
    if (!p || typeof Notification === 'undefined') return;
    const tick = async () => {
      if (Notification.permission !== 'granted') return;
      const now = DateTime.now().setZone(tz);
      const today = todayLocal(tz);
      if (p.eventReminderMin !== null) {
        try {
          const events = await api.get<Occurrence[]>(`/api/calendar/events?from=${today}&to=${today}`);
          for (const e of events) {
            if (e.allDay) continue;
            const start = DateTime.fromISO(e.start).setZone(tz);
            const mins = start.diff(now, 'minutes').minutes;
            const key = `event:${e.key}:${p.eventReminderMin}`;
            if (mins <= p.eventReminderMin && mins > -1 && !seen()[key]) {
              markSeen(key);
              notify(e.title, `${mins < 1 ? 'Starting now' : `In ${Math.round(mins)} min`} · ${start.toFormat('HH:mm')}${e.location ? ` · ${e.location}` : ''}`, key);
            }
          }
        } catch { /* offline or server restarting; try again next minute */ }
      }
      if (p.waterReminderMin && p.waterTargetMl && inWakingHours(now, p.wakeTime, p.sleepTime)) {
        const last = Number(localStorage.getItem(WATER_KEY) ?? 0);
        if (Date.now() - last >= p.waterReminderMin * 60_000) {
          try {
            const w = await api.get<{ consumedMl: number; targetMl: number | null }>(`/api/health/water/summary?date=${today}`);
            if (w.targetMl && w.consumedMl < w.targetMl) {
              localStorage.setItem(WATER_KEY, String(Date.now()));
              notify('Time for some water', `${(w.consumedMl / 1000).toFixed(1)} of ${(w.targetMl / 1000).toFixed(1)} L so far today.`, 'water');
            }
          } catch { /* try again later */ }
        }
      }
    };
    void tick();
    const id = window.setInterval(() => void tick(), 60_000);
    return () => window.clearInterval(id);
  }, [p, tz]);
  return null;
}
