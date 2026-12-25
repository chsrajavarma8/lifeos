// Build-time check of DATABASE_URL. Prints what is wrong without ever printing the password.
// Runs before Prisma on Vercel so a bad value gives a clear message in the build log.
const raw = process.env.DATABASE_URL;
const fail = (msg) => { console.error(`\n✖ DATABASE_URL problem: ${msg}\n  Fix it in Vercel → Settings → Environment Variables, then redeploy.\n`); process.exit(1); };

if (raw === undefined || raw === '') fail('it is not set for this environment (check Production vs Preview).');
const problems = [];
if (raw !== raw.trim()) problems.push('it starts or ends with a space or line break');
if (/^["']|["']$/.test(raw.trim())) problems.push('it is wrapped in quotes; remove them');
const v = raw.trim().replace(/^["']|["']$/g, '');
if (/^https?:\/\//i.test(v)) fail('it is a web address (https://…supabase.co). Use the Postgres connection string from Supabase → Connect → Session pooler.');
if (!/^postgres(ql)?:\/\//i.test(v)) fail('it must start with postgresql://');
if (/\s/.test(v)) problems.push('it contains a space or line break inside');
if (/[[\]]/.test(v)) problems.push('it still contains [ or ] (remove the brackets around the password)');
if (/YOUR-PASSWORD/i.test(v)) problems.push('the [YOUR-PASSWORD] placeholder was not replaced');

const rest = v.replace(/^postgres(ql)?:\/\//i, '');
const at = rest.lastIndexOf('@');
if (at < 0) fail('there is no @ between the user:password and the server address.');
const cred = rest.slice(0, at);
const hostPart = rest.slice(at + 1);
const atCount = (rest.match(/@/g) ?? []).length;
if (atCount > 1) problems.push(`it contains ${atCount} @ signs; the password must not contain @ (or encode it as %40)`);
const colon = cred.indexOf(':');
const user = colon < 0 ? cred : cred.slice(0, colon);
const pass = colon < 0 ? '' : cred.slice(colon + 1);
if (!pass) problems.push('no password after the user name');
const badInPass = [...new Set(pass.match(/[@#/?:%[\]\s]/g) ?? [])].filter((c) => !(c === '%' && /%[0-9A-Fa-f]{2}/.test(pass)));
if (badInPass.length) problems.push(`the password contains characters that must be encoded: ${badInPass.map((c) => JSON.stringify(c)).join(' ')}`);
const host = hostPart.split(/[/?]/)[0];
const [hostname, port] = host.split(':');
if (!/^[A-Za-z0-9.-]+$/.test(hostname ?? '')) problems.push(`the server name "${(hostname ?? '').replace(/[^A-Za-z0-9.-]/g, '?')}" has invalid characters (? marks them)`);

console.log(`DATABASE_URL: user=${user} password=${pass ? `${pass.length} characters (hidden)` : 'missing'} host=${hostname?.replace(/[^A-Za-z0-9.-]/g, '?')} port=${port ?? '(default 5432)'} database=${hostPart.split('/')[1]?.split('?')[0] || '(none)'}`);
if (/supabase\.co$/.test(hostname ?? '') && hostname?.startsWith('db.')) console.log('  Note: db.*.supabase.co is IPv6-only; Vercel needs the Session pooler host (*.pooler.supabase.com).');
if (problems.length) fail(problems.join('; '));
console.log('✔ DATABASE_URL looks valid.');
