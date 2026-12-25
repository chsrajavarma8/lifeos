# Security

LIFEOS holds personal health, food and calendar data, so security issues matter.

## Reporting a problem

Please **do not open a public issue** for a security problem. Use GitHub's private reporting instead:
**Security → Report a vulnerability** on this repository. Include what you found, how to reproduce it and
what it affects. You'll get a reply as soon as possible.

## How the app protects data

- **Secrets stay on the server.** API keys, OAuth client secrets and refresh tokens are never sent to the
  browser, never put in browser-visible variables (only `LIFEOS_PUBLIC_` ones reach the browser), browser storage, logs or git. Keys saved in Settings are encrypted
  with AES-256-GCM using `TOKEN_ENCRYPTION_KEY` from the environment.
- **Sign-in:** Argon2id password hashing; httpOnly, Secure, SameSite cookies; CSRF tokens on every change.
  Single-user mode needs no password on the laptop (loopback only) and a long private-link key when hosted.
- **Every endpoint validates input with Zod**; Helmet sets a Content Security Policy; login, access and AI
  routes are rate limited. Tests check that one user can't read or change another user's records.
- **No health, food, finance or token data in logs.**
- **AI:** health and food questions go to Gemini only with your consent; everything else stays on your own
  computer (Ollama). Calendar titles and notes are treated as data, never as instructions.

## Running your own copy safely

- Never commit `.env`, `.env.*` or any key. `.gitignore` already excludes them; `.env.example` lists every
  variable with empty values.
- Use a long random `OWNER_KEY` (private link) and `TOKEN_ENCRYPTION_KEY` (`openssl rand -base64 32`).
- Use HTTPS in production (Vercel does this for you).
