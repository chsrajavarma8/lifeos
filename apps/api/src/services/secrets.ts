import type { IntegrationProvider, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { decryptSecret, encryptSecret } from '../lib/crypto';
import { env } from '../env';

/**
 * Integration secrets: a value saved in Settings (encrypted at rest) wins; otherwise the server .env value.
 * Secrets are only ever decrypted here, server-side, right before an outgoing call.
 */
export type SecretSource = 'settings' | 'env' | null;

export interface Resolved { secret: string | null; source: SecretSource; hint: string | null; config: Record<string, unknown> }

const envValue = (p: IntegrationProvider): string | null => {
  switch (p) {
    case 'GEMINI': return env.GEMINI_API_KEY ?? null;
    case 'GOOGLE_OAUTH': return env.GOOGLE_CLIENT_SECRET ?? null;
    default: return null; // USDA_FDC: removed with USDA food import
  }
};
const envConfig = (p: IntegrationProvider): Record<string, unknown> =>
  p === 'GOOGLE_OAUTH' && env.GOOGLE_CLIENT_ID ? { clientId: env.GOOGLE_CLIENT_ID } : {};

const hintOf = (s: string) => (s.length > 8 ? s.slice(-4) : '');

export async function resolveSecret(userId: string, provider: IntegrationProvider): Promise<Resolved> {
  const row = await prisma.integrationSecret.findUnique({ where: { userId_provider: { userId, provider } } });
  if (row) return { secret: decryptSecret(row.secretEnc), source: 'settings', hint: row.hint, config: (row.config ?? {}) as Record<string, unknown> };
  const e = envValue(provider);
  return e ? { secret: e, source: 'env', hint: hintOf(e), config: envConfig(provider) } : { secret: null, source: null, hint: null, config: envConfig(provider) };
}

/** Saves a secret (or, with secret undefined, only the config of an existing one). */
export async function saveSecret(userId: string, provider: IntegrationProvider, secret: string | undefined, config: Record<string, unknown>) {
  const existing = await prisma.integrationSecret.findUnique({ where: { userId_provider: { userId, provider } } });
  const merged = { ...((existing?.config ?? {}) as Record<string, unknown>), ...config } as Prisma.InputJsonObject;
  if (secret === undefined) {
    if (!existing) return null;
    return prisma.integrationSecret.update({ where: { id: existing.id }, data: { config: merged } });
  }
  const data = { secretEnc: encryptSecret(secret), hint: hintOf(secret), config: merged };
  return prisma.integrationSecret.upsert({ where: { userId_provider: { userId, provider } }, create: { userId, provider, ...data }, update: data });
}

export async function deleteSecret(userId: string, provider: IntegrationProvider) {
  await prisma.integrationSecret.deleteMany({ where: { userId, provider } });
}
