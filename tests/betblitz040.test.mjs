// 040 Bet Blitz: the engine reproduces docs/design/features/040-house-money/model/mock.mjs to the cent
// (lines, every payment, stacks), the call-out example, short stacks, rebuys, a broke player and who pays whom.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run, pairsAt, settleUp, lineWin, myStake, money, fmtLine, betWindow, fromSnap, standings } from '../js/betblitz.js';
import { compute } from '../js/scoring.js';
import { makeEvent } from './helpers.mjs';

// mock.mjs's golfers: Andrew ~11 over, Sean ~20, Mike ~27, Chuck ~36 (levels, spreads, strokes off the low man).
const PLAYERS = [
  { id: 'A', m: 0.6, sd: 0.85, strokes: 0 }, { id: 'S', m: 1.1, sd: 0.95, strokes: 9 },
  { id: 'M', m: 1.5, sd: 1.05, strokes: 16 }, { id: 'C', m: 2.0, sd: 1.15, strokes: 25 },
];
// Holes 1–3 as in the mock (par 4, stroke index 11 / 7 / 14); the rest are filler (12 is par 4 SI 16 for the call-out).
const SI = [11, 7, 14, 1, 2, 3, 4, 5, 6, 8, 9, 16, 10, 12, 13, 15, 17, 18];
const HOLES = SI.map((si, i) => ({ n: i + 1, par: 4, si }));
const IDS = ['A', 'S', 'M', 'C'];
const ORDER = Array.from({ length: 18 }, (_, i) => i + 1);
const grossOf = (rows) => Object.fromEntries(['A', 'S', 'M', 'C'].map((id, j) => [id, Array.from({ length: 18 }, (_, i) => (rows[i] ? rows[i][j] : null))]));
const bets = (hole, list) => list.map(([pid, on]) => ({ pid, hole, kind: 'bet', on, at: `t${hole}` }));
const ACTS = [
  ...bets(2, [['M', 'A'], ['C', 'S'], ['A', 'C'], ['S', 'C']]),
  ...bets(3, [['S', 'A'], ['C', 'M'], ['A', 'S'], ['M', 'C']]),
];

test('040 engine: mock.mjs holes 1–3 to the cent', () => {
  const R = run({ players: PLAYERS, holes: HOLES, order: ORDER, gross: grossOf([[4, 5, 6, 6], [3, 5, 5, 7], [4, 5, 4, 6]]), acts: ACTS, buyIn: 20 });
  const P2 = R.pos[2], P3 = R.pos[3];
  assert.equal(R.pos[1].warmup, true);
  assert.deepEqual(R.pos[1].items.A, [], 'the warm-up counts for nothing');
  assert.deepEqual(P2.pairs, [['A', 'S'], ['M', 'C']]);
  assert.deepEqual(P2.line, { A: 190, S: -190, M: 185, C: -185 });
  assert.deepEqual(P2.delta, { A: 1.9, S: -4.8, M: 5.75, C: -2.85 });
  assert.deepEqual(P2.stackAfter, { A: 21.9, S: 15.2, M: 25.75, C: 17.15 });
  assert.deepEqual(P3.pairs, [['A', 'M'], ['S', 'C']]);
  assert.deepEqual(P3.line, { A: 110, M: -110, S: 120, C: -120 });
  assert.deepEqual(P3.delta, { A: -1.91, S: -1, M: 2, C: 0.91 });
  assert.deepEqual(R.stack, { A: 19.99, S: 14.2, M: 27.75, C: 18.06 });
  assert.equal(Object.values(R.stack).reduce((a, b) => a + b, 0).toFixed(2), '80.00');
  // every item names the other player, so the screens can draw a coin
  assert.deepEqual(P2.items.A.map((i) => [i.kind, i.other, i.amount]), [['matchup', 'S', 1.9], ['bet', 'M', -1], ['against', 'C', 1]]);
  assert.deepEqual(P2.items.S.map((i) => [i.kind, i.other, i.amount]), [['matchup', 'A', -1.9], ['bet', 'M', -1], ['against', 'M', -1.9]]);
  assert.deepEqual(P3.items.A.map((i) => [i.kind, i.other, i.amount, !!i.back]), [['matchup', 'M', -1, false], ['bet', 'C', 0, true], ['against', 'C', -0.91, false]]);
  // the match line on hole 3 (Andrew +110 v Mike, Sean backed Andrew, Chuck backed Mike): win $2.10 · risk $1.91
  const s3 = myStake(R, 3, 'A');
  assert.deepEqual([s3.opp, s3.line, s3.win, s3.risk], ['M', 110, 2.1, 1.91]);
  assert.equal(money(0.53), '53c'); assert.equal(money(1.9), '$1.90'); assert.equal(money(-1, { signed: true }), '−$1'); assert.equal(fmtLine(-190), '−190');
  assert.equal(lineWin(-190), 0.53); assert.equal(lineWin(185), 1.85);
  assert.equal(betWindow(R, 4), 'closed'); assert.equal(betWindow(R, 5), 'open'); assert.equal(betWindow(R, 6), 'soon');
  assert.deepEqual(standings(R).map((r) => r.id), ['M', 'A', 'C', 'S']);
});

test('040 engine: the end, who pays whom (mock.mjs)', () => {
  assert.deepEqual(settleUp({ A: 12.4, S: 2.6, M: -0.6, C: -14.4 }), [
    { from: 'C', to: 'A', amount: 12.4 }, { from: 'C', to: 'S', amount: 2 }, { from: 'M', to: 'S', amount: 0.6 },
  ]);
});

test('040 engine: the call-out (back nine, alone last, $5+ behind) doubles the line, capped', () => {
  // Andrew wins holes 2–10 with Chuck losing: Chuck alone last, Andrew alone first well before hole 12.
  const rows = [[4, 5, 6, 6]];
  for (let h = 2; h <= 11; h++) rows.push([3, 6, 7, 9]);
  rows.push([5, 5, 6, 5]); // hole 12: Chuck beats Andrew
  const acts = [{ pid: 'C', hole: 12, kind: 'callout', at: 'x' }];
  const R = run({ players: PLAYERS, holes: HOLES, order: ORDER, gross: grossOf(rows), acts, buyIn: 20 });
  const P = R.pos[12];
  assert.ok(P.callable, 'Chuck may call out the leader');
  assert.equal(P.callable.caller, 'C'); assert.equal(P.callable.leader, 'A');
  assert.ok(P.callout.line > 0 && P.callout.win === Math.min(5, Math.round(2 * P.callout.line) / 100));
  const it = P.items.C.find((i) => i.kind === 'callout');
  assert.equal(it.other, 'A'); assert.equal(it.amount, P.callout.win);
  assert.equal(R.inFor.C, 21, 'the call-out dollar is new money');
  assert.equal(R.pos[9].callable, null, 'never on the front nine');
});

test('040 engine: short stacks, rebuy, broke, no bets on a void matchup; fromSnap reads a round', () => {
  // Sean loses everything quickly at $10 (stakes 50c), then buys back in.
  const rows = [[4, 5, 6, 6]];
  for (let h = 2; h <= 18; h++) rows.push([3, 9, 3, 3]);
  // everyone else bets on whoever plays Sean; Sean backs the other matchup's first player
  const acts = [];
  for (let h = 2; h <= 18; h++) {
    const pr = pairsAt(h).map(([i, j]) => [IDS[i], IDS[j]]), sp = pr.find((m) => m.includes('S')), op = pr.find((m) => !m.includes('S'));
    for (const x of IDS) acts.push({ pid: x, hole: h, kind: 'bet', on: sp.includes(x) ? op[0] : sp.find((y) => y !== 'S'), at: '1' });
  }
  const R = run({ players: PLAYERS, holes: HOLES, order: ORDER, gross: grossOf(rows), acts, buyIn: 10 });
  assert.ok(R.out.S, 'Sean is out of money');
  assert.ok(R.stack.S === 0);
  const total = Object.values(R.stack).reduce((a, b) => a + b, 0);
  assert.equal(total.toFixed(2), '40.00', 'short stacks never create money');
  const broke = R.pos.findIndex((P, k) => k && P.voids?.has('S'));
  assert.ok(broke > 2);
  assert.ok(R.pos[broke].items.S.every((i) => i.amount === 0 && i.void));
  const R2 = run({ players: PLAYERS, holes: HOLES, order: ORDER, gross: grossOf(rows), acts: [...acts, { pid: 'S', hole: broke, kind: 'rebuy', at: 'x' }], buyIn: 10 });
  assert.equal(R2.inFor.S, 20); assert.equal(R2.rebuys.S, 1);
  assert.ok(Math.abs(Object.values(R2.result).reduce((a, b) => a + b, 0)) < 0.005, 'results add up to zero');

  const ev = makeEvent({ game: 'none', handicapMode: 'offLow', betblitz: { buyIn: 20, betsShown: 'before' } });
  ev.roster = { groups: [{ id: 'g1' }], teams: [], players: ['a', 's', 'm', 'c'].map((id, i) => ({ id, name: id, groupId: 'g1', strokes: [11, 20, 27, 36][i] })) };
  const snap = compute(ev, [{ player_id: 'a', hole: 1, strokes: 4 }, { player_id: 's', hole: 1, strokes: 5 }, { player_id: 'm', hole: 1, strokes: 6 }, { player_id: 'c', hole: 1, strokes: 6 }]);
  const F = fromSnap(snap, [{ player_id: 'm', hole: 2, kind: 'bet', on_player: 'a', updated_at: '1' }]);
  assert.equal(F.thru, 1);
  assert.deepEqual(F.pos[2].bets.m, { on: 'a' });
  assert.ok(F.pos[2].line.a > 0, 'the low man is the underdog where the others get strokes');
});
