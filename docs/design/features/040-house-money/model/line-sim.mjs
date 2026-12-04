// How should the line use hole difficulty and today's form? Truth here follows the group's real rounds (648 scored holes):
// a hole's stroke index moves a golfer's expected score by about 2.7% of his own average per step (SI 1 ≈ +23%, SI 18 ≈ −23%),
// and scores spread about 10% wider on the hardest holes. Each golfer also has a real "today" (a day 3-4 strokes better or worse).
// A sharp bettor who knows all of that bets $1 a hole wherever a book's line is off. What he makes = how wrong that book is.
const N = Number(process.argv[2] || 30000);
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let R = rng(4);
const gauss = () => { let u = 0; while (!u) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); };
const phi = (x) => { const t = 1 / (1 + 0.2316419 * Math.abs(x)); const d = 0.3989423 * Math.exp(-x * x / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const soh = (s, si) => Math.floor(s / 18) + (si <= s % 18 ? 1 : 0);
const ROT = [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]];
const m = [0.6, 1.1, 1.5, 2.0], sd = [0.85, 0.95, 1.05, 1.15];
const st = m.map((x) => Math.round(18 * x)).map((x, _, a) => x - Math.min(...a));
const KM = 0.027, KS = 0.012, TAU = 0.2;                       // truth
const wm = (si, on) => (on ? 1 + KM * (9.5 - si) : 1), ws = (si, on) => (on ? 1 + KS * (9.5 - si) : 1);
const am = (p) => (p >= 0.5 ? -100 * p / (1 - p) : 100 * (1 - p) / p);

// a book: { diff: uses hole difficulty, tau: how hard it reacts to today's scoring (0 = ignores it), cap: biggest miss one hole can count, recent: weight on the latest holes }
function price(book, a, b, si, so, form) {
  const e = (i) => (m[i] + form[i]) * wm(si, book.diff) - so[i];
  const s = Math.sqrt((sd[a] * ws(si, book.diff)) ** 2 + (sd[b] * ws(si, book.diff)) ** 2 + 1 / 6), mu = e(a) - e(b);
  const w = phi((-0.5 - mu) / s), l = 1 - phi((0.5 - mu) / s); return w / (w + l);
}
function run(book) {
  R = rng(4);
  const truth = { diff: true, tau: TAU, cap: Infinity };
  let sharp = 0, bets = 0, golf = [0, 0, 0, 0], move = [], oneHole = [];
  for (let r = 0; r < N; r++) {
    const si = shuffle([...Array(18)].map((_, i) => i + 1)), rot0 = Math.floor(R() * 3), day = m.map(() => TAU * gauss());
    const miss = { b: [0, 0, 0, 0], t: [0, 0, 0, 0] }, wsum = { b: 0 }; let n = 0, last = null;
    for (let h = 0; h < 18; h++) {
      const so = st.map((x) => soh(x, si[h]));
      const shrink = (tau) => n * tau * tau / (n * tau * tau + 1);
      const fb = m.map((_, i) => (n && book.tau ? shrink(book.tau) * miss.b[i] / n : 0)), ft = m.map((_, i) => (n ? shrink(TAU) * miss.t[i] / n : 0));
      const gross = m.map((x, i) => Math.max(-2, Math.round((x + day[i]) * wm(si[h], true) + sd[i] * ws(si[h], true) * gauss())));
      const net = gross.map((g, i) => g - so[i]);
      if (h > 0) for (const [a, b] of ROT[(rot0 + h) % 3]) {
        const pb = price(book, a, b, si[h], so, fb), pt = price(truth, a, b, si[h], so, ft), win = net[a] < net[b] ? a : net[a] > net[b] ? b : -1;
        if (a === 0 && b === 1) { if (last != null) move.push(Math.abs(am(pb) - last) > 150 ? null : Math.abs(Math.abs(am(pb)) - Math.abs(last))); last = am(pb); }
        // the sharp bettor (not in this matchup) takes whichever side the truth says is underpriced
        const ea = pt * (1 - pb) / pb - (1 - pt), eb = (1 - pt) * pb / (1 - pb) - pt, side = ea > eb ? a : b, ev = Math.max(ea, eb);
        if (ev > 0.03 && win >= 0) { bets++; const ps = side === a ? pb : 1 - pb; sharp += win === side ? (1 - ps) / ps : -1; }
        if (win >= 0) { const pw = win === a ? pb : 1 - pb, amt = pw >= 0.5 ? 2 : 2 * (1 - pw) / pw; golf[win] += amt; golf[win === a ? b : a] -= amt; }
      }
      for (let i = 0; i < 4; i++) {
        miss.t[i] += gross[i] - m[i] * wm(si[h], true);
        miss.b[i] += Math.max(-(book.cap ?? Infinity), Math.min(book.cap ?? Infinity, gross[i] - m[i] * wm(si[h], book.diff)));
      }
      n++;
    }
  }
  const mv = move.filter((x) => x != null).sort((a, b) => a - b);
  return { sharp: sharp / N / 2, bets: bets / N / 2, golf: golf.map((x) => x / N), mv50: mv[Math.floor(mv.length / 2)], mv90: mv[Math.floor(0.9 * mv.length)] };
}
const row = (label, book) => { const o = run(book); console.log(label.padEnd(58), `a sharp bettor makes $${o.sharp.toFixed(2)} a round (${o.bets.toFixed(1)} bets) · matchups by golfer [${o.golf.map((x) => (x >= 0 ? '+' : '') + x.toFixed(2)).join(' ')}] · the same matchup's line moves ${o.mv50.toFixed(0)} points hole to hole from form alone (1 in 10: ${o.mv90.toFixed(0)}+)`); };
console.log(`${N} rounds. "points" = American-odds points, e.g. +220 → +205 is 15.\n`);
row('1. handicap + strokes only (no difficulty, no form)', { diff: false, tau: 0 });
row('2. + today\'s form, every hole counted the same (the brief)', { diff: false, tau: 0.2 });
row('3. + hole difficulty, no form', { diff: true, tau: 0 });
row('4. hole difficulty + form measured against the hole', { diff: true, tau: 0.2 });
row('5. same, one hole can count 2 strokes at most', { diff: true, tau: 0.2, cap: 2 });
row('6. same, cap 2, reacts harder (jumpier lines)', { diff: true, tau: 0.3, cap: 2 });
row('7. same, cap 2, reacts much harder', { diff: true, tau: 0.45, cap: 2 });
row('8. same, cap 2, reacts wildly', { diff: true, tau: 0.7, cap: 2 });
