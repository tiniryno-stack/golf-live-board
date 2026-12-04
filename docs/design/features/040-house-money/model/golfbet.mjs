// Does good golf beat good betting? $u matchup every hole at the line (rotating opponents), one $b bet a hole on the other matchup, group is the house.
const N = 40000;
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let R = rng(9);
const gauss = () => { let u = 0; while (!u) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); };
const phi = (x) => { const t = 1 / (1 + 0.2316419 * Math.abs(x)); const d = 0.3989423 * Math.exp(-x * x / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const soh = (s, si) => Math.floor(s / 18) + (si <= s % 18 ? 1 : 0);
const ROT = [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]];
const m = [0.6, 1.1, 1.5, 2.0], sd = [0.85, 0.95, 1.05, 1.15];
const st = m.map((x) => Math.round(18 * x)).map((x, _, a) => x - Math.min(...a));
const argmax = (v) => v.indexOf(Math.max(...v));

function sim(u, b, hot = 0, thrower = -1) {
  R = rng(9);
  const o = { gv: 0, tv: 0, golfWins: 0, golfTop2: 0, betWins: 0, hot$: 0, hotFirst: 0, hotTop2: 0, sweep: [0, 0, 0], wonMost: 0, wonMostN: 0, thr: [0, 0, 0, 0] };
  for (let r = 0; r < N; r++) {
    const si = shuffle([...Array(18)].map((_, i) => i + 1)), rot0 = Math.floor(R() * 3);
    const golf = [0, 0, 0, 0], bet = [0, 0, 0, 0], wins = [0, 0, 0, 0], shotsVs = [0, 0, 0, 0];
    for (let h = 1; h < 18; h++) {                      // hole 1 is the warm-up
      const so = st.map((s) => soh(s, si[h]));
      const line = (a, c) => { const mu = (m[a] - so[a]) - (m[c] - so[c]), s = Math.sqrt(sd[a] ** 2 + sd[c] ** 2 + 1 / 6); const w = phi((-0.5 - mu) / s), l = 1 - phi((0.5 - mu) / s); return w / (w + l); };
      const net = [0, 1, 2, 3].map((i) => Math.max(-2, Math.round(m[i] - (i === 1 ? hot / 18 : 0) + sd[i] * gauss())) + (i === thrower && h >= 15 ? 4 : 0) - so[i]);
      const pairs = ROT[(rot0 + h) % 3];
      for (const [a, c] of pairs) {
        const p = line(a, c), win = net[a] < net[c] ? a : net[a] > net[c] ? c : -1;
        // one bet from each player in the OTHER matchup, random side
        for (const i of pairs.find((q) => q !== pairs.find((x) => x[0] === a))) {
          if (!b) continue; const side = R() < 0.5 ? a : c, ps = side === a ? p : 1 - p;
          if (win >= 0) bet[i] += win === side ? b * (1 - ps) / ps : -b;
        }
        if (win < 0) continue;
        const pw = win === a ? p : 1 - p, amt = pw >= 0.5 ? u : u * (1 - pw) / pw, lose = win === a ? c : a;
        golf[win] += amt; golf[lose] -= amt; wins[win]++;
      }
    }
    const house = -bet.reduce((x, y) => x + y, 0) / 4, fin = golf.map((g, i) => g + bet[i] + house);
    for (let i = 0; i < 4; i++) { o.gv += golf[i] ** 2; o.tv += fin[i] ** 2; o.thr[i] += fin[i]; }
    const g = argmax(golf), w = argmax(fin), order = [0, 1, 2, 3].sort((x, y) => fin[y] - fin[x]);
    if (g === w) o.golfWins++; if (order[0] === g || order[1] === g) o.golfTop2++;
    if (argmax(bet) === w) o.betWins++;
    o.hot$ += fin[1]; if (w === 1) o.hotFirst++; if (order[0] === 1 || order[1] === 1) o.hotTop2++;
    const mw = argmax(wins); if (wins[mw] >= 11) { o.wonMostN++; if (w === mw) o.wonMost++; }
  }
  return { golfShare: 100 * o.gv / o.tv, golfWins: 100 * o.golfWins / N, golfTop2: 100 * o.golfTop2 / N, betWins: 100 * o.betWins / N, hot$: o.hot$ / N, hotFirst: 100 * o.hotFirst / N, hotTop2: 100 * o.hotTop2 / N,
    big: o.wonMostN ? 100 * o.wonMost / o.wonMostN : 0, bigN: 100 * o.wonMostN / N, thr: o.thr.map((x) => x / N) };
}
console.log('17 holes count (hole 1 is the warm-up). "best golf day" = whoever won the most from his own matchups.\n');
for (const [u, b] of [[1, 0], [1, 1], [1, 2], [2, 2], [2, 1], [3, 1], [3, 2]]) {
  const o = sim(u, b), h = sim(u, b, 5);
  console.log(`matchup $${u}, bets $${b}:`.padEnd(24), `golf is ${o.golfShare.toFixed(0).padStart(3)}% of the result · best golf day wins the money ${o.golfWins.toFixed(0)}% (top two ${o.golfTop2.toFixed(0)}%) · luckiest bettor wins it ${o.betWins.toFixed(0)}% · win 11+ of 17 matchups (${o.bigN.toFixed(0)}% of rounds) → you win the money ${o.big.toFixed(0)}% · play 5 shots better than usual → +$${h.hot$.toFixed(2)} on average, first ${h.hotFirst.toFixed(0)}%, top two ${h.hotTop2.toFixed(0)}%`);
}
console.log('\nWhat a throw does (matchup $2, bets $1): the 3rd-best golfer adds 4 shots to each of his last three holes');
const base = sim(2, 1), t = sim(2, 1, 0, 2);
console.log('  average result, nobody throws: ', base.thr.map((x) => (x >= 0 ? '+' : '') + x.toFixed(2)).join('  '));
console.log('  average result, he throws:     ', t.thr.map((x) => (x >= 0 ? '+' : '') + x.toFixed(2)).join('  '));
