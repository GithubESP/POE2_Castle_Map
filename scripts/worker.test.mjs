import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/worker.js';

const call = async (upstream, method = 'GET') => {
  globalThis.fetch = upstream;
  return worker.fetch(new Request('https://w.example/', { method }));
};
const ORIGIN = 'https://githubesp.github.io';

test('relays the API body with CORS header', async () => {
  const res = await call(async () => new Response('{"data":[]}'));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN);
  assert.equal(await res.text(), '{"data":[]}');
});
test('upstream failure is a readable 502', async () => {
  for (const upstream of [async () => new Response('no', { status: 403 }), async () => { throw new Error('net'); }]) {
    const res = await call(upstream);
    assert.equal(res.status, 502);
    assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN);
  }
});
test('only GET', async () => {
  assert.equal((await call(async () => new Response('{}'), 'POST')).status, 405);
});
test('cron dispatches the update workflow with the secret token', async () => {
  let sent;
  globalThis.fetch = async (url, init) => { sent = { url, init }; return new Response(null, { status: 204 }); };
  await worker.scheduled({}, { GITHUB_TOKEN: 't0k' });
  assert.match(sent.url, /repos\/GithubESP\/POE2_Castle_Map\/actions\/workflows\/update\.yml\/dispatches$/);
  assert.equal(sent.init.method, 'POST');
  assert.equal(sent.init.headers.authorization, 'Bearer t0k');
  assert.ok(sent.init.headers['user-agent']);
  assert.deepEqual(JSON.parse(sent.init.body), { ref: 'main' });
});
test('cron failure is visible in Worker logs', async () => {
  globalThis.fetch = async () => new Response('bad credentials', { status: 401 });
  await assert.rejects(worker.scheduled({}, { GITHUB_TOKEN: 'x' }), /401/);
  await assert.rejects(worker.scheduled({}, {}), /GITHUB_TOKEN/);
});
