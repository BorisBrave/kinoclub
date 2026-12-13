import { pathToFileURL } from 'node:url';

export async function checkDatabase(env, fetchRequest = fetch) {
  const key = env.SUPABASE_PUBLISHABLE_KEY?.trim();
  let url;
  try {
    url = new URL(env.SUPABASE_URL);
  } catch {
    throw new Error('Configure SUPABASE_URL before enabling the database check.');
  }
  if (url.protocol !== 'https:' || !/^[a-z0-9-]+\.supabase\.co$/.test(url.hostname)
      || url.username || url.password || url.port || url.search || url.hash
      || url.pathname !== '/') {
    throw new Error('SUPABASE_URL must be the HTTPS origin of the hosted Supabase project.');
  }
  if (!key) throw new Error('Configure SUPABASE_PUBLISHABLE_KEY before enabling the database check.');
  if (key.startsWith('sb_secret_')) throw new Error('Use a publishable key, not a secret key.');
  // Support the legacy public anon key, but reject privileged JWTs.
  if (!key.startsWith('sb_publishable_')) {
    let role;
    try { role = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role; } catch { /* Invalid key. */ }
    if (role !== 'anon') throw new Error('Use a publishable key or legacy anon key.');
  }

  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetchRequest(new URL('/rest/v1/rpc/kinoclub_healthcheck', url), {
        method: 'POST',
        headers: { apikey: key, 'Content-Type': 'application/json' },
        body: '{}',
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      // Do not log response bodies or network exceptions: they may contain credentials or data.
      if (!response.ok) {
        const status = response.status;
        await response.body?.cancel();
        lastError = new Error(`Database check failed (HTTP ${status}).`);
        if (status < 500 && status !== 429) break;
      } else {
        if (await response.json() !== true) {
          throw new Error('Unexpected health response.');
        }
        return;
      }
    } catch {
      lastError = new Error('Database check failed: timeout, connection or response error.');
    }
  }
  throw lastError;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await checkDatabase(process.env);
    console.log('Database connection OK. No club data was read or changed.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
