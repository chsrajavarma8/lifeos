# LIFEOS 2027

**Your life, planned better.** A personal life-management web app: calendar, planner, health, fitness, nutrition, habits, study, career, finance and goals, built on one shared database.

> Status: in development, built in phases. See [PROGRESS.md](PROGRESS.md) for what works today.

## Quick start (development)

Requirements: Node.js 22+ and either Docker or nothing else (see option B).

```bash
npm install
cp .env.example .env          # then set TOKEN_ENCRYPTION_KEY (command in the file)

# Database, option A: Docker
npm run db:up
# Database, option B: no Docker. Runs a local PostgreSQL 17 from npm; keep it running
npm run db:local

npm run db:migrate            # apply migrations
npm run dev                   # API on :4000, web on http://localhost:5173
```

## Checks

```bash
npm run check                 # typecheck + lint + unit/API tests + build
npm run test:e2e              # Playwright, desktop and 360 px
```

API tests run against a separate `lifeos_test` database and never touch your data.

## Layout

```
apps/api         Express + Prisma API (all secrets and integrations live here)
apps/web         React + Vite SPA (no secrets; talks to /api with a session cookie)
packages/shared  Zod schemas, types and pure calculation functions with tests
```

Full documentation (INSTALL, DEPLOYMENT, SECURITY, GOOGLE_SETUP, API) arrives in Phase 12.
