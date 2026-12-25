# Connect Google Calendar

LIFEOS reads your Google Calendar. It never writes to it. Setup takes about 10 minutes and is done once.

## 1. Create a Google Cloud project

1. Open <https://console.cloud.google.com/> and create a project, for example "LIFEOS".
2. Turn on the **Google Calendar API**: <https://console.cloud.google.com/apis/library/calendar-json.googleapis.com>.

## 2. Set up the consent screen

1. Go to **APIs & Services → OAuth consent screen**.
2. Choose **External**, give the app a name such as "LIFEOS", and enter your email.
3. Add these scopes: `openid`, `email` and `https://www.googleapis.com/auth/calendar.readonly`.
4. Under **Test users**, add your own Google account.

While the consent screen is in **Testing**, Google ends access after 7 days. LIFEOS then shows "Needs reconnecting" and you click **Reconnect**. To avoid that, publish the app. It can stay unverified when only you use it; Google shows a warning screen that you can continue past.

## 3. Create the OAuth client

1. Go to **APIs & Services → Credentials → Create credentials → OAuth client ID**.
2. Application type: **Web application**.
3. Under **Authorised redirect URIs**, add the exact address that LIFEOS shows in Settings → Integrations. For the local app it is:

   ```
   http://localhost:5173/api/google/callback
   ```

   If you change `APP_URL`, the redirect URI becomes `{APP_URL}/api/google/callback`.
4. Click **Create**, then copy the **Client ID** and the **Client secret**.

## 4. Add them to LIFEOS

You have two options. Use either one, not both:

- **In the app (easiest):** open **Settings → Integrations → Google Calendar**, paste the client ID and secret, and click **Save**. The secret is encrypted on your computer and is never shown again.
- **In the server `.env` file:** set `GOOGLE_CLIENT_ID=` and `GOOGLE_CLIENT_SECRET=`, then restart LIFEOS.

Don't paste secrets into chats, emails or screenshots.

## 5. Connect

1. Click **Connect Google Calendar**, sign in, and allow read-only calendar access.
2. You come back to Settings. Your primary calendar is selected and synced.
3. Tick any other calendars you want to see, and give each a category. Categories set the colours in My Calendar.
4. Click **Sync now** whenever you want fresh events.

## What happens to your data

- Events are copied into your local database. Google events are read-only in LIFEOS; change them in Google Calendar and sync again.
- A re-sync updates events in place and never makes duplicates. Events deleted in Google are removed.
- Unticking a calendar removes its events from LIFEOS.
- **Disconnect** revokes LIFEOS's access at Google and deletes the copied calendars and events.
- Access and refresh tokens are AES-256-GCM encrypted with `TOKEN_ENCRYPTION_KEY`. They are never sent to the browser, logged or exported.
- You can also remove access from your Google account: <https://myaccount.google.com/connections>.

## Troubleshooting

| You see | What to do |
| --- | --- |
| `redirect_uri_mismatch` from Google | The redirect URI in Google Cloud must match the one in Settings → Integrations exactly, including `http`, the port and the path. |
| "That sign-in link expired or did not match" | Click Connect again. The sign-in link is valid for 10 minutes. |
| "Needs reconnecting" | Click Reconnect. This happens every 7 days while the consent screen is in Testing. |
| "Google did not return offline access" | Remove LIFEOS at <https://myaccount.google.com/connections>, then connect again. |
| `access_denied` | You chose not to allow access, or your account isn't listed as a test user. |

## Status

The integration is tested against a mocked Google API. It has **not been verified against live Google** yet, because that needs your OAuth client.
