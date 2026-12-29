import test from 'node:test';
import assert from 'node:assert/strict';
import { validate, diff, changed } from './update.mjs';

const c = (o) => ({ index: 0, block_x: 1, block_y: 2, captured: 't1', faction: 'Karui',
  account: 'a#1', adjacent_castle_indices: [], ...o });
const wrap = (data) => ({ meta: { last_update: 'x' }, data });

test('rejects bad payloads', () => {
  for (const bad of [null, '<html>', {}, wrap([]), wrap([c({ block_x: null })]),
    wrap([c({ adjacent_castle_indices: undefined })])])
    assert.throws(() => validate(bad));
});
test('accepts unowned castle', () => {
  assert.ok(validate(wrap([c({ account: null, faction: null })])));
});
test('first run records nothing', () => assert.deepEqual(diff(null, [c()]), []));
test('unchanged records nothing', () => assert.deepEqual(diff([c()], [c({ commanders: 9 })]), []));
test('owner change', () => {
  assert.deepEqual(diff([c()], [c({ captured: 't2', faction: 'Ezomyte', account: 'b#2' })]),
    [{ index: 0, captured: 't2', from: { faction: 'Karui', account: 'a#1' },
       to: { faction: 'Ezomyte', account: 'b#2' } }]);
});
test('same owner recapture between polls', () => {
  assert.equal(diff([c()], [c({ captured: 't2' })]).length, 1);
});
test('rejects missing owner fields so history is not polluted', () => {
  for (const key of ['faction', 'account', 'captured'])
    assert.throws(() => validate(wrap([c({ [key]: undefined })])), key);
});
test('only castle changes count, not the API timestamp', () => {
  const data = [{ index: 1, faction: 'Karui', account: 'a', captured: 'x' }];
  assert.equal(changed(null, { data }), true);
  assert.equal(changed({ meta: { last_update: '1' }, data }, { meta: { last_update: '2' }, data: structuredClone(data) }), false);
  assert.equal(changed({ data }, { data: [{ ...data[0], flags: ['UnderAttack'] }] }), true);
});
test('defection without a new capture time is stamped with the detection time', () => {
  assert.equal(diff([c()], [c({ faction: 'Ezomyte' })], '2026-01-05T00:00:00Z')[0].at, '2026-01-05T00:00:00Z');
  assert.equal(diff([c()], [c({ faction: 'Ezomyte', captured: 't2' })], 'seen')[0].at, 't2');
  assert.equal('at' in diff([c()], [c({ captured: 't2', account: 'b#2' })], 'seen')[0], false);
});
