import { env } from './env';
import { createApp } from './app';
import { logger } from './lib/logger';
import { prisma } from './lib/prisma';
import { createDeviceApp } from './routes/device';

const app = createApp({ registerLimit: env.REGISTER_RATE_LIMIT, apiLimit: env.API_RATE_LIMIT });
const server = app.listen(env.PORT, env.HOST, () =>
  logger.info({ host: env.HOST, port: env.PORT, singleUser: env.SINGLE_USER_MODE }, 'LIFEOS API listening'),
);

// Optional iPhone Shortcut receiver on your Wi-Fi (only POST /device/health, token required).
const deviceServer = env.DEVICE_SYNC_PORT
  ? createDeviceApp().listen(env.DEVICE_SYNC_PORT, '0.0.0.0', () => logger.info({ port: env.DEVICE_SYNC_PORT }, 'device receiver listening'))
  : null;

async function shutdown(signal: string) {
  logger.info({ signal }, 'shutting down');
  server.close();
  deviceServer?.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
