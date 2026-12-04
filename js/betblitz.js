// betblitz.js — PURE. Feature 040 "Bet Blitz": a betting game for one foursome (BRIEF §1 "no house", §7).
//
// Everything is derived from scores + the players' actions (bets, passes, call-outs, rebuys); nothing else is stored.
// Every dollar moves between two named players; every payment is rounded to the cent and capped by the payer's stack.
//
//   run({ players, holes, order, gross, acts, buyIn }) → the whole round, hole by hole (see `run` below)
//   fromSnap(snap, acts) → run() fed from a scoring.compute() snapshot (the screens use this)
//
// Positions are play-order positions (1 = the first hole played = the warm-up). Hole numbers are real hole numbers.
// Lines for position k use today's form from every complete position before k: shown while position k-1 is played,
// they settle when k-1's last score lands (that is when bets close), so a bet is always paid at the closing line.

export const T = 0.3, CAP = 2, KM = 0.027, KS = 0.012;
export const ROT = [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]];
export const BUY_INS = [10, 20, 50, 100];
export const DEFAULT = { buyIn: 20, betsShown: 'before' };

/** Normal CDF (the model's approximation, so the lines match model/mock.mjs to the cent). */
export const phi = (x) => {
  const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989423 * Math.exp(-x * x / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
};
export const r2 = (x) => Math.round(x * 100 + 1e-9 * Math.sign(x)) / 100;
const soh = (s, si) => Math.floor(s / 18) + (si <= s % 18 ? 1 : 0);
const wm = (si) => 1 + KM * (9.5 - si), ws = (si) => 1 + KS * (9.5 - si);

/** The game's settings with defaults (old rounds have none). */
export function bbSettings(settings) {
  const b = settings?.betblitz || {};
  const buyIn = BUY_INS.includes(Number(b.buyIn)) ? Number(b.buyIn) : DEFAULT.buyIn;
  return { buyIn, betsShown: b.betsShown === 'after' ? 'after' : 'before' };
}
export const isBetBlitz = (snap) => !!snap?.settings?.betblitz && (snap.players || []).length === 4;

/** Stakes for a buy-in (BRIEF §1.6). */
export function stakes(buyIn = 20) {
  const u = buyIn / 20;
  return { unit: u, bet: u, call: u, cap: buyIn / 4, gap: buyIn / 4 };
}

/** A typed handicap → the model's level (strokes over par a hole) and spread. */
export function ratingOf(hcp) {
  const m = Math.max(0, Number(hcp) || 0) / 18;
  return { m, sd: 0.75 + 0.2 * m };
}

/** American line from a win chance: exact, never rounded to tens. */
export const amLine = (p) => (p >= 0.5 ? -Math.round(100 * p / (1 - p)) : Math.round(100 * (1 - p) / p));
/** What `amt` wins at line L ($1 at +190 wins $1.90; at −190 it wins 53c). */
export const lineWin = (L, amt = 1) => r2(L > 0 ? amt * L / 100 : amt * 100 / -L);
/** What the matchup risks / can win at line L. */
export const matchRisk = (L, unit = 1) => (L > 0 ? unit : r2(unit * -L / 100));
export const matchWin = (L, unit = 1) => (L > 0 ? r2(unit * L / 100) : unit);

/** Who plays whom at a position (indexes into players): [] on the warm-up. */
export const pairsAt = (pos) => (pos < 2 ? [] : ROT[(pos - 2) % 3]);

/**
 * Win chance of a over b on a hole. A / B: { m, sd, strokes, form }.
 */
export function winPct(A, B, si) {
  const ea = (A.m + A.form) * wm(si) - soh(A.strokes, si), eb = (B.m + B.form) * wm(si) - soh(B.strokes, si);
  const mu = ea - eb, s = Math.sqrt((A.sd * ws(si)) ** 2 + (B.sd * ws(si)) ** 2 + 1 / 6);
  const w = phi((-0.5 - mu) / s), l = 1 - phi((0.5 - mu) / s);
  return w / (w + l);
}

/** Fewest payments: largest debtor pays largest creditor. results = { id: signed $ }. */
export function settleUp(results) {
  const owe = Object.entries(results).filter(([, v]) => v < -0.004).map(([id, v]) => ({ id, v: r2(-v) })).sort((a, b) => b.v - a.v);
  const get = Object.entries(results).filter(([, v]) => v > 0.004).map(([id, v]) => ({ id, v: r2(v) })).sort((a, b) => b.v - a.v);
  const out = [];
  let i = 0, j = 0;
  while (i < owe.length && j < get.length) {
    const amt = r2(Math.min(owe[i].v, get[j].v));
    if (amt > 0) out.push({ from: owe[i].id, to: get[j].id, amount: amt });
    owe[i].v = r2(owe[i].v - amt); get[j].v = r2(get[j].v - amt);
    if (owe[i].v <= 0.004) i++;
    if (get[j].v <= 0.004) j++;
  }
  return out;
}

/** The latest act per (player, hole, group): bet/pass share a slot, callout/nocall share one, rebuy its own. */
function actIndex(acts) {
  const slot = (k) => (k === 'bet' || k === 'pass' ? 'bet' : k === 'callout' || k === 'nocall' ? 'call' : k);
  const out = new Map();
  for (const a of acts || []) {
    if (!a || !a.pid || !a.hole) continue;
    const key = `${a.pid}|${a.hole}|${slot(a.kind)}`;
    const prev = out.get(key);
    if (!prev || String(a.at || '') >= String(prev.at || '')) out.set(key, a);
  }
  const get = (pid, hole, s) => out.get(`${pid}|${hole}|${s}`) || null;
  return { get };
}

/**
 * The whole round.
 *   players: 4 × { id, m, sd, strokes (handicap strokes off the low man) }, in seat order (rotation uses it)
 *   holes:   18 × { n, par, si } (index = hole − 1)
 *   order:   real hole numbers in play order (18)
 *   gross:   { id: [18 × strokes | null] } (index = hole − 1)
 *   acts:    [{ pid, hole (real), kind: bet | pass | callout | nocall | rebuy, on (pid, for bet), at }]
 *   buyIn:   10 | 20 | 50 | 100
 * Returns { st, ids, pos: [k → hole state], stack, inFor, result, rebuys, out, thru, next, leaderAfter(k) }.
 *   hole state: { pos, hole, par, si, warmup, pairs: [[a, b]] (ids), line: { id: L }, complete, settled,
 *                 items: { id: [{ kind, other, amount, line, on, back, short }] }, delta: { id }, stackAfter: { id },
 *                 bets: { id: { on } | 'pass' | null }, callout: { caller, leader, line, win, stake } | null,
 *                 callable: { caller, leader, line, win, stake } | null, voids: Set(ids out of money), moved: { id: prev L } }
 */
export function run({ players, holes, order, gross, acts, buyIn = 20 }) {
  const st = stakes(buyIn);
  const ids = players.map((p) => p.id);
  const A = actIndex(acts);
  const miss = Object.fromEntries(ids.map((id) => [id, 0])), n = Object.fromEntries(ids.map((id) => [id, 0]));
  const stack = Object.fromEntries(ids.map((id) => [id, buyIn])), inFor = { ...stack };
  const rebuys = Object.fromEntries(ids.map((id) => [id, 0]));
  const byId = new Map(players.map((p) => [p.id, p]));
  const form = (id) => (n[id] ? (n[id] * T * T / (n[id] * T * T + 1)) * miss[id] / n[id] : 0);
  const scoreAt = (id, hole) => { const g = gross[id]?.[hole - 1]; return g == null ? null : Number(g); };
  const complete = (hole) => ids.every((id) => scoreAt(id, hole) != null);
  const result = () => Object.fromEntries(ids.map((id) => [id, r2(stack[id] - inFor[id])]));
  const lastPair = new Map(); // "a|b" → the line a had the last time this pairing played
  const pos = [null];
  const resultsAfter = [result()]; // index k = results after settling position k (0 = start)
  let thru = 0, stopped = false;

  for (let k = 1; k <= order.length; k++) {
    const hole = order[k - 1], h = holes[hole - 1];
    const P = { pos: k, hole, par: h.par, si: h.si, warmup: k === 1, pairs: [], line: {}, moved: {}, complete: complete(hole), settled: false,
      items: Object.fromEntries(ids.map((id) => [id, []])), delta: Object.fromEntries(ids.map((id) => [id, 0])),
      bets: {}, calls: {}, callout: null, callable: null, voids: new Set(), stackAfter: null };
    pos.push(P);
    // rebuys made for this hole land before it plays
    for (const id of ids) {
      if (A.get(id, hole, 'rebuy') && rebuys[id] < 1 && !stopped) { rebuys[id]++; stack[id] = r2(stack[id] + buyIn); inFor[id] = r2(inFor[id] + buyIn); }
    }
    if (k >= 2) {
      const cur = Object.fromEntries(ids.map((id) => [id, { ...byId.get(id), form: form(id) }]));
      for (const [ia, ib] of pairsAt(k)) {
        const a = ids[ia], b = ids[ib];
        const p = winPct(cur[a], cur[b], h.si), La = amLine(p), Lb = amLine(1 - p);
        P.pairs.push([a, b]);
        P.line[a] = La; P.line[b] = Lb;
        const key = [a, b].sort().join('|'), prev = lastPair.get(key);
        if (prev) { const pa = prev[a]; if (pa != null && pa !== La) { P.moved[a] = pa; P.moved[b] = prev[b]; } }
      }
      for (const id of ids) if (stack[id] <= 0.004) P.voids.add(id);
      for (const id of ids) {
        const b = A.get(id, hole, 'bet');
        P.bets[id] = !b ? null : b.kind === 'pass' ? 'pass' : { on: b.on };
        const c = A.get(id, hole, 'call');
        if (c) P.calls[id] = c.kind;
      }
      // the call-out for this hole: back nine (positions 10–18), standings when its lines opened (after k − 2)
      const R = resultsAfter[Math.max(0, k - 2)];
      if (k >= 10 && R && !stopped) {
        const sorted = [...ids].sort((x, y) => R[y] - R[x]);
        const lead = sorted[0], last = sorted[3];
        const aloneLast = R[last] < R[sorted[2]] - 0.004, aloneLead = R[lead] > R[sorted[1]] + 0.004;
        if (aloneLast && aloneLead && R[lead] - R[last] >= st.gap - 0.004 && !P.voids.has(last) && !P.voids.has(lead)) {
          const p = winPct(cur[last], cur[lead], h.si), L = amLine(p);
          P.callable = { caller: last, leader: lead, line: L, stake: st.call, win: r2(Math.min(st.cap, 2 * matchWin(L, st.call))) };
          if (A.get(last, hole, 'call')?.kind === 'callout') P.callout = { ...P.callable };
        }
      }
    }
    if (!P.complete) { stopped = true; resultsAfter.push(null); continue; }
    // form (every complete hole counts, the warm-up too)
    for (const id of ids) { miss[id] += Math.max(-CAP, Math.min(CAP, scoreAt(id, hole) - h.par - byId.get(id).m * wm(h.si))); n[id]++; }
    if (stopped) { resultsAfter.push(null); continue; }
    thru = k;
    if (k >= 2) settle(P);
    P.settled = k >= 2;
    P.stackAfter = { ...stack };
    resultsAfter.push(result());
    for (const [a, b] of P.pairs) lastPair.set([a, b].sort().join('|'), { [a]: P.line[a], [b]: P.line[b] });
  }

  function settle(P) {
    const net = (id) => scoreAt(id, P.hole) - soh(byId.get(id).strokes, P.si);
    const avail = { ...stack };
    const owed = []; // { from, to, amt, kind, ... } in order: matchups, then bets, then the call-out
    const item = (id, it) => P.items[id].push(it);
    const winnerOf = (a, b) => (net(a) < net(b) ? a : net(b) < net(a) ? b : null);
    for (const [a, b] of P.pairs) {
      if (P.voids.has(a) || P.voids.has(b)) {
        item(a, { kind: 'matchup', other: b, amount: 0, line: P.line[a], void: true });
        item(b, { kind: 'matchup', other: a, amount: 0, line: P.line[b], void: true });
        continue;
      }
      const w = winnerOf(a, b);
      if (!w) {
        item(a, { kind: 'matchup', other: b, amount: 0, line: P.line[a], back: true });
        item(b, { kind: 'matchup', other: a, amount: 0, line: P.line[b], back: true });
      } else {
        const l = w === a ? b : a;
        owed.push({ from: l, to: w, amt: matchWin(P.line[w], st.unit), kind: 'matchup' });
      }
    }
    for (const [a, b] of P.pairs) {
      const w = P.voids.has(a) || P.voids.has(b) ? undefined : winnerOf(a, b);
      for (const x of ids) {
        const bt = P.bets[x];
        if (!bt || bt === 'pass' || (bt.on !== a && bt.on !== b) || x === a || x === b) continue;
        if (P.voids.has(x)) continue;
        const on = bt.on, q = on === a ? b : a;
        if (w === undefined) { item(x, { kind: 'bet', other: q, on, amount: 0, line: P.line[on], void: true }); continue; }
        if (!w) { item(x, { kind: 'bet', other: q, on, amount: 0, line: P.line[on], back: true }); item(q, { kind: 'against', other: x, amount: 0, back: true }); continue; }
        if (w === on) owed.push({ from: q, to: x, amt: lineWin(P.line[on], st.bet), kind: 'bet', on, line: P.line[on], bettor: x, player: q });
        else owed.push({ from: x, to: q, amt: st.bet, kind: 'bet', on, line: P.line[on], bettor: x, player: q });
      }
    }
    if (P.callout) {
      const c = P.callout;
      stack[c.caller] = r2(stack[c.caller] + c.stake); inFor[c.caller] = r2(inFor[c.caller] + c.stake); avail[c.caller] = r2(avail[c.caller] + c.stake);
      const w = winnerOf(c.caller, c.leader);
      if (!w) { item(c.caller, { kind: 'callout', other: c.leader, amount: 0, line: c.line, back: true }); item(c.leader, { kind: 'callout', other: c.caller, amount: 0, back: true }); }
      else if (w === c.caller) owed.push({ from: c.leader, to: c.caller, amt: c.win, kind: 'callout', line: c.line });
      else owed.push({ from: c.caller, to: c.leader, amt: c.stake, kind: 'callout', line: c.line });
    }
    for (const o of owed) {
      const amt = r2(Math.max(0, Math.min(o.amt, avail[o.from])));
      avail[o.from] = r2(avail[o.from] - amt);
      stack[o.from] = r2(stack[o.from] - amt); stack[o.to] = r2(stack[o.to] + amt);
      P.delta[o.from] = r2(P.delta[o.from] - amt); P.delta[o.to] = r2(P.delta[o.to] + amt);
      const short = amt < o.amt - 0.004;
      if (o.kind === 'matchup') {
        item(o.to, { kind: 'matchup', other: o.from, amount: amt, line: P.line[o.to], short });
        item(o.from, { kind: 'matchup', other: o.to, amount: -amt, line: P.line[o.from], short });
      } else if (o.kind === 'bet') {
        const bettor = o.bettor, player = o.player, bettorWon = o.to === bettor;
        item(bettor, { kind: 'bet', other: player, on: o.on, amount: bettorWon ? amt : -amt, line: o.line, short });
        item(player, { kind: 'against', other: bettor, amount: bettorWon ? -amt : amt, short });
      } else {
        item(o.to, { kind: 'callout', other: o.from, amount: amt, line: o.line, short });
        item(o.from, { kind: 'callout', other: o.to, amount: -amt, line: o.line, short });
      }
    }
    const ORD = { matchup: 0, bet: 1, against: 2, callout: 3 };
    for (const id of ids) P.items[id].sort((x, y) => ORD[x.kind] - ORD[y.kind]);
  }

  const res = result();
  const out = Object.fromEntries(ids.map((id) => [id, stack[id] <= 0.004]));
  return {
    st, ids, buyIn, pos, stack: { ...stack }, inFor: { ...inFor }, result: res, rebuys, out, thru,
    resultsAfter,
    next: Math.min(order.length, thru + 1),
  };
}

/** run() fed from a scoring.compute() snapshot. acts: rows from the bets table ({ player_id, hole, kind, on_player, updated_at }). */
export function fromSnap(snap, acts = []) {
  const bb = bbSettings(snap.settings);
  const typed = new Map((snap.roster?.players || []).map((p) => [p.id, p.strokes]));
  const players = snap.players.slice(0, 4).map((p) => ({ id: p.id, ...ratingOf(typed.get(p.id)), strokes: p.strokes || 0 }));
  const gross = Object.fromEntries(snap.players.map((p) => [p.id, p.gross]));
  const order = snap.order || Array.from({ length: 18 }, (_, i) => i + 1);
  const a = (acts || []).map((r) => (r.pid ? r : { pid: r.player_id, hole: Number(r.hole), kind: r.kind, on: r.on_player || null, at: r.updated_at || r.at || '' }));
  return { ...run({ players, holes: snap.holes, order, gross, acts: a, buyIn: bb.buyIn }), bb, order };
}

// ───────────────────────────────────────────── what a phone shows (pure helpers)

/** The other player in my matchup at a position, or null. */
export function oppOf(P, id) {
  for (const [a, b] of P?.pairs || []) { if (a === id) return b; if (b === id) return a; }
  return null;
}
/** The matchup I'm not in. */
export const otherPair = (P, id) => (P?.pairs || []).find((m) => !m.includes(id)) || null;

/**
 * My hole at a position: the matchup + the bets against me (bets hidden = only the matchup).
 * { opp, line, win, risk, backers: [{ id, on }] } — win = what I collect if I win, risk = what I pay if I lose.
 */
export function myStake(R, k, id, { hidden = false } = {}) {
  const P = R.pos[k];
  const opp = oppOf(P, id);
  if (!opp || P.voids.has(id) || P.voids.has(opp)) return null;
  const L = P.line[id], u = R.st.unit;
  let win = matchWin(L, u), risk = matchRisk(L, u);
  const backers = [];
  for (const x of R.ids) {
    const b = P.bets[x];
    if (!b || b === 'pass' || x === id || x === opp) continue;
    if (b.on === id || b.on === opp) backers.push({ id: x, on: b.on });
    if (hidden) continue;
    if (b.on === opp) { win = r2(win + R.st.bet); risk = r2(risk + lineWin(P.line[opp], R.st.bet)); }
  }
  return { opp, line: L, win, risk, backers };
}

/** Rankings by result, best first: [{ id, result, stack, rank }]. */
export function standings(R) {
  const rows = R.ids.map((id) => ({ id, result: R.result[id], stack: R.stack[id] })).sort((a, b) => b.result - a.result);
  rows.forEach((r, i) => { r.rank = i && Math.abs(r.result - rows[i - 1].result) < 0.005 ? rows[i - 1].rank : i + 1; });
  return rows;
}

/** Bets for a position: open (lines for k show), closed, or not yet. */
export function betWindow(R, k) {
  if (k < 2 || k > R.pos.length - 1) return 'none';
  const prev2 = k - 2 >= 1 ? R.pos[k - 2] : null, prev = R.pos[k - 1];
  if (prev2 && !prev2.complete) return 'soon';
  if (prev && prev.complete) return 'closed';
  return 'open';
}

/** Money: "$1.90", "53c", "$2", "−$1.91" (signed when asked). */
export function money(x, { signed = false } = {}) {
  const a = Math.abs(r2(x));
  const body = a > 0 && a < 1 ? `${Math.round(a * 100)}c` : `$${Math.abs(a - Math.round(a)) < 0.001 ? String(Math.round(a)) : a.toFixed(2)}`;
  if (!signed) return (x < 0 ? '−' : '') + body;
  return (x > 0.004 ? '+' : x < -0.004 ? '−' : '') + body;
}
/** A stack: always $21.90. */
export const dollars = (x) => `${x < 0 ? '−' : ''}$${Math.abs(r2(x)).toFixed(2)}`;
/** A line: +190 / −110. */
export const fmtLine = (L) => (L > 0 ? `+${L}` : `−${Math.abs(L)}`);
