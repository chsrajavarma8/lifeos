import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const schema = z.object({
  // On Vercel (VERCEL_ENV is set at runtime) production is the default, so NODE_ENV need not be set there;
  // setting NODE_ENV=production in Vercel would also make npm skip the build tools.
  NODE_ENV: z.enum(['development', 'test', 'production']).default(process.env.VERCEL || process.env.VERCEL_ENV ? 'production' : 'development'),
  PORT: z.coerce.number().int().positive().default(4000),
  /** Interface to listen on. 127.0.0.1 keeps the app reachable from this computer only. */
  HOST: z.string().default('127.0.0.1'),
  /**
   * Single-user local mode: no login screen. Every request acts as the one owner account.
   * Only safe when HOST is 127.0.0.1; requests with a non-local Host header are refused.
   */
  SINGLE_USER_MODE: bool.default(false),
  /** Sign-ups allowed per IP per hour (default 10). Raised only for the isolated e2e stack. */
  REGISTER_RATE_LIMIT: z.coerce.number().int().min(1).max(100000).default(10),
  /** Requests per minute per client across the API. */
  API_RATE_LIMIT: z.coerce.number().int().min(60).max(100000).default(600),
  // On Vercel, defaults to the project's production address so Google sign-in redirects back correctly.
  APP_URL: z.url().default(process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:5173'),
  DATABASE_URL: z.string().min(1),
  /** 32 bytes, base64. Generate: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))" */
  TOKEN_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, 'base64').length === 32, 'Must be 32 bytes, base64-encoded'),
  SESSION_TTL_DAYS: z.coerce.number().int().positive().default(30),
  ALLOW_REGISTRATION: bool.default(true),
  // Vercel always sits in front of the app: trust its proxy so rate limits see the real visitor.
  TRUST_PROXY: bool.default(Boolean(process.env.VERCEL)),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** Directory of the built web app to serve in production (optional). */
  WEB_DIST_DIR: z.string().optional(),
  /** Optional: USDA FoodData Central key (https://fdc.nal.usda.gov/api-key-signup). Server-only. */
  USDA_FDC_API_KEY: z.string().trim().min(1).optional().or(z.literal('').transform(() => undefined)),
  /** Optional fallbacks; the same values can be entered in Settings → Integrations instead. */
  /** Local Ollama server. Only loopback addresses are accepted, so the local model never leaves this computer. */
  OLLAMA_URL: z.url().default('http://127.0.0.1:11434').refine((u) => /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?\/?$/.test(u), 'Must be a loopback address'),
  OLLAMA_MODEL: z.string().trim().min(1).optional().or(z.literal('').transform(() => undefined)),
  /** Port for the optional iPhone Shortcut receiver (off when unset). It only accepts POST /device/health with a device token. */
  /** Private-link key for a hosted single-user site (Vercel). With SINGLE_USER_MODE, replaces the local-only check. */
  OWNER_KEY: z.string().trim().min(32, 'Use at least 32 random characters').optional().or(z.literal('').transform(() => undefined)),
  DEVICE_SYNC_PORT: z.coerce.number().int().min(1024).max(65535).optional().or(z.literal('').transform(() => undefined)),
  GEMINI_API_KEY: z.string().trim().min(1).optional().or(z.literal('').transform(() => undefined)),
  GOOGLE_CLIENT_ID: z.string().trim().min(1).optional().or(z.literal('').transform(() => undefined)),
  GOOGLE_CLIENT_SECRET: z.string().trim().min(1).optional().or(z.literal('').transform(() => undefined)),
});

export type Env = z.infer<typeof schema>;

function load(): Env {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    // Values are deliberately not printed: they may be secrets.
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}

export const env = load();
export const isProd = env.NODE_ENV === 'production';
