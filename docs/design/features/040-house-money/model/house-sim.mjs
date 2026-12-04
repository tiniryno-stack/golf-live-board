// "The group is the house": everyone buys in, gets that much in chips, bets against the book at posted lines.
// At the end the pot is split by chip count. Same score model as callout-sim (the group's real scoring spread).
const N = Number(process.argv[2] || 20000);
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let R = rng(11);
const gauss = () => { let u = 0; while (!u) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); };
const phi = (x) => { const t = 1 / (1 + 0.2316419 * Math.abs(x)); const d = 0.3989423 * Math.exp(-x * x / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const soh = (s, si) => Math.floor(s / 18) + (si <= s % 18 ? 1 : 0);
const F = 0.30, TAU = 0.2;
const PAIRS = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];

function sim({ who, buyIn = 20, ante = 0.5, vig = 0, lock = true, off = [0, 0, 0, 0], learn = false, maxBet = Infinity, payout = 'chips' }) {
  const hm = [0.6, 1.1, 1.5, 2.0], sd = [0.85, 0.95, 1.05, 1.15];      // hm = what the handicap says
  const tm = hm.map((x, i) => x - off[i]);                               // what they really play to (off > 0 = sandbagger)
  const full = hm.map((x) => Math.round(18 * x)), st = full.map((x) => x - Math.min(...full));
  const out = { fin: [[], [], [], []], bust: [0, 0, 0, 0], book: [], bets: 0, staked: 0 };
  for (let r = 0; r < N; r++) {
    const si = shuffle([...Array(18)].map((_, i) => i + 1));
    const chips = [buyIn, buyIn, buyIn, buyIn]; let book = 0; const dev = [0, 0, 0, 0]; const busted = [0, 0, 0, 0];
    for (let h = 0; h < 18; h++) {
      const so = st.map((s) => soh(s, si[h]));
      const T = [gauss(), gauss(), gauss(), gauss()];
      const est = hm.map((x, i) => x + (learn && h ? (h * TAU * TAU / (h * TAU * TAU + 1)) * dev[i] / h : 0));   // the book's read of today
      // the posted line for a over b: chance a wins / b wins (ties push). info = what a late bettor can also see
      const probs = (a, b, m, info) => {
        const k = info ? Math.sqrt(F) : 0;
        const mu = (m[a] - so[a] + sd[a] * k * T[a]) - (m[b] - so[b] + sd[b] * k * T[b]);
        const s = Math.sqrt((sd[a] * sd[a] + sd[b] * sd[b]) * (info ? 1 - F : 1) + 1 / 6);
        const w = phi((-0.5 - mu) / s), l = 1 - phi((0.5 - mu) / s); return [w, l];
      };
      const bets = [];
      const place = (i, a, b, side, amt) => {            // side 0 = back a, 1 = back b
        amt = Math.min(amt, maxBet, chips[i] - bets.filter((x) => x.i === i).reduce((s, x) => s + x.amt, 0) - ante);
        if (amt < 0.5) return;
        const [w, l] = probs(a, b, est, false); const p = side ? l / (w + l) : w / (w + l);
        bets.push({ i, a, b, side, amt, win: amt * (1 - p) / p * (1 - vig) }); out.bets++; out.staked += amt;
      };
      for (let i = 0; i < 4; i++) {
        const kind = who[i];
        if (kind === 'casual') { if (R() < 0.6) { const [a, b] = PAIRS[Math.floor(R() * 6)]; place(i, a, b, R() < 0.5 ? 0 : 1, 1); } }
        else if (kind === 'heavy') { for (const [a, b] of shuffle([...PAIRS]).slice(0, 3)) place(i, a, b, R() < 0.5 ? 0 : 1, 2); }
        else if (kind === 'self') { const o = [0, 1, 2, 3].filter((x) => x !== i)[Math.floor(R() * 3)]; i < o ? place(i, i, o, 0, 2) : place(i, o, i, 1, 2); }
        else if (kind === 'selfAll') { for (const o of [0, 1, 2, 3]) if (o !== i) i < o ? place(i, i, o, 0, 2) : place(i, o, i, 1, 2); }
        else if (kind === 'late' || kind === 'sharp') {   // late = waits for the tee shots; sharp = knows everyone's true level
          let best = null;
          for (const [a, b] of PAIRS) {
            const [w, l] = probs(a, b, est, false), [tw, tl] = kind === 'late' ? probs(a, b, tm, !lock) : probs(a, b, tm, false);
            const p = w / (w + l);
            const e0 = tw * (1 - p) / p * (1 - vig) - tl, e1 = tl * p / (1 - p) * (1 - vig) - tw;
            if (!best || e0 > best.e) best = { a, b, side: 0, e: e0 }; if (e1 > best.e) best = { a, b, side: 1, e: e1 };
          }
          if (best.e > 0.08) place(i, best.a, best.b, best.side, 3);
        }
      }
      const z = [0, 1, 2, 3].map((i) => tm[i] + sd[i] * (Math.sqrt(F) * T[i] + Math.sqrt(1 - F) * gauss()));
      const gross = z.map((x) => Math.max(-2, Math.round(x))), net = gross.map((g, i) => g - so[i]);
      for (let i = 0; i < 4; i++) dev[i] += gross[i] - hm[i];
      for (const b of bets) {
        const res = net[b.a] < net[b.b] ? 0 : net[b.a] > net[b.b] ? 1 : -1;
        if (res === -1) continue;
        if (res === b.side) { chips[b.i] += b.win; book -= b.win; } else { chips[b.i] -= b.amt; book += b.amt; }
      }
      // the hole itself: everyone antes, low net takes it (ties split)
      const paid = chips.map((c) => Math.min(ante, c)), pot = paid.reduce((a, b) => a + b, 0);
      const lo = Math.min(...net), k = net.filter((x) => x === lo).length;
      for (let i = 0; i < 4; i++) { chips[i] += (net[i] === lo ? pot / k : 0) - paid[i]; if (chips[i] < 0.5 && h < 17) busted[i] = 1; }
    }
    const tot = chips.reduce((a, b) => a + b, 0), pot = 4 * buyIn;
    for (let i = 0; i < 4; i++) { out.fin[i].push(payout === 'chips' ? pot * chips[i] / tot : chips[i] + book / 4); out.bust[i] += busted[i]; }
    out.book.push(book);
  }
  const stat = (v) => { const m = v.reduce((a, b) => a + b, 0) / v.length; const s = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); const q = [...v].sort((a, b) => a - b); return { m, s, lo: q[Math.floor(0.05 * q.length)], hi: q[Math.floor(0.95 * q.length)] }; };
  return { p: out.fin.map(stat), bust: out.bust.map((x) => 100 * x / N), book: stat(out.book), bets: out.bets / N, staked: out.staked / N, buyIn };
}
const $ = (x) => (x < 0 ? '-$' : '$') + Math.abs(x).toFixed(2);
function show(label, cfg) {
  R = rng(11); const o = sim(cfg);
  console.log(`\n${label}   (${o.bets.toFixed(0)} bets a round, ${$(o.staked)} staked; the book ends ${$(o.book.m)} on average, ${$(o.book.lo)} to ${$(o.book.hi)})`);
  o.p.forEach((s, i) => console.log(`   ${['best ', '2nd  ', '3rd  ', 'worst'][i]} golfer · ${cfg.who[i].padEnd(7)}  walks away with ${$(s.m).padStart(7)} on average (${(s.m - o.buyIn >= 0 ? '+' : '') + (s.m - o.buyIn).toFixed(2)}),  usual range ${$(s.lo)} to ${$(s.hi)},  goes broke ${o.bust[i].toFixed(1)}%`));
}
const C = ['casual', 'casual', 'casual', 'casual'];
const W = (i, k, base = C) => base.map((x, j) => (j === i ? k : x));
console.log(`${N} rounds each. $20 buy-in, 50c a hole to the low net, pot split by chip count. casual = about one $1 bet every other hole.`);
show('0. Nobody bets (golf only)', { who: ['none', 'none', 'none', 'none'] });
show('1. Four casual bettors', { who: C });
show('2. One never bets, three casual', { who: W(1, 'none') });
show('3. One heavy bettor (three $2 bets every hole)', { who: W(1, 'heavy') });
show('3b. Four heavy bettors', { who: ['heavy', 'heavy', 'heavy', 'heavy'] });
show('3c. One never bets, three heavy', { who: W(1, 'none', ['heavy', 'heavy', 'heavy', 'heavy']) });
show('4. One backs himself $2 against all three, every hole', { who: W(1, 'selfAll') });
show('5a. One waits for the tee shots, lines never close', { who: W(1, 'late'), lock: false });
show('5b. Same, lines close before anyone hits', { who: W(1, 'late'), lock: true });
show('6a. A sandbagger (3 strokes better than his handicap) backs himself; the line trusts the handicap', { who: W(1, 'selfAll'), off: [0, 3 / 18, 0, 0] });
show('6b. Same, a sharp friend bets on him too', { who: ['casual', 'selfAll', 'sharp', 'casual'], off: [0, 3 / 18, 0, 0] });
show('6c. Same as 6a, but the line watches the round', { who: W(1, 'selfAll'), off: [0, 3 / 18, 0, 0], learn: true });
show('6d. A 6-stroke sandbagger, line trusts the handicap', { who: W(1, 'selfAll'), off: [0, 6 / 18, 0, 0] });
show('7. Heavy bettor, the house keeps 5%', { who: W(1, 'heavy'), vig: 0.05 });
show('8. Four heavy bettors, plain dollars instead of chips (house result split four ways)', { who: ['heavy', 'heavy', 'heavy', 'heavy'], payout: 'dollars' });
