// Stress test: can a cheat beat honest play? $2 matchup at the line (rotating), one $1 bet a hole on the other matchup, group is the house.
// Catch-up rule under test: sole last place, at least `gap` behind the leader, calls out the leader for $1; a win pays `boost` x.
const N = 60000;
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let R = rng(21);
const gauss = () => { let u = 0; while (!u) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); };
const phi = (x) => { const t = 1 / (1 + 0.2316419 * Math.abs(x)); const d = 0.3989423 * Math.exp(-x * x / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const soh = (s, si) => Math.floor(s / 18) + (si <= s % 18 ? 1 : 0);
const ROT = [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]];
const m = [0.6, 1.1, 1.5, 2.0], sd = [0.85, 0.95, 1.05, 1.15];
const st = m.map((x) => Math.round(18 * x)).map((x, _, a) => x - Math.min(...a));
const sole = (v, f) => { const x = f(...v); return v.filter((y) => y === x).length === 1 ? v.indexOf(x) : -1; };

// cheat(me, hole, standing) → true = throw this hole. me = seat 2 (a middle golfer).
function sim({ boost = 0, gap = 0, cheat = null, spite = false, hidden = false }) {
  R = rng(21); const ME = 2;
  const o = { $: [0, 0, 0, 0], first: [0, 0, 0, 0], margin: [], calls: 0, throws: 0 };
  for (let r = 0; r < N; r++) {
    const si = shuffle([...Array(18)].map((_, i) => i + 1)), rot0 = Math.floor(R() * 3), t = [0, 0, 0, 0];
    for (let h = 1; h < 18; h++) {
      const so = st.map((s) => soh(s, si[h]));
      const line = (a, c) => { const mu = (m[a] - so[a]) - (m[c] - so[c]), s = Math.sqrt(sd[a] ** 2 + sd[c] ** 2 + 1 / 6); const w = phi((-0.5 - mu) / s), l = 1 - phi((0.5 - mu) / s); return w / (w + l); };
      const pairs = ROT[(rot0 + h) % 3];
      const bets = []; for (const [a, c] of pairs) for (const i of pairs.find((q) => !q.includes(a))) bets.push({ i, a, c, side: R() < 0.5 ? a : c });
      const last = sole(t, Math.min), lead = sole(t, Math.max);
      let thrown = cheat && cheat(h, t, last === ME);
      if (spite && !hidden && lead >= 0 && lead !== ME && h >= 14 && bets.some((b) => b.i === lead && b.side === ME)) thrown = true;   // the leader bet on me: tank it
      if (thrown) o.throws++;
      const net = [0, 1, 2, 3].map((i) => Math.max(-2, Math.round(m[i] + sd[i] * gauss())) + (i === ME && thrown ? 4 : 0) - so[i]);
      let house = 0;
      for (const b of bets) { const p = b.side === b.a ? line(b.a, b.c) : 1 - line(b.a, b.c), win = net[b.a] < net[b.c] ? b.a : net[b.a] > net[b.c] ? b.c : -1; if (win < 0) continue; const d = win === b.side ? (1 - p) / p : -1; t[b.i] += d; house -= d; }
      for (let i = 0; i < 4; i++) t[i] += house / 4;
      for (const [a, c] of pairs) { const p = line(a, c), win = net[a] < net[c] ? a : net[a] > net[c] ? c : -1; if (win < 0) continue; const pw = win === a ? p : 1 - p, amt = 2 * (pw >= 0.5 ? 1 : (1 - pw) / pw); t[win] += amt; t[win === a ? c : a] -= amt; }
      if (boost && last >= 0 && lead >= 0 && t[lead] - t[last] >= gap) {       // standings as they were before this hole decide who may call
        o.calls++; const p = line(last, lead), risk = p >= 0.5 ? p / (1 - p) : 1, toWin = p >= 0.5 ? 1 : (1 - p) / p;
        if (net[last] < net[lead]) { t[last] += toWin * boost; t[lead] -= toWin * boost; } else if (net[last] > net[lead]) { t[last] -= risk; t[lead] += risk; }
      }
    }
    const order = [0, 1, 2, 3].sort((x, y) => t[y] - t[x]); o.first[order[0]]++; o.margin.push(t[order[0]] - t[order[1]]);
    for (let i = 0; i < 4; i++) o.$[i] += t[i];
  }
  const mg = o.margin; return { me$: o.$[2] / N, meFirst: 100 * o.first[2] / N, lead$: o.$.map((x) => x / N), first: o.first.map((x) => 100 * x / N), calls: o.calls / N, throws: o.throws / N,
    under: (x) => 100 * mg.filter((y) => y < x).length / N };
}
const row = (label, o, base) => console.log('  ' + label.padEnd(52), `he averages ${(o.me$ >= 0 ? '+$' : '-$') + Math.abs(o.me$).toFixed(2)} · wins the day ${o.meFirst.toFixed(1)}%` + (base ? `   (honest: ${(base.me$ >= 0 ? '+$' : '-$') + Math.abs(base.me$).toFixed(2)}, ${base.meFirst.toFixed(1)}%)` : '') + (o.throws ? ` · throws ${o.throws.toFixed(1)} holes` : '') + (o.calls ? ` · ${o.calls.toFixed(1)} catch-up call-outs a round` : ''));
const dives = {
  'throws to slip into last when within $3 of it': (h, t, amLast) => !amLast && h >= 4 && h <= 14 && t[2] - Math.min(...t) <= 3 && t[2] < Math.max(...t) - 2,
  'throws holes 2-4 to get far behind, then feeds': (h) => h <= 3,
  'throws whenever he is not last (holes 2-9)': (h, t, amLast) => !amLast && h <= 8,
};
for (const [name, rule] of [['no catch-up rule', {}], ['catch-up: any gap, win pays double', { boost: 2, gap: 0 }], ['catch-up: $5+ behind, win pays double', { boost: 2, gap: 5 }], ['catch-up: $5+ behind, win pays 1.5x', { boost: 1.5, gap: 5 }], ['catch-up: $5+ behind, win pays triple (deliberately too rich)', { boost: 3, gap: 5 }]]) {
  console.log('\n' + name);
  const base = sim(rule); row('plays honest', base);
  if (rule.boost) for (const [d, fn] of Object.entries(dives)) row(d, sim({ ...rule, cheat: fn }), base);
}
console.log('\nHow close are the finishes? (no catch-up rule)');
const b = sim({}); console.log(`  1st beats 2nd by under $1: ${b.under(1).toFixed(0)}% of rounds · under $3: ${b.under(3).toFixed(0)}% · under $5: ${b.under(5).toFixed(0)}%`);
console.log('\nSpite: from hole 15 on, he tanks any hole where the leader has bet on him');
const s1 = sim({ spite: true }), s0 = sim({});
console.log('  bets shown before the hole: who wins the day [best…worst golfer]', s1.first.map((x) => x.toFixed(1) + '%').join(' '), `· he throws ${s1.throws.toFixed(2)} holes a round and averages ${s1.me$.toFixed(2)}`);
console.log('  bets hidden until after:    who wins the day [best…worst golfer]', s0.first.map((x) => x.toFixed(1) + '%').join(' '));
