import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { castleTitle } from '../names.js';
import assert from 'node:assert/strict';
import { orient, factionStats, zoomAt, recentCaptures, attackArrows } from '../lib.js';

const none = { flipX: false, flipY: false, rotateDeg: 0 };
const close = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a} != ${b}`));

test('orient', () => {
  close(orient(3, 4, none), [3, 4]);
  close(orient(3, 4, { ...none, flipY: true }), [3, -4]);
  close(orient(1, 0, { ...none, rotateDeg: 90 }), [0, 1]);
});
test('faction stats', () => {
  assert.deepEqual(factionStats([
    { faction: 'Karui', commanders: 5 }, { faction: 'Karui', commanders: 0 },
    { faction: 'New', commanders: 1 }, { faction: null, commanders: 0 }]), [
    { faction: 'Karui', castles: 2, share: 0.5, commanders: 5 },
    { faction: 'New', castles: 1, share: 0.25, commanders: 1 },
    { faction: '未佔領', castles: 1, share: 0.25, commanders: 0 }]);
});
test('zoomAt keeps anchor and does not mutate', () => {
  const v = Object.freeze({ x: 0, y: 0, w: 10, h: 10 });
  assert.deepEqual(zoomAt(v, 2, 10, 0), { x: 5, y: 0, w: 5, h: 5 });
});
test('recent captures: newest first, limited, previous owner from history', () => {
  const castle = (index, captured, account = 'n#1') => ({ index, captured, account, faction: 'Karui' });
  const history = [{ index: 2, captured: '2026-01-02T00:00:00Z', from: { faction: 'Ezomyte', account: 'o#2' } }];
  const got = recentCaptures([castle(1, '2026-01-01T00:00:00Z'), castle(2, '2026-01-02T00:00:00Z'),
    castle(3, '2026-01-03T00:00:00Z'), castle(4, null), castle(5, '2026-01-04T00:00:00Z', null)], history, 2);
  assert.deepEqual(got.map(r => [r.index, r.from?.account ?? null]), [[3, null], [2, 'o#2']]);
});
test('attack arrows come from adjacent hostile castles only', () => {
  const k = (index, faction, extra = {}) => ({ index, faction, account: 'a#1', adjacent_castle_indices: [], flags: {}, ...extra });
  const castles = [
    k(0, 'Karui', { flags: { UnderAttack: true }, adjacent_castle_indices: [1, 2, 3, 4, 9] }),
    k(1, 'Ezomyte'), k(2, 'Karui'), k(3, null, { account: null }),
    k(4, 'Maraketh', { flags: { Destroyed: true } }),
    k(5, 'Ezomyte', { adjacent_castle_indices: [0] }),
  ];
  assert.deepEqual(attackArrows(castles), [{ from: 1, to: 0, faction: 'Ezomyte' }]);
});
test('defections appear as their own events next to the original capture', () => {
  const owner = (faction, account = 'p#1') => ({ faction, account });
  const now = { index: 1, account: 'p#1', faction: 'Ezomyte', captured: '2026-01-02T00:00:00Z' };
  const history = [
    { index: 1, captured: now.captured, from: owner('Maraketh', 'o#2'), to: owner('Karui') },
    { index: 1, captured: now.captured, at: '2026-01-05T00:00:00Z', from: owner('Karui'), to: owner('Ezomyte') },
  ];
  const got = recentCaptures([now], history, 10);
  assert.deepEqual(got.map(r => [r.defected, r.captured, r.faction, r.from.faction, r.from.account]), [
    [true, '2026-01-05T00:00:00Z', 'Ezomyte', 'Karui', 'p#1'],
    [false, now.captured, 'Karui', 'Maraketh', 'o#2'],
  ]);
});
test('a defection that also changes the capture time is listed once', () => {
  const now = { index: 1, account: 'p#1', faction: 'Ezomyte', captured: '2026-01-05T00:00:00Z' };
  const history = [{ index: 1, captured: now.captured, at: now.captured,
    from: { faction: 'Karui', account: 'p#1' }, to: { faction: 'Ezomyte', account: 'p#1' } }];
  assert.deepEqual(recentCaptures([now], history, 10).map(r => r.defected), [true]);
});
test('every module app.js imports is deployed', async () => {
  const read = p => readFile(new URL(p, import.meta.url), 'utf8');
  const deployed = (await read('../.github/workflows/update.yml')).match(/cp -r (.*) _site\//)[1].split(' ');
  const imported = [...(await read('../app.js')).matchAll(/from '\.\/([^']+)'/g)].map(m => m[1]);
  assert.ok(imported.includes('names.js'));
  for (const file of imported) assert.ok(deployed.includes(file), file);
});
test('castle names', () => {
  assert.equal(castleTitle(5), '5 巨狼 據點');
  assert.equal(castleTitle(100), '100');
});
test('attack arrow falls back to the nearest enemy when no neighbor is hostile', () => {
  const k = (index, faction, block_x, extra = {}) => ({
    index, faction, block_x, block_y: 0, flags: {}, adjacent_castle_indices: [], ...extra });
  const target = k(0, 'Karui', 0, { flags: { UnderAttack: true }, adjacent_castle_indices: [1] });
  const castles = [
    target, k(1, 'Karui', 1), k(2, null, 2), k(3, 'Ezomyte', 3, { flags: { Destroyed: true } }),
    k(4, 'Ezomyte', 9), k(5, 'Maraketh', -4),
  ];
  assert.deepEqual(attackArrows(castles), [{ from: 5, to: 0, faction: 'Maraketh' }]);
  assert.deepEqual(attackArrows([target, k(1, 'Karui', 1)]), []);
});
