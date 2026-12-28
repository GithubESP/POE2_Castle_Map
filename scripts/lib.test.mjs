import test from 'node:test';
import assert from 'node:assert/strict';
import { orient, factionStats, zoomAt } from '../lib.js';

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
