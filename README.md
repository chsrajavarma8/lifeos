# LIFEOS

**Your day, in one calm place.** A private, open-source life dashboard: water, steps, walks, activities,
to-dos, food, reading, your timetable and the weather on one screen, with meal plans from Gemini and
everything else on your own computer.

[![CI](https://github.com/chsrajavarma8/lifeos/actions/workflows/ci.yml/badge.svg)](https://github.com/chsrajavarma8/lifeos/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

## What it does

- **Dashboard:** a health tracker with rings (tap or hover one for details), a streak flame, a water glass
  you fill with + and −, steps, a 24-hour walking clock, a 2 × 4 activities checklist, a to-do list, today's
  food (time, item, kcal), reading pages, your timetable for today and a 5-day forecast. One request loads it.
- **Food:** a South Indian food list (187 dishes), a food diary, and "Plan my meals" for **one day or a whole
  week** with Gemini. Nothing is saved until you approve it. Nutrition numbers are always marked as estimates.
- **Activities and streaks:** daily checklist, reading goal, per-activity streaks and a day streak.
- **Calendar and planner:** month calendar, events and classes, Google Calendar (read-only) and iPhone
  Calendar sync, and a daily planner.
- **Health:** water, steps, walks, weight and BMI, with iPhone Health sync through a Shortcut.

### Honest by design

- Real data only: empty days say **"No data yet"**, never an invented 0.
- Every record keeps its source (you, iPhone, Google, a plan).
- No diagnosis; meal plans never go below 1,200 kcal a day.

### Private by design

- **Single-user mode:** no sign-up. On your laptop it only answers your own computer; a hosted copy is
  protected by a long private-link key.
- **AI split:** health and food go to Gemini only with your consent; notes and general suggestions use a
  local model (Ollama). Answers are cached so the same question never costs twice.
- Secrets never reach the browser. See [SECURITY.md](SECURITY.md).

### Accessible

Keyboard friendly throughout, visible focus, labelled controls and charts with text alternatives, WCAG AA
contrast, works from 360 px phones to wide screens, and every animation respects "reduce motion".

## Quick start

Requirements: Node.js 22+. Docker is optional.

```bash
npm install
cp .env.example .env          # then set TOKEN_ENCRYPTION_KEY (command in the file)

# Database, option A: Docker
npm run db:up
# Database, option B: no Docker — a local PostgreSQL 17 from npm (keep it running)
npm run db:local

npm run db:migrate            # apply migrations
npm run dev                   # API on :4000, web on http://localhost:5173
```

Optional: a Gemini API key (Settings → Integrations, or `GEMINI_API_KEY`), [Ollama](https://ollama.com) for
local AI, Google Calendar ([GOOGLE_SETUP.md](GOOGLE_SETUP.md)) and iPhone sync ([docs/IPHONE_SYNC.md](docs/IPHONE_SYNC.md)).

### Hosting your own copy

The repo deploys to Vercel (`vercel.json`) with any PostgreSQL database. Set the variables from
`.env.example` in your hosting provider, including `SINGLE_USER_MODE=true` and a long random `OWNER_KEY`.
Never commit them.

## Checks

```bash
npm run check                 # typecheck + lint + unit/API tests + build
npm run test:e2e              # Playwright, desktop and 360 px phone width
```

API tests run against a separate `lifeos_test` database and end-to-end tests against `lifeos_e2e`; neither
touches your data. GitHub Actions runs both on every push and pull request.

## Project layout

```
apps/api         Express 5 + Prisma + PostgreSQL API (all secrets and integrations live here)
apps/web         React 19 + Vite + Tailwind single-page app (no secrets; talks to /api with a session cookie)
packages/shared  Zod schemas, types, the food list and pure calculation functions, with tests
```

## Contributing

Ideas and fixes are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). Please report security problems
privately (see [SECURITY.md](SECURITY.md)), not in public issues.

## License

[MIT](LICENSE)
