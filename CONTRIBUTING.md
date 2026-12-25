# Contributing

Thanks for helping. LIFEOS is a personal life-management app; changes should keep it private, honest and calm.

## Ground rules

- **Real data only.** Show "No data yet", never an invented 0. Every record keeps its source.
- **Nutrition numbers are estimates** and are labelled so. No diagnosis, no calorie targets below 1200.
- **Dates and times use Luxon** and the user's time zone.
- **Secrets stay on the server.** Never commit keys; never read them in the web app.
- **Accessible by default:** every control has a name, works with a keyboard, has visible focus, meets
  WCAG AA contrast, and animations respect "reduce motion".

## Getting started

See the README for setup. Before opening a pull request:

```bash
npm run check        # typecheck + lint + unit/API tests + build
npm run test:e2e     # Playwright, desktop and 360 px phone width
```

API tests use a separate `lifeos_test` database and end-to-end tests use `lifeos_e2e`; neither touches your data.

## Pull requests

- Keep each pull request to one change, with tests for new behaviour.
- Describe what changed for the person using the app, and how you checked it.
- New database migrations must not delete or change existing data without saying so clearly.
