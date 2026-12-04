// 041 Auto handicap: Andrew's five real rounds (read from the live database Dec 4) give 15.2, and 15 / 20 / 16 strokes
// at Twin Creeks / Firewheel Lakes / Bridlewood Blue (SPEC §3); the table's edges, the tee rules, no rating.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handicapOf, strokesFor, teeOf, table } from '../js/handicap.js';
import { personRounds } from '../js/locker.js';

const ME = 'eeae7a48-33fa-4052-ad0c-fc7623173fe6';
const TC = { par: [5, 4, 3, 4, 4, 5, 3, 4, 4, 4, 3, 4, 5, 4, 3, 5, 4, 4], si: [5, 9, 15, 1, 17, 11, 3, 7, 13, 18, 16, 6, 14, 10, 12, 4, 8, 2] };
const TC_TEES = [{ name: 'Gold', slope: 131, yards: 6840, rating: 73.2 }, { name: 'Blue', slope: 123, yards: 6288, rating: 70.5 }, { name: 'White', slope: 111, yards: 5651, rating: 67.3 }, { name: 'Red', slope: 107, yards: 4602, rating: 66.5 }];
const BLUE_TC = { name: 'Blue', slope: 123, yards: 6288, rating: 70.5 };
const BRIDLE = { name: 'Bridlewood Golf Course', par: [4, 5, 3, 4, 4, 5, 4, 3, 4, 4, 4, 3, 5, 4, 4, 5, 3, 4], strokeIndex: [3, 13, 15, 17, 5, 11, 1, 9, 7, 6, 8, 14, 2, 18, 10, 16, 12, 4],
  tee: { name: 'Blue', slope: 123, yards: 6557, rating: 71 },
  tees: [{ name: 'Black', slope: 130, yards: 7111, rating: 73.6 }, { name: 'Blue', slope: 123, yards: 6557, rating: 71 }, { name: 'White', slope: 117, yards: 6061, rating: 68.5 }, { name: 'Red', slope: 120, yards: 5278, rating: 70.7 }] };
const FIRE = { name: 'Firewheel Golf Park · Lakes', par: [4, 4, 3, 5, 4, 4, 4, 3, 5, 4, 3, 4, 5, 4, 3, 4, 5, 4], strokeIndex: [12, 10, 18, 4, 8, 6, 14, 16, 2, 5, 11, 7, 1, 9, 17, 15, 3, 13], tee: null,
  tees: [{ name: 'Gold', slope: 139, yards: 7134, rating: 75.5 }, { name: 'Blue', slope: 134, yards: 6680, rating: 73.6 }, { name: 'White', slope: 125, yards: 6141, rating: 70.7 }, { name: 'Red', slope: 126, yards: 5502, rating: 73.6 }] };
const twin = (tees) => ({ name: 'The Golf Club at Twin Creeks', par: TC.par, strokeIndex: TC.si, tee: BLUE_TC, ...(tees ? { tees } : {}) });

const ROUNDS = [
  ['V4T3M', '2026-10-16', twin(null), 'p1', [9, 4, 4, 5, 5, 7, 6, 6, 4, 5, 5, 4, 5, 5, 4, 7, 6, 6]],
  ['MDAX3', '2026-10-20', BRIDLE, 'p2', [8, 7, 6, 6, 5, 5, 5, 3, 5, 8, 5, 3, 7, 5, 5, 5, 5, 4]],
  ['BSZTH', '2026-10-31', twin(TC_TEES), 'p1', [6, 5, 4, 8, 5, 4, 5, 4, 6, 5, 4, 4, 7, 5, 4, 6, 6, 5]],
  ['AMTXQ', '2026-11-07', FIRE, 'p1', [6, 5, 3, 7, 6, 5, 6, 4, 6, 6, 4, 5, 10, 8, 3, 5, 5, 6]],
  ['R866T', '2026-11-20', twin(TC_TEES), 'p1', [6, 3, 4, 4, 4, 7, 4, 6, 6, 5, 3, 4, 6, 5, 4, 6, 5, 5]],
];
const rows = ROUNDS.map(([code, day, course, pid, strokes]) => ({
  event: { id: code, code, played_on: day, finalized_at: `${day}T23:00:00Z`, course: { ...course }, roster: { players: [{ id: pid, personId: ME, name: 'Andrew' }] }, settings: {} },
  scores: strokes.map((s, i) => ({ player_id: pid, hole: i + 1, strokes: s })),
}));

test('041 auto handicap: Andrew’s five real rounds → 15.2; 15 / 20 / 16 strokes today', () => {
  const rounds = personRounds(rows, ME, '2026-12-04');
  assert.equal(rounds.length, 5);
  const h = handicapOf(rounds);
  assert.equal(h.index, 15.2);
  assert.deepEqual([h.n, h.used, h.adjust, h.rough], [5, 1, 0, false]);
  assert.deepEqual(h.rounds.map((r) => r.gross), [97, 97, 93, 100, 87]);
  assert.deepEqual(h.rounds.map((r) => r.adjusted), [96, 95, 92, 98, 87]);
  assert.deepEqual(h.rounds.map((r) => r.diff), [23.4, 22.0, 19.8, 20.6, 15.2]);
  assert.equal(h.rounds[3].tee, 'Blue', 'Firewheel saved no tee: the nearest other round’s (rule 2b)');
  assert.deepEqual(h.rounds.map((r) => r.counted), [false, false, false, false, true]);
  assert.equal(strokesFor(h.index, twin(TC_TEES)), 15);
  assert.equal(strokesFor(h.index, { ...FIRE, tee: FIRE.tees[1] }), 20);
  assert.equal(strokesFor(h.index, BRIDLE), 16);
  // one or two rounds: still a number, marked rough
  const one = handicapOf(rounds.slice(-1));
  assert.deepEqual([one.index, one.rough, one.used, one.adjust], [13.2, true, 1, -2]);
  assert.equal(handicapOf([]), null);
});

test('041 auto handicap: the table’s edges, the tee rules, no rating', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 9, 12, 15, 17, 19, 20, 25].map(table),
    [[1, -2], [1, -2], [1, -2], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0], [4, 0], [5, 0], [6, 0], [7, 0], [8, 0], [8, 0]]);
  assert.equal(teeOf(FIRE).name, 'White', 'no tee, no hint: the rated tee nearest 6,300 yards');
  assert.equal(teeOf(FIRE, 'Gold').name, 'Gold');
  assert.equal(teeOf({ par: TC.par }), null);
  assert.equal(strokesFor(15.2, { par: TC.par }), 15, 'no rating: the index rounded');
  assert.equal(strokesFor(0.4, twin(TC_TEES)), 0, 'never a plus handicap');
  // no rating anywhere: rating = par, slope 113 → differential = adjusted − par
  const flat = { event: { code: 'X', course: { par: Array(18).fill(4) } }, strokes: Array(18).fill(5), par: Array(18).fill(4), day: '2026-11-01' };
  const h = handicapOf([flat, flat, flat]);
  assert.equal(h.rounds[0].diff, 18); assert.equal(h.index, 16);
  // 20 counted at most (the last 20), 8 lowest
  const many = handicapOf(Array.from({ length: 25 }, () => flat));
  assert.deepEqual([many.n, many.used, many.index], [20, 8, 18]);
});
