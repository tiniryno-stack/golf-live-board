// 042 Skins: the engine reproduces SPEC §1's example to the dollar, a split last hole, an unsettled hole with two
// tee times, and a real snapshot (net off the low man, gross when set).
import test from 'node:test';
import assert from 'node:assert/strict';
import { run, fromSnap, standings, settleUp, skSettings, isSkins, skinCount } from '../js/skins.js';
import { compute } from '../js/scoring.js';
import { makeEvent } from './helpers.mjs';

const HOLES = Array.from({ length: 18 }, (_, i) => ({ n: i + 1, par: 4, si: i + 1 }));
const ORDER = Array.from({ length: 18 }, (_, i) => i + 1);
const grid = (ids, rows) => Object.fromEntries(ids.map((id, j) => [id, Array.from({ length: 18 }, (_, i) => (rows[i] ? rows[i][j] : null))]));
const IDS = ['A', 'S', 'M', 'C'];

test('042 skins: SPEC §1 thru 5, to the dollar', () => {
  const R = run({ ids: IDS, holes: HOLES, order: ORDER, stake: 1, score: grid(IDS, [[5, 5, 6, 6], [4, 5, 4, 5], [3, 4, 4, 4], [5, 4, 5, 6], [4, 4, 5, 5]]) });
  const P = R.pos;
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((k) => P[k].pot), [4, 8, 12, 4, 4, 8]);
  assert.equal(P[1].carried, true); assert.equal(P[2].carried, true); assert.equal(P[5].carried, true);
  assert.equal(P[3].winner, 'A'); assert.deepEqual(P[3].delta, { A: 9, S: -3, M: -3, C: -3 });
  assert.equal(P[4].winner, 'S'); assert.deepEqual(P[4].delta, { A: -1, S: 3, M: -1, C: -1 });
  assert.deepEqual(P[3].items.A.map((i) => [i.other, i.amount]), [['S', 3], ['M', 3], ['C', 3]]);
  assert.equal(P[6].carryIn, 1); assert.equal(P[6].each, 2); assert.equal(P[6].settled, false);
  assert.equal(R.thru, 5); assert.equal(R.carry, 1);
  assert.deepEqual(R.result, { A: 8, S: 0, M: -4, C: -4 });
  assert.deepEqual(R.skins, { A: 3, S: 1, M: 0, C: 0 });
  assert.deepEqual(settleUp(R.result), [{ from: 'M', to: 'A', amount: 4 }, { from: 'C', to: 'A', amount: 4 }]);
  assert.deepEqual(standings(R).map((r) => [r.id, r.rank]), [['A', 1], ['S', 2], ['M', 3], ['C', 3]]);
  assert.equal(skinCount(3), '3 skins'); assert.equal(skinCount(1), '1 skin'); assert.equal(skinCount(0), '–'); assert.equal(skinCount(1.5), '1½ skins');
});

test('042 skins: a tied last hole is split; everyone tied = nothing moves; riding skins void', () => {
  const rows = Array.from({ length: 17 }, () => [4, 4, 4, 4]); // 17 carries: hole 18 is worth 18 skins
  const R = run({ ids: IDS, holes: HOLES, order: ORDER, stake: 1, score: grid(IDS, [...rows, [3, 3, 5, 5]]) });
  const P = R.pos[18];
  assert.equal(P.worth, 18); assert.deepEqual(P.split, ['A', 'S']);
  // M and C each pay $18 ÷ 2 = $9 to A and to S
  assert.deepEqual(R.result, { A: 18, S: 18, M: -18, C: -18 });
  const all = run({ ids: IDS, holes: HOLES, order: ORDER, stake: 1, score: grid(IDS, [...rows, [4, 4, 4, 4]]) });
  assert.deepEqual(all.result, { A: 0, S: 0, M: 0, C: 0 });
  // three tied out of four, $1, one skin: Chuck pays 33c to each
  const three = run({ ids: IDS, holes: HOLES, order: ORDER, stake: 1, score: grid(IDS, [...Array.from({ length: 17 }, () => [3, 4, 4, 4]), [4, 4, 4, 5]]) });
  assert.deepEqual(three.pos[18].delta, { A: 0.33, S: 0.33, M: 0.33, C: -0.99 });
  // finalized early: hole 1 tied, nothing else played → the carry moves nothing
  const early = run({ ids: IDS, holes: HOLES, order: ORDER, stake: 5, score: grid(IDS, [[4, 4, 5, 5]]) });
  assert.deepEqual(early.result, { A: 0, S: 0, M: 0, C: 0 }); assert.equal(early.carry, 1); assert.equal(early.pos[2].pot, 40);
});

test('042 skins: two tee times, a hole waits for both; "$4+" while it waits', () => {
  const ids = ['A', 'S', 'M', 'C', 'E', 'F', 'G', 'H'];
  const sc = grid(ids, [[4, 5, 5, 5, 5, 5, 5, 5], [4, 4, 5, 5, null, null, null, null], [5, 4, 5, 5, null, null, null, null]]);
  const R = run({ ids, holes: HOLES, order: ORDER, stake: 1, score: sc });
  assert.equal(R.thru, 1); assert.equal(R.pos[1].winner, 'A'); assert.equal(R.result.A, 7);
  assert.equal(R.pos[2].complete, false); assert.equal(R.pos[2].settled, false); assert.equal(R.pos[2].worth, 1);
  assert.equal(R.pos[3].carryIn, null); assert.equal(R.pos[3].worth, null); assert.equal(R.pos[3].atLeast, 0);
  // the second group finishes 2 tied with A and S → 3 is worth 2 skins and settles
  sc.E[1] = 4; sc.F[1] = 5; sc.G[1] = 5; sc.H[1] = 5;
  for (const id of ['E', 'F', 'G', 'H']) sc[id][2] = 6;
  const R2 = run({ ids, holes: HOLES, order: ORDER, stake: 1, score: sc });
  assert.equal(R2.pos[2].carried, true); assert.equal(R2.pos[3].worth, 2); assert.equal(R2.pos[3].winner, 'S');
  assert.equal(R2.result.S, 13); // −1 on hole 1, +14 on 3 assert.equal(R2.thru, 3);
});

test('042 skins: from a snapshot (net off the low man; gross when set); every other round untouched', () => {
  const ev = makeEvent({ game: 'none', solo: false, rotationMode: 'fixed', handicapMode: 'offLow', allowancePct: 100, skins: { stake: 2, net: true } });
  ev.roster.players = ev.roster.players.slice(0, 4).map((p) => ({ ...p, groupId: 'g1', teamId: null }));
  ev.roster.teams = [];
  ev.roster.players[1].strokes = 18; // a2 gets a stroke on every hole
  const scores = ['a1', 'a2', 'b1', 'b2'].map((pid, i) => ({ player_id: pid, hole: 1, strokes: [4, 5, 5, 6][i] }));
  const snap = compute(ev, scores);
  assert.equal(isSkins(snap), true);
  assert.deepEqual(skSettings(snap.settings), { stake: 2, net: true, off: [] });
  let R = fromSnap(snap);
  assert.equal(R.pos[1].carried, true, 'a1 4 and a2 5 − 1 = 4 tie, net');
  snap.settings = { ...snap.settings, skins: { stake: 2, net: false } };
  R = fromSnap(snap);
  assert.equal(R.pos[1].winner, 'a1'); assert.equal(R.result.a1, 6);
  assert.equal(isSkins(compute(makeEvent({}), [])), false);
  assert.deepEqual(skSettings({ skins: { stake: 7, off: [3, '1', 2, 2, 40] } }), { stake: 1, net: true, off: [1, 2, 3] });
});

test('042 skins: holes that don’t count (a 3-hole warm-up), set after they were played', () => {
  // SPEC §1's scores with holes 1–3 off: hole 4 Sean takes 1 skin, hole 5 ties and carries into 6
  const sc = grid(IDS, [[5, 5, 6, 6], [4, 5, 4, 5], [3, 4, 4, 4], [5, 4, 5, 6], [4, 4, 5, 5]]);
  const R = run({ ids: IDS, holes: HOLES, order: ORDER, stake: 1, score: sc, off: [1, 2, 3] });
  assert.deepEqual([1, 2, 3].map((k) => [R.pos[k].off, R.pos[k].settled, R.pos[k].pot]), [[true, false, null], [true, false, null], [true, false, null]]);
  assert.equal(R.pos[4].carryIn, 0); assert.equal(R.pos[4].winner, 'S'); assert.equal(R.pos[4].pot, 4);
  assert.deepEqual(R.result, { A: -1, S: 3, M: -1, C: -1 });
  assert.equal(R.thru, 5); assert.equal(R.carry, 1); assert.equal(R.pos[6].pot, 8);
  // only the warm-up played so far: nothing moves, the next hole is 4 and worth one skin
  const W = run({ ids: IDS, holes: HOLES, order: ORDER, stake: 1, score: grid(IDS, [[4, 4, 4, 4], [5, 4, 5, 5], [4, 4, 4, 4]]), off: [1, 2, 3] });
  assert.deepEqual(W.result, { A: 0, S: 0, M: 0, C: 0 }); assert.equal(W.next, 4); assert.equal(W.pos[4].pot, 4); assert.equal(W.carry, 0);
  // a hole off in the middle: the carry passes straight through it
  const M = run({ ids: IDS, holes: HOLES, order: ORDER, stake: 1, score: grid(IDS, [[4, 4, 5, 5], [3, 5, 5, 5], [3, 4, 4, 4]]), off: [2] });
  assert.equal(M.pos[3].carryIn, 1); assert.equal(M.pos[3].winner, 'A'); assert.equal(M.result.A, 6);
  // the last hole off: 17 is the last that counts (a tie there is split)
  const T = run({ ids: IDS, holes: HOLES, order: ORDER, stake: 1, score: grid(IDS, Array.from({ length: 18 }, (_, i) => (i === 16 ? [3, 3, 5, 5] : [3, 4, 4, 4]))), off: [18] });
  assert.deepEqual(T.pos[17].split, ['A', 'S']); assert.equal(T.done, true);
});
