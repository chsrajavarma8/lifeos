# iPhone sync (Apple Health + iPhone Calendar)

Your iPhone sends data to LIFEOS with two Shortcuts. They talk to the hosted site over HTTPS, so they
work on any Wi-Fi or mobile network. Your laptop doesn't need to be on.

| What | Address |
|---|---|
| Apple Health | `https://lifeos-three-murex.vercel.app/api/device/health` |
| iPhone Calendar | `https://lifeos-three-murex.vercel.app/api/device/calendar` |

Both Shortcuts send the same two headers:

```
Authorization: Bearer YOUR_DEVICE_KEY
Content-Type: application/json
```

## 1. Get a device key

1. Open your LIFEOS site with your private link, then go to **Settings → iPhone → Devices**.
2. Type a name (e.g. "Raja's iPhone") → **Add device and get a key**.
3. Copy the key (`lfd_…`). **It is shown only once.** LIFEOS stores only its SHA-256 fingerprint.
   If you lose it, use **New key**: the old key stops at once, and the device's history stays.

## 2. Health Shortcut ("LIFEOS Health")

1. Shortcuts → **+** → name it **LIFEOS Health**.
2. **Find Health Samples**: Type **Steps**, Start Date **is today**, no limit.
3. **Calculate Statistics**: **Sum** of *Health Samples*.
4. Repeat steps 2–3 for **Active Energy**, then for **Walking + Running Distance** (unit km).
5. **Get Contents of URL**:
   - URL: `https://lifeos-three-murex.vercel.app/api/device/health`
   - Show More → Method **POST**
   - Headers: `Authorization` = `Bearer YOUR_DEVICE_KEY` (the word Bearer, a space, the key),
     `Content-Type` = `application/json`
   - Request Body **JSON**, three **Number** fields:
     `steps` = the Steps sum, `activeEnergyKcal` = the Active Energy sum, `distanceKm` = the Distance sum
6. **Show Result** → *Contents of URL*. Run it once. Health asks you to allow the three types; then you see
   `LIFEOS saved 6,500 steps, 245 kcal, 4.2 km for 2026-12-25.`
7. Automation tab → **+** → **Time of Day** (e.g. every 2 hours, or 9 PM daily) → LIFEOS Health →
   **Run Immediately**, notifications off.

Body sent:

```json
{ "steps": 6500, "activeEnergyKcal": 245, "distanceKm": 4.2 }
```

- **Which day:** the data counts for today in your LIFEOS time zone. To send another day, add a Text field
  `date` such as `2026-12-24`; a full ISO date-time also works. Future dates and dates more than two years
  ago are refused.
- **Sending again** updates that day's row, so there is never a duplicate. Fields you leave out keep
  their stored value. Earlier days are kept.
- **Number formats:** `"6,500"` and `"312,6"` (decimal comma) are both read correctly.

## 3. Calendar Shortcut ("LIFEOS Calendar")

1. Shortcuts → **+** → **LIFEOS Calendar**.
2. **Find Calendar Events** where **Start Date is in the next 30 days**, sort by Start Date, no limit.
3. **Repeat with Each** (Calendar Events). Inside it, add a **Dictionary** with these fields:
   | Key | Type | Value (Repeat Item's…) |
   |---|---|---|
   | `id` | Text | *Identifier*, if your iOS version offers it (optional) |
   | `title` | Text | Title |
   | `start` | Text | Start Date: tap it → Date Format **ISO 8601**, include time |
   | `end` | Text | End Date: ISO 8601, include time |
   | `allDay` | Boolean | Is All Day |
   | `location` | Text | Location |
   | `calendar` | Text | Calendar |
4. After **End Repeat**: **Get Contents of URL**
   - URL: `https://lifeos-three-murex.vercel.app/api/device/calendar`
   - Show More → Method **POST** (it starts as GET; GET gets a 405 "Use POST"), the same two headers as above
   - Request Body **JSON**: one **Array** field `events` = *Repeat Results*
5. **Show Result**, run it once: `LIFEOS synced 12 events (12 new, 0 changed, 0 removed) …`
6. Automation → **Time of Day**, every few hours → **Run Immediately**.

Body sent:

```json
{
  "events": [
    { "title": "College Class", "start": "2026-12-26T09:00:00+05:30", "end": "2026-12-26T10:00:00+05:30",
      "allDay": false, "location": "GITAM", "calendar": "Personal" }
  ]
}
```

How syncing works:
- **What a send covers:** each send describes **the next 30 days** (`days`, 1–366; `from` defaults to
  today). Within that window LIFEOS mirrors the phone:
  - new events are added;
  - changed events are updated in place, with the same LIFEOS id;
  - events deleted or cancelled on the phone are removed.

  Events outside the window are not touched.
- **Device:** each event records which registered device sent it. A device's send only removes its
  own events (or ones from a revoked device), so an iPhone and an iPad don't erase each other's.
- **How events are matched:** by `id` when sent. Without one, by a fingerprint of title, start, end and
  all-day, so an edited event without an `id` is replaced by the new version.
- **Duplicates:** the same event twice in one send counts once. Sending the same list again changes
  nothing.
- **Time zones:** the offset in each date is kept (e.g. `-05:00`).
- **Notes** stay private. They are dropped unless you add `"includeNotes": true` next to `events` and a
  `notes` key on each event.
- **What is never changed:** events you made in LIFEOS, and Google Calendar events. iPhone events are
  read-only in LIFEOS.
- **Bad data:** if nothing in a send can be read, the request is refused with a 400 and nothing is
  deleted.

## Responses

| Status | Meaning |
|---|---|
| 200 | Saved: `{ "success": true, "message": "LIFEOS synced 6 events …", "synced": 6, "device": "iPhone", "created": …, "updated": …, "deleted": … }` |
| 404 | Wrong path (with a device key the reply names the right addresses). |
| 405 | Wrong method: use POST. Opening the address in Safari gives this too. |
| 400 | Something in the body is wrong. `error.details.fields` names it. |
| 401 | Missing, unknown or revoked device key. |
| 413 | Body too large (health 16 KB, calendar 1 MB, at most 1000 events). |
| 415 | Missing `Content-Type: application/json`. |
| 429 | Too many syncs: 60 a minute per network address, 120 an hour per device. |

Every attempt, including failed ones, appears in **Settings → iPhone → Sync history**. Each device
shows its last health and calendar sync, its status and its last error.

## Security

- **Device keys:** random 192-bit keys. Only the SHA-256 is stored, and the settings page shows only
  the first 8 characters.
- **What a key can do:** it only writes data for its owner. It can't read anything, and it can't open
  the site.
- **Revoking or renewing:** either one stops a key immediately.
- **Logs:** the `Authorization` header and request bodies are never logged.
- **Browsers:** there are no CORS headers, so other websites can't call these endpoints.
- **Device management** (`/api/device/info`, `/devices`, `/sync-log`) is behind the private link like
  the rest of the site.
- **Server secrets** (database URL, encryption key, owner key) live only in Vercel's environment
  variables, never in the web app.

## Deployment checklist (Vercel)

These are already set from earlier steps; nothing new is needed for iPhone sync:

| Variable | Value |
|---|---|
| `DATABASE_URL` | Supabase **Session pooler** string (port 5432) |
| `TOKEN_ENCRYPTION_KEY` | 32 random bytes, base64 (from `.env.vercel`) |
| `SINGLE_USER_MODE` | `true` |
| `OWNER_KEY` | your private-link key, 32+ characters (from `.env.vercel`) |
| `ALLOW_REGISTRATION` | `false` |
| `APP_URL` | `https://lifeos-three-murex.vercel.app` (optional; defaults to the Vercel production address) |

1. Push to GitHub. Vercel builds, and the build runs `prisma migrate deploy`, which creates the new
   sync-log table and columns in Supabase. The migration only adds things.
2. Open the site with your private link → Settings → iPhone → add your device → copy the key.
3. Build the two Shortcuts above, then run each once. Check the devices card: "Connected", and Sync
   history shows the saves.
4. Check the dashboard shows your steps and the calendar shows the events.
5. Turn off Wi-Fi on the phone and run a Shortcut over mobile data. It should still save.
