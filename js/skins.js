// skins.js — PURE. Feature 042 "Skins": everyone puts up the stake on every hole; low score alone takes the hole
// plus every skin carried into it; a tie for low carries. Money only moves player to player and is derived from
// scores + settings on every phone (nothing stored). Built on Bet Blitz's money helpers.
//
//   run({ ids, holes, order, score, stake }) → the whole round, position by position (see `run`)
//   fromSnap(snap) → run() fed from a scoring.compute() snapshot (net = p.net, gross = p.gross)
//
// Positions are play-order positions (1 = the first hole played). A position settles when every player has a score
// on it and every earlier position has settled; only then is its worth known and its money counted.

import { r2, settleUp, money, dollars } from './betblitz.js';

export const STAKES = [1, 2, 5];
export const DEFAULT = { stake: 1, net: true };
export const MIN = 2, MAX = 8;

/** The game's settings with defaults (absent on every other round). */
export function skSettings(settings) {
  const s = settings?.skins || {};
  // off = real hole numbers that don't count (a warm-up), set by the organizer any time; the round recounts
  const off = Array.isArray(s.off) ? [...new Set(s.off.map(Number).filter((h) => h >= 1 && h <= 18))].sort((a, b) => a - b) : [];
  return { stake: STAKES.includes(Number(s.stake)) ? Number(s.stake) : DEFAULT.stake, net: s.net !== false, off };
}
export const isSkins = (snap) => {
  const n = (snap?.players || []).length;
  return !!snap?.settings?.skins && n >= MIN && n <= MAX;
};

/**
 * The whole round.
 *   ids:   player ids (2–8)
 *   holes: 18 × { n, par } (index = hole − 1)
 *   order: real hole numbers in play order (18)
 *   score: { id: [18 × strokes | null] } (index = hole − 1), already net or gross
 *   stake: $ each player puts up on every hole
 * Returns { ids, n, stake, pos: [null, P…], result: { id: $ }, skins: { id: count }, thru, next, carry }.
 *   P = { pos, hole, par, complete, settled, carryIn (null while an earlier hole is unsettled), atLeast (carries known
 *         so far), worth, pot, each, tied, winner, carried, split, last, items: { id: [{ kind, other, amount }] },
 *         delta: { id }, resultAfter: { id } }
 */
export function run({ ids, holes, order, score, stake = 1, off = [] }) {
  const n = ids.length, L = order.length;
  const offSet = new Set((off || []).map(Number));
  const result = Object.fromEntries(ids.map((id) => [id, 0]));
  const skins = Object.fromEntries(ids.map((id) => [id, 0]));
  const pos = [null];
  let lastCounted = 0;
  for (let k = 1; k <= L; k++) if (!offSet.has(order[k - 1])) lastCounted = k;
  // chainOk = every earlier counted hole has settled; carry = skins riding into the next counted hole;
  // run0 = consecutive complete ties just before (for "$4+")
  let thru = 0, chainOk = true, carry = 0, run0 = 0;
  for (let k = 1; k <= L; k++) {
    const hole = order[k - 1], par = holes[hole - 1]?.par ?? null;
    const sc = ids.map((id) => score[id]?.[hole - 1] ?? null);
    const complete = sc.every((v) => v != null);
    const items = Object.fromEntries(ids.map((id) => [id, []]));
    const delta = Object.fromEntries(ids.map((id) => [id, 0]));
    const carryIn = chainOk ? carry : null;
    if (offSet.has(hole)) {
      // 042 (Dec 4): a hole that doesn't count (a warm-up): no skin, no carry; the carry passes through it.
      pos.push({ pos: k, hole, par, off: true, complete, settled: false, carryIn, atLeast: carryIn ?? run0, worth: null, pot: null, each: null,
        tied: [], winner: null, carried: false, split: null, last: false, items, delta, resultAfter: { ...result } });
      continue;
    }
    const worth = carryIn == null ? null : carryIn + 1;
    const settled = complete && chainOk;
    let tied = [], winner = null, carried = false, split = null;
    if (complete) {
      const low = Math.min(...sc);
      tied = ids.filter((_, i) => sc[i] === low);
    }
    if (settled) {
      const each = stake * worth;
      if (tied.length === 1) {
        winner = tied[0];
        for (const id of ids) {
          if (id === winner) continue;
          items[winner].push({ kind: 'skin', other: id, amount: each });
          items[id].push({ kind: 'skin', other: winner, amount: -each });
        }
        skins[winner] += worth;
      } else if (k === lastCounted) {
        split = tied;
        if (tied.length < n) {
          const share = r2(each / tied.length);
          for (const t of tied) {
            for (const id of ids) {
              if (tied.includes(id)) continue;
              items[t].push({ kind: 'split', other: id, amount: share });
              items[id].push({ kind: 'split', other: t, amount: -share });
            }
            skins[t] = r2(skins[t] + worth / tied.length);
          }
        }
      } else carried = true;
      for (const id of ids) {
        delta[id] = r2(items[id].reduce((s, i) => s + i.amount, 0));
        result[id] = r2(result[id] + delta[id]);
      }
      thru = k;
      carry = carried ? worth : 0;
    } else chainOk = false;
    const atLeast = carryIn != null ? carryIn : run0;
    pos.push({
      pos: k, hole, par, complete, settled, carryIn, atLeast, worth,
      pot: worth == null ? null : n * stake * worth, each: worth == null ? null : stake * worth,
      tied, winner, carried, split, last: k === lastCounted, items, delta, resultAfter: { ...result },
    });
    run0 = complete && tied.length > 1 ? (settled ? worth : run0 + 1) : 0;
  }
  // done = every counted hole has settled (the last one may be followed by holes that don't count)
  const done = lastCounted > 0 && chainOk && thru === lastCounted;
  let next = thru + 1;
  while (next <= L && pos[next].off) next++;
  next = Math.min(L, next);
  return { ids, n, stake, pos, result, skins, thru, next, done, off: [...offSet], carry: thru >= lastCounted ? 0 : pos[next].carryIn };
}

/** run() fed from a scoring.compute() snapshot. */
export function fromSnap(snap) {
  const sk = skSettings(snap.settings);
  const ids = snap.players.map((p) => p.id);
  const score = Object.fromEntries(snap.players.map((p) => [p.id, sk.net ? p.net : p.gross]));
  const order = snap.order || Array.from({ length: 18 }, (_, i) => i + 1);
  return { ...run({ ids, holes: snap.holes, order, score, stake: sk.stake, off: sk.off }), sk, order };
}

/** Rankings by money, best first: [{ id, result, skins, rank }]. */
export function standings(R) {
  const rows = R.ids.map((id) => ({ id, result: R.result[id], skins: R.skins[id] })).sort((a, b) => b.result - a.result || b.skins - a.skins);
  rows.forEach((r, i) => { r.rank = i && Math.abs(r.result - rows[i - 1].result) < 0.005 ? rows[i - 1].rank : i + 1; });
  return rows;
}

/** "3 skins", "1 skin", "½ skin", "–". */
export function skinCount(x) {
  if (!x) return '–';
  const w = Math.floor(x + 1e-9), f = x - w;
  const frac = f > 0.01 ? (Math.abs(f - 0.5) < 0.01 ? '½' : Math.abs(f - 1 / 3) < 0.01 ? '⅓' : Math.abs(f - 2 / 3) < 0.01 ? '⅔' : Math.abs(f - 0.25) < 0.01 ? '¼' : f.toFixed(1).slice(1)) : '';
  const t = `${w || frac ? (w ? w : '') : '0'}${frac}`;
  return `${t} skin${x > 1 + 1e-9 ? 's' : ''}`;
}

export { settleUp, money, dollars, r2 };
