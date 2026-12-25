// Entry for Vercel (services mode). Vercel runs this Express app as one function and sends it the
// original /api/... paths. No app.listen() here: Vercel owns the server. The optional iPhone receiver
// on DEVICE_SYNC_PORT is a laptop-only feature and is not started.
import { env } from './env';
import { createApp } from './app';

// A public deployment must never run in no-login laptop mode: that mode trusts every request.
if (env.SINGLE_USER_MODE) {
  throw new Error('SINGLE_USER_MODE must be false on Vercel. Set SINGLE_USER_MODE=false and sign in with an account.');
}

export default createApp({ registerLimit: env.REGISTER_RATE_LIMIT, apiLimit: env.API_RATE_LIMIT });
