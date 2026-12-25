# LIFEOS 2027 — Progress

Read this first in a new session, then continue from **Next step**.

## Status

| Phase | Scope | State |
| --- | --- | --- |
| 1 | Monorepo, Docker, database, full schema, auth, design system, app shell | **Done** (2026-12-25) |
| 2 | Onboarding, settings, profile, targets | **Done** (2026-12-25) |
| 3 | Tasks, planner, local calendar, scheduler, 2027 year planner | **Done** (2026-12-25) |
| 4 | Water, sleep, health, walking, habits | **Done** (2026-12-25) |
| 5 | Fitness, nutrition | **Done** (2026-12-25) |
| 6 | Goals, study and career, finance | Next |
| 7 | Dashboard, analytics, reviews | Dashboard **done**; analytics and reviews to do |
| 8 | Google OAuth and sync | **Built**, tested against a mocked Google API; **not verified live** |
| 9 | Reminders and Web Push | — |
| 10 | AI assistant and plan proposals | — |
| 11 | Backup, restore, exports, PDF, demo data | — |
| 12 | Full test pass, accessibility, security check, documentation | — |

## Phase 1: finished work

- **Monorepo** (npm workspaces): `apps/api`, `apps/web`, `packages/shared`. Shared is consumed as TypeScript source (Vite and tsx compile it; tsup bundles it into the API build).
- **Database**: full Prisma schema (58 tables) in `apps/api/prisma/schema.prisma` with initial migration `20261225080753_init`. It covers every model in the brief, plus `HabitPause` (streak-safe pauses), `MealPlanItem` (weekly planner entries) and `Review` (weekly/monthly reflections).
- **Auth**: register, login, logout, logout-all, change-password and `/me`. Argon2id (OWASP params). Opaque session token in an httpOnly SameSite=Lax cookie (`__Host-` prefix + Secure in production); the database stores only its SHA-256 hash. Sessions use sliding expiry. Double-submit CSRF token in the `X-CSRF-Token` header. Rate limits on login, registration and the whole API. Same error for an unknown email and a wrong password. Audit log entries.
- **Security baseline**: Helmet with a strict CSP (no inline scripts), HSTS in production, Zod validation helper with field-level errors, pino logs that record only method, path and status (no bodies or query strings; secret fields redacted), AES-256-GCM helper for Google tokens.
- **Shared calculations** (pure, unit-tested): Luxon date helpers (local-date rule, sleep across midnight), Health/Productivity/Habits/Fitness/Daily scores returning `null` when there is no data, habit streaks (scheduled days only, pauses neutral), BMI (hidden under 18 or with unknown age), 2027 year progress and month grids. Each formula has a text constant for its info tooltip.
- **Design system**: Tailwind v4 tokens (brand pastels used as fills; ink text on top), `glass` (the only blurred surface), Button, Card, InfoTip, Ring (never shows 0% for missing data), ChartCard (empty state + "Data on N of M days"), Modal (native `<dialog>`), Field (labels, hints, errors wired with ARIA), Empty, Loading, ErrorState, Badge/SourceBadge. Reduced-motion and print styles. All strings live in `apps/web/src/i18n/en.ts`.
- **App shell**: desktop sidebar; mobile bottom bar (4 main items + More sheet). The nav lists only pages that exist (Dashboard, Settings).
- **Pages**: Sign in, Create account, Dashboard (greeting, live clock in the user's zone, date, 2027 progress, Daily Progress empty state), Settings (account, change password, sign out everywhere), 404.

## Phase 1 test results (2026-12-25)

| Check | Command | Result |
| --- | --- | --- |
| Migrations | `npx prisma migrate dev --name init` | pass |
| Type check | `npm run typecheck` | pass |
| Lint | `npm run lint` | pass |
| Shared unit tests | `npm test -w @lifeos/shared` | pass (25) |
| API tests (real PostgreSQL) | `npm test -w @lifeos/api` | pass (16) |
| Web unit tests | `npm test -w @lifeos/web` | pass (3) |
| Build | `npm run build` | pass |
| Playwright (1440 px + 360 px) | `npm run test:e2e` | pass (4) |
| Session survives API restart | manual curl: register, restart, `/me` | pass |
| Bundle contains no secrets | grep `apps/web/dist` for the key and secret names | pass |
| Docker image build | `docker compose --profile app up --build` | **not run**: no Docker engine on this machine |

## Phase 2–4: finished work

- **Single-user local mode** (owner's request: personal laptop, no login). `SINGLE_USER_MODE=true` in `.env`: the API binds `127.0.0.1`, refuses requests whose Host header isn't localhost (blocks DNS rebinding), keeps CSRF, and acts as one owner account (`owner@lifeos.local`, created on first request). Registration is off and Sign out is hidden. Multi-user auth stays in the code and is what tests and e2e use.
- **Phase 2**: profile and preferences API and Settings tabs (profile, targets, routine, fitness, privacy, data, account). The onboarding wizard has 6 skippable, resumable steps plus a review. It only creates the habits and goals you tick, and ends at a proposed week that waits for approval. The calorie target is refused below 1,200 kcal, with a note to talk to a doctor or dietitian.
- **Phase 3**: tasks (priority, top 3, undated list, missed-task options: shorter, another slot, postpone, drop); local calendar (day/week/month/year/agenda, RRULE subset with exceptions, important dates); a deterministic scheduler (fixed → sleep → meals → revision → deadlines → priorities → exercise → habits, 10-minute buffers, breaks after focus, at least 15% of waking time kept free); plan proposals that stay inactive until approved; a drag-and-drop timeline with keyboard support; the 2027 year planner with print layout.
- **Phase 4**:
  - **Water**: an animated glass, +150/250/350/500 or a custom amount, undo, an entries list, and history charts for week, month and year. Entries are filed under the user's local date.
  - **Sleep**: bedtime and wake time across midnight, quality, notes, weekly and monthly averages, bedtime consistency (standard deviation), gentle 15-minute suggestions.
  - **Body and mood**: weight, height, resting heart rate, blood pressure (both numbers required), energy and mood. BMI is hidden without an age and under 18. A note that nothing is interpreted medically.
  - **Steps and walks**: a daily total wins over session steps (no double counting), CSV import with a dry-run preview and per-line errors, and a note that a browser cannot count steps. Calories are estimated with MET × weight × hours, shown only if a weight exists, and labelled "Estimated".
  - **Habits**: day-of-week schedule; tick today or any past scheduled day; current and longest streak; weekly strip; 30-day grid; weekday pattern insight; pause and resume (streak kept); delete with confirmation. Example habits are suggestions only.
  - **Charts** (`TrendChart`): one series each, using the dataviz default hues; target as a dashed reference line; tooltip; a "Show table" view; missing days drawn as gaps, never zero; clean ticks.

## Phase 5: finished work

- **Libraries** (seeded idempotently on first read; built-in rows have `userId = null` and can't be changed by users): 46 exercises (bodyweight, dumbbells, bands, barbell, machines, cardio, yoga, stretching) and 56 Indian foods per serving with tags (veg, vegan, egg, nonveg, jain, contains-…). Every food value is approximate (typical home recipe, IFCT 2017 ingredients) and labelled Estimated, with its source shown.
- **Fitness**:
  - Routines (ordered exercises with target sets, reps, weight, time and rest).
  - Workouts: start from a routine (sets pre-filled, unticked) or empty; tick sets; the rest timer runs the routine's rest time and can be skipped; a toast for a new personal record; finish, which drops unticked sets; skip; rest days.
  - Records: heaviest weight, estimated 1RM (Epley), most reps, longest time, with a per-exercise progress chart. The weekly summary is measured against the weekly target. Calories are estimated only when a weight has been logged.
  - **Plan**: refused until level, goal, equipment/gym access, experience and recovery needs are all known. It is deterministic (3/4/5 days by level; never more than two days in a row up to 5; rest days; volume by goal; one fewer session and lighter volume when recovery needs are given; a doctor/physio note for health considerations). It is a proposal until approved; approving creates one routine per training day and replaces only routines from earlier approved plans.
- **Nutrition**:
  - Diary by 5 slots: built-in or own foods with servings, or a custom entry. Values are snapshotted at log time, servings are editable, and day totals are labelled Estimated. There is a calories chart with the target line. Swaps match your diet and restrictions and show their reasons.
  - Your own foods with diet tags.
  - (The weekly planner, grocery list and USDA import were removed on 2026-12-25; see "Speed, cost and a compact look" below.)

## Redesign and integrations (2026-12-25, user request)

- **Look**: glass theme across the app. The sidebar is a floating icon dock centred on the left edge, with names on hover or focus. Phones get a floating bottom dock.
- **Dashboard**: display-only widgets, no inputs. It shows clock and greeting, daily progress ring with four part rings, a 2027 countdown, water, sleep, steps, workout, food, today's agenda, tasks, habits, the week strip and coming up. Data comes from the `GET /api/dashboard` aggregate; every value is null when there's no data.
- **Calendar**: one month calendar. Weeks start on Sunday (Sun..Sat) by default; Settings → Routine can switch to Monday (`Preferences.weekStart`). Picking a day shows its events in a side panel. The Day, Week, Year and Agenda views, the 2027 year planner tab, and the print and CSV-export buttons were removed at the user's request.
- **Settings is where every input lives.** The Important dates manager moved here. The new **Integrations** tab holds:
  - the Google Calendar OAuth client and connection (pick calendars, set a category per calendar, sync now, disconnect)
  - the Gemini API key and model, with a Test key button
  - helpful links
- **Keys**: keys entered in Settings are stored server-side in `IntegrationSecret`, AES-256-GCM encrypted, and never returned to the browser. Only the last 4 characters are shown. `.env` values (`GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) still work as a fallback.
- **Google Calendar sync** is read-only. It follows Google's OAuth web-server flow with offline access and checks `state` against an encrypted, short-lived httpOnly cookie.
  - Scopes: `openid email calendar.readonly`.
  - Sync: a full sync covers the last 365 days with `singleEvents`; after that it is incremental, using `syncToken`.
  - A 410 response clears the stored events and runs a full sync; cancelled events are removed.
  - Upserts are keyed on (calendar, event id), so a re-sync never duplicates.
  - If the refresh token stops working (`invalid_grant`), the account is marked EXPIRED.
  - Disconnect revokes the token and deletes the account, its calendars and its events.
- **Gemini**: only the key test exists so far (`GET /v1beta/models` with `x-goog-api-key`, as in Google's docs). The assistant itself is Phase 10.

## Latest test results (2026-12-25, after the redesign)

| Check | Command | Result |
| --- | --- | --- |
| Type check | `npm run typecheck` | pass |
| Lint | `npx eslint .` | pass |
| Shared unit tests | `npm test -w @lifeos/shared` | pass (56) |
| API tests (real PostgreSQL), incl. dashboard, integrations, Google sync on a mocked API, cross-user isolation | `npm test -w @lifeos/api` | pass (81) |
| Web unit tests | `npm test -w @lifeos/web` | pass (4) |
| Build | `npx tsup` (API) and `npx vite build` (web). The full `npm run build` hit the Prisma DLL lock because a dev server was running (see Known limits). | pass |
| No secrets in the web bundle | grep `apps/web/dist` for key patterns | none found |
| Playwright (1440 px + 360 px) | `npm run test:e2e` | pass (18) |
| Google Calendar, Gemini, USDA | mocked fetch only | pass; **live APIs not verified** |

## Local AI, iPhone health and daily dashboard (2026-12-25, user request)
- **AI split.**
  - Ollama runs locally for notes and general suggestions.
  - Gemini handles health and food only, and only with a saved key and consent. Otherwise those requests fall back to Ollama, with a note saying so.
  - Every answer is checked against a schema. Calendar titles are never sent; only busy time ranges are.
- **Clear your mind notebook** (`/mind`). It keeps what you wrote, plus a clear-English version, a summary and a mood. Notes can't be edited; there is no edit route. You can delete a note or retry the AI step.
- **Food plan** (Nutrition → Plan with Gemini).
  - Gemini plans timed meals using your diet, foods to avoid, budget, targets, height, latest weight, routine, meal times and busy times.
  - Plans under 1200 kcal are refused.
  - You can adjust meal times before approving. Approving adds the meals to your calendar as HEALTH events; approving again for the same day replaces the earlier plan.
  - **Describe a meal**: you review the estimate before anything is added to the diary.
- **Dashboard.**
  - Date and time are shown once.
  - Weather in Visakhapatnam from Open-Meteo, with attribution.
  - Daily progress.
  - Today's habits: 8 water glasses that pour when tapped (tap the last one to undo), plus a tick list with a one-click starter set (Gym, Read 10 pages, Practise English, Make a reel, No spend day).
  - Moves: steps, active energy and distance.
  - Mood and energy check-in.
  - Reading at 20 pages a day.
  - Food & workout, showing today's planned meals.
  - Today in your calendar, Weeks (week N of 53 and days to 2027), Tasks.
  - A GitHub-style heat map of the year, with a table view.
  - Top 3 and Coming up were removed at the user's request.
- **Sleep removed** from Health, Targets, Onboarding and the dashboard.
- **iPhone health data, two options** (Settings → iPhone health data):
  1. Apple Health export.zip import, with a preview first. Days are updated, never duplicated, and the largest source wins (no double counting).
  2. An iPhone Shortcut that posts to a separate LAN receiver (`DEVICE_SYNC_PORT`). It needs a device key, which is shown once and stored hashed. Rate limited to 30 per minute, with a 16 KB body limit.
  - Google Fit is closed to new developers, so it is not used.
- **Settings.**
  - Look & reminders: animations toggle, weather city, glass size, desktop notifications for events (including Google) and water.
  - AI & suggestions: Ollama status and model, Gemini consent, suggestions.
- **Other.**
  - The dock logo was removed.
  - Pages are lazy-loaded.
  - Scroll-reveal and bar-fill animations respect the OS reduced-motion setting and the Settings toggle.
- **Database fix.** The local databases had been created as WIN1252, which can't store emoji or Telugu text.
  - `scripts/fix-db-encoding.mjs` copied `lifeos` into UTF-8 (224 rows, counts verified). The old copy is kept as `lifeos_win1252_backup`.
  - `db:local` now creates UTF-8 databases.
  - A regression test covers it.
- **Crash fix.** Deleting a note while the AI was still writing crashed the API. Fixed, with a test.
- **Checks run.** Typecheck and lint OK. Tests: shared 56/56, API 93/93, web 4/4. Playwright 24/24 (desktop and 360 px). API and web builds OK. No secrets in the web bundle.
- **Not verified live:** Gemini (mocked only, no key yet), the Apple Health import with a real export, the iPhone Shortcut on a real phone, and Google Calendar.

## Decisions and defaults

- **Pinned majors I know well**: Prisma 6, Vite 7, Vitest 3, React Router 7, Zod 4, Express 5, Tailwind 4. Newer majors exist (Prisma 8, Vite 8, React Router 8); upgrading is a separate task.
- **The one date library is Luxon.** Instants are stored as UTC; daily rows store `@db.Date` local dates computed in the user's zone.
- **Targets start as null** (water, sleep, steps…) until the user sets them, so no score is invented.
- **Shared seed rows** (exercise library, foods) use `userId = null`; users can read them but not change them.
- **The API serves the SPA in production** (one origin, so the CSP and cookies stay simple). `WEB_DIST_DIR` is set in the Dockerfile.
- **CSRF**: double-submit cookie plus a header, together with SameSite=Lax. Login and registration are covered too.
- **Local database without Docker**: `npm run db:local` runs a real PostgreSQL 17 from the `embedded-postgres` npm package (data in `.data/pg`, no admin rights). Docker Compose (`npm run db:up`) remains the primary path. Both create `lifeos` and `lifeos_test`.
- **Tests use a separate database** (`TEST_DATABASE_URL`, default `lifeos_test`), migrated in Vitest global setup and truncated per file.
- **e2e runs on an isolated stack** (`scripts/e2e-serve.mjs`): database `lifeos_e2e`, API :4100, web :5174, multi-user mode, `prisma migrate deploy` only. It never touches your real data. Prisma refuses `migrate reset` from an AI agent without your consent; that guard is respected, not bypassed.
- `REGISTER_RATE_LIMIT` (default 10 per hour) and `API_RATE_LIMIT` (default 600 per minute) are raised only for the e2e stack. The general limit was what made the last e2e tests fail when the full suite ran in one go.
- npm 11 `allowScripts` approvals in the root `package.json` cover only Prisma, esbuild and embedded-postgres.

## Known limits

- The Docker image and compose `app` profile are written but have not been built here (Docker Desktop needs WSL, which isn't installed on this machine).
- On Windows, `prisma generate` (part of `npm run build`) can't replace the query engine while `npm run dev` is running. Stop the dev server before building. `npm run typecheck` no longer runs generate; `postinstall` does.
- Google Calendar and Gemini have not been tried against the live services: they need your own keys, entered in Settings → Integrations (see GOOGLE_SETUP.md).
- Water reminders are Phase 9.
- **No git commits yet**: git has no author identity on this machine. Run `git config --global user.name "…"` and `git config --global user.email "…"`, then each phase can be committed.

## Remote iPhone sync (hosted, any network)

- `POST /api/device/health` and `POST /api/device/calendar` on the hosted site (HTTPS), authenticated
  by a per-device Bearer key (SHA-256 stored, prefix shown). They sit before the private-link gate and
  CSRF because they use no cookies. The laptop Wi-Fi receiver serves the same router at `/device/*`.
- Health: one row per day (`DailySteps`, source device), partial updates keep other fields, optional
  `date`, Shortcut number formats, future/too-old dates refused.
- Calendar: `CalendarEvent.externalKey` (phone id or fingerprint) with a unique index. Each send mirrors
  its window: create, update in place, delete removed. Notes only with `includeNotes`. Offsets kept.
- Devices: add / rename / regenerate key / revoke; status, last health and calendar sync, last error.
  `DeviceSyncLog` keeps the last 200 attempts per user; Settings → iPhone shows the latest 50.
- Limits: 16 KB health, 1 MB / 1000 events calendar, JSON only (415), 60 per minute per address,
  120 per hour per device.
- Migration `20261225180000_device_sync` (additive only). Guide and checklist: `docs/IPHONE_SYNC.md`.
- Checks: API 108/108, shared 56, web 4, Playwright 24/24, typecheck, lint, web build. The Vercel
  bundle was run on plain Node in production private-link mode: both endpoints, duplicates and errors.
- Not verified live: the Shortcuts on a real iPhone, and the Vercel deployment itself.

## Next step

Phase 6: goals (milestones, progress linked to habits, tasks, workouts, savings and study), study and career (subjects, classes, attendance, assignments, exams, study sessions, projects, job applications, certifications), and finance (minor units, accounts, transactions, budgets, savings goals, bills; no import or export, by request).

## Speed, cost and a compact look (2026-12-25, user request)

- **Removed**: the dashboard Weeks card and the 2027 countdown, the "Your 2026 in activity" heat map
  (`/api/dashboard/heatmap`), and every import/export feature: steps CSV import and health CSV export, the
  Apple Health export upload (`/api/device/apple-import`, `services/appleHealth.ts`, the `yauzl` package),
  and USDA search/import (`services/fdc.ts`, `USDA_FDC_API_KEY`). The weekly meal planner and grocery list
  were removed too, because food now has one place. iPhone Shortcut sync and Google Calendar sync stay
  (they are sync, not import/export).
- **Food (one place)**: Food → Today (diary), Food list, Plan with Gemini. Approving a Gemini plan now saves
  the meals in the Food diary for that day (with times, marked "Planned"), never on the calendar. Add, edit
  and delete return the updated day and update the list at once; you stay on the page.
- **Static South Indian food list** in code: `packages/shared/src/data/southIndianFoods.ts`, 187 items
  (id, name, category, meal type, veg, serving, calories, protein, carbs, fat, fibre), labelled
  approximate, unique names, tested. Search and the meal-type and veg filters run in the browser with no
  request. `MealItem.staticFoodId` records which item was logged; the server reads values from its own copy.
- **Gemini cost**: one gateway (`services/ai.ts` → `services/aiCache.ts`). Order: static list → in-memory
  cache → saved answers in the database (`AiCache`) → one Gemini call, and only when you submit. Keys are
  normalised (NFKC, lowercase, trimmed, single spaces) and hashed. Identical requests at the same moment
  share one call. Shorter prompts and an output cap on every call (600 to 2048 tokens). No retries. On a
  failure or quota limit the saved or static data is shown with a message.
  - Call sites, before: suggestions, meal estimate, food plan and notes, each a fresh call every time.
    After: the same four, but suggestions (1 day), meal estimates (180 days), food plans (14 days, same day
    and settings) and food searches (365 days) are reused. Notes run once per note.
- **Weather**: Open-Meteo (no Gemini). One forecast per place, fetched at most every 4 hours and shared;
  if a refresh fails, the last forecast is shown as "Last known".
- **Dashboard**: one call (`GET /api/dashboard`) with today's food, water, activities, reading and weather.
  It is cached per user on the server (stale-while-revalidate) and cleared only for that user after any
  change they make. The page shows the cached copy first and refreshes in the background.
- **Quick taps**: water (+/−, never below 0), the activities checklist and reading pages change on screen at
  once. One `POST /api/today/save` carries only the final changed values, 800 ms after the last tap
  (`SAVE_DELAY_MS`; the request left it as a placeholder). The timer restarts on every tap. It flushes when
  the page is hidden or closed (keepalive), retries once, then restores the last saved state with a message.
- **Activities**: a plain checklist (checkbox and name, no times or durations) with walking, stretching,
  yoga, strength training, cycling, meditation, household work and sleep on time, plus the earlier ones.
  Reading starts at 5 pages a day; the goal can be changed on the card.
- **Look**: cards use 12 px padding and 12 px gaps, 14 px body text and 16 px titles, with equal heights in a row.
  The new shared `Dropdown` is drawn in a layer above the page, opens with a 160 ms fade and slide, closes on
  an outside click, Escape or Tab, and supports the keyboard. Animations use transform and opacity only and
  respect reduced motion. Tap targets are at least 40 px. Checked at 360, 768 and 1280 px.
- **Database**: additive migrations `20261226120000_ai_cache` (new `AiCache` table, indexed by user, kind
  and query, deleted with the user) and `20261226121000_meal_item_static_food` (nullable column). No data was
  deleted. Clean-ups that would delete stored data are listed for your approval and have not been run.
