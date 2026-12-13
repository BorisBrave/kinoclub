import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDatabase } from '../scripts/supabase-health.mjs';

const config = { SUPABASE_URL: 'https://example-project.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' };

test('calls the database RPC with a public key and no personal data', async () => {
  let calls = 0;
  await checkDatabase(config, async (url, options) => {
    calls++;
    assert.equal(url.href, `${config.SUPABASE_URL}/rest/v1/rpc/kinoclub_healthcheck`);
    assert.equal(options.headers.apikey, config.SUPABASE_PUBLISHABLE_KEY);
    assert.equal(options.body, '{}');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal);
    return new Response('true');
  });
  assert.equal(calls, 1);
});

test('refuses missing settings, foreign URLs and privileged keys before sending', async () => {
  for (const change of [
    { SUPABASE_URL: '' }, { SUPABASE_PUBLISHABLE_KEY: '' },
    { SUPABASE_URL: 'http://example-project.supabase.co' },
    { SUPABASE_URL: 'https://example-project.supabase.co.attacker.test' },
    { SUPABASE_URL: 'https://user:password@example-project.supabase.co' },
    { SUPABASE_URL: `${config.SUPABASE_URL}/other` },
    { SUPABASE_PUBLISHABLE_KEY: 'sb_secret_do-not-send' },
    { SUPABASE_PUBLISHABLE_KEY: `x.${Buffer.from('{"role":"service_role"}').toString('base64url')}.x` },
  ]) {
    await assert.rejects(checkDatabase({ ...config, ...change }, () => { assert.fail('must not send'); }));
  }
});

test('retries transient errors and accepts the legacy anon key', async () => {
  let calls = 0;
  const key = `x.${Buffer.from('{"role":"anon"}').toString('base64url')}.x`;
  await checkDatabase({ ...config, SUPABASE_PUBLISHABLE_KEY: key }, async () => {
    calls++;
    if (calls === 1) throw new Error('private network details');
    return calls === 2 ? new Response('unavailable', { status: 503 }) : new Response('true');
  });
  assert.equal(calls, 3);
});

test('stops on rejected credentials and never includes response bodies in errors', async () => {
  let calls = 0;
  await assert.rejects(checkDatabase(config, async () => {
    calls++;
    return new Response('private response', { status: 401 });
  }), { message: 'Database check failed (HTTP 401).' });
  assert.equal(calls, 1);
});

test('fails after three attempts on paused project and invalid responses', async () => {
  for (const response of [() => new Response('', { status: 540 }), () => new Response('false'), () => new Response('<html>error</html>')]) {
    let calls = 0;
    await assert.rejects(checkDatabase(config, async () => { calls++; return response(); }));
    assert.equal(calls, 3);
  }
});
