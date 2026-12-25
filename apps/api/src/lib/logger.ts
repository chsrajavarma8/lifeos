import pino from 'pino';
import { env } from '../env';

/**
 * Logs never contain health, finance or token data. Request bodies are not logged at all,
 * and common secret-bearing fields are redacted defensively in case they appear in a log call.
 */
export const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.cookie',
      'req.headers.authorization',
      'req.headers["x-csrf-token"]',
      'res.headers["set-cookie"]',
      '*.password',
      '*.passwordHash',
      '*.token',
      '*.accessToken',
      '*.refreshToken',
      '*.code',
      '*.apiKey',
    ],
    censor: '[redacted]',
  },
});
