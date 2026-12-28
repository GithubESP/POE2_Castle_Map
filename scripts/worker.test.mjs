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
