// Entry for Vercel (services mode). With SINGLE_USER_MODE=true and OWNER_KEY set, the site has no sign-in
// screen and is opened once per browser with /?key=OWNER_KEY. Vercel runs this Express app as one function and sends it the
// original /api/... paths. No app.listen() here: Vercel owns the server. The optional iPhone receiver
// on DEVICE_SYNC_PORT is a laptop-only feature and is not started.
import { env } from './env';
import { createApp } from './app';

// No-login mode on a public site is allowed only behind the private link (OWNER_KEY).
if (env.SINGLE_USER_MODE && !env.OWNER_KEY) {
  throw new Error('SINGLE_USER_MODE on Vercel needs OWNER_KEY (the private-link key). Set OWNER_KEY, or SINGLE_USER_MODE=false to use accounts.');
}

export default createApp({ registerLimit: env.REGISTER_RATE_LIMIT, apiLimit: env.API_RATE_LIMIT });
