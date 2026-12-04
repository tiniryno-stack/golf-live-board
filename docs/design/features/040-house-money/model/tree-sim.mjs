// Decision tree: what is the every-hole stake, and what do you bet on? Same score model as before.
const N = Number(process.argv[2] || 20000);
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let R = rng(5);
const gauss = () => { let u = 0; while (!u) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); };
const phi = (x) => { const t = 1 / (1 + 0.2316419 * Math.abs(x)); const d = 0.3989423 * Math.exp(-x * x / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const soh = (s, si) => Math.floor(s / 18) + (si <= s % 18 ? 1 : 0);
const ALL = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
const ROT = [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]];   // the three ways to pair a foursome

function sim(c) {
  c = { buyIn: 20, stake: 'pot', ante: 0.5, unit: 1, scope: 'any', who: 'chase', bet: 1, dbl: 0, doubt: 0, press: null, pressAmt: 1, pressFrom: 0, back: 1, warm: true, rebuy: true, ...c };
  const m = [0.6, 1.1, 1.5, 2.0], sd = [0.85, 0.95, 1.05, 1.15];
  const full = m.map((x) => Math.round(18 * x)), st = full.map((x) => x - Math.min(...full));
  const o = { fin: [], golfVar: 0, totVar: 0, lead: 0, late: 0, last2: 0, bust: 0, rebuys: 0, bets: 0, mean: [0, 0, 0, 0], book: 0, l9: [], extra: 0, presses: 0 };
  for (let r = 0; r < N; r++) {
    const si = shuffle([...Array(18)].map((_, i) => i + 1)), rot0 = Math.floor(R() * 3);
    const chips = [c.buyIn, c.buyIn, c.buyIn, c.buyIn], golf = [0, 0, 0, 0], inFor = [c.buyIn, c.buyIn, c.buyIn, c.buyIn];
    const dblLeft = [c.dbl, c.dbl, c.dbl, c.dbl];
    let leader = null, lead15 = null, last9 = null, book = 0;
    const worth = () => chips.map((x, i) => x - inFor[i]);
    for (let h = 0; h < 18; h++) {
      if (h === 9) for (let i = 0; i < 4; i++) dblLeft[i] = c.dbl;
      const so = st.map((s) => soh(s, si[h])), mult = h >= 9 ? c.back : 1, live = !(c.warm && h === 0);
      const line = (a, b) => { const mu = (m[a] - so[a]) - (m[b] - so[b]), s = Math.sqrt(sd[a] ** 2 + sd[b] ** 2 + 1 / 6); const w = phi((-0.5 - mu) / s), l = 1 - phi((0.5 - mu) / s); return w / (w + l); };
      const pairs = ROT[(rot0 + h) % 3];
      const z = [0, 1, 2, 3].map((i) => m[i] + sd[i] * gauss()), net = z.map((x, i) => Math.max(-2, Math.round(x)) - so[i]);
      const w0 = worth(), top = Math.max(...w0);
      // bets against the book
      const bets = [];
      if (live) for (let i = 0; i < 4; i++) {
        if (c.who === 'none' || chips[i] < 1) continue;
        const opts = c.scope === 'other' ? pairs.filter((p) => !p.includes(i)) : c.scope === 'notme' ? ALL.filter((p) => !p.includes(i)) : ALL;
        const n = c.scope === 'other' ? 1 : c.perHole || 1;
        for (const [a, b] of shuffle([...opts]).slice(0, n)) {
          if (c.who === 'casual' && R() > 0.6) continue;
          let amt = c.bet * (c.who === 'chase' && top - w0[i] > 5 ? 3 : 1);
          amt = Math.min(amt, chips[i] - bets.filter((x) => x.i === i).reduce((s, x) => s + x.amt, 0) - 2);
          if (amt < 0.5) continue;
          const side = R() < 0.5 ? 0 : 1, p = side ? 1 - line(a, b) : line(a, b);
          bets.push({ i, a, b, side, amt, win: amt * (1 - p) / p }); o.bets++;
        }
      }
      for (const b of bets) {
        const res = net[b.a] < net[b.b] ? 0 : net[b.a] > net[b.b] ? 1 : -1;
        if (res === -1) continue;
        if (res === b.side) { chips[b.i] += b.win; book -= b.win; }
        else { chips[b.i] -= b.amt; const hero = b.side ? b.a : b.b; chips[hero] += c.doubt * b.amt; book += (1 - c.doubt) * b.amt; }   // doubters pay the player they doubted
      }
      // last place's call-out: an extra head-to-head at the line, paid for with fresh money
      if (live && c.press && h >= c.pressFrom) {
        const mn = Math.min(...w0), last = w0.filter((x) => x === mn).length === 1 ? w0.indexOf(mn) : -1;
        const tgt = last < 0 ? -1 : c.press === 'leader' ? (w0.filter((x) => x === top).length === 1 ? w0.indexOf(top) : -1) : pairs.find((p) => p.includes(last)).find((x) => x !== last);
        if (last >= 0 && tgt >= 0 && tgt !== last && top - mn >= (c.pressGap ?? 0)) {
          const p = line(last, tgt), u = c.pressAmt, risk = p >= 0.5 ? u * p / (1 - p) : u, toWin = p >= 0.5 ? u : u * (1 - p) / p;
          if (c.pressFunded) { chips[last] += risk; inFor[last] += risk; o.extra += risk; }
          o.presses++;
          if (net[last] < net[tgt]) { const pay = Math.min(toWin * (c.pressBonus ?? 1), Math.max(0, chips[tgt])); chips[last] += pay; chips[tgt] -= pay; }
          else if (net[last] > net[tgt]) { const pay = Math.min(risk, Math.max(0, chips[last])); chips[last] -= pay; chips[tgt] += pay; }
        }
      }
      // the every-hole stake
      if (live && c.stake === 'pot') {
        const paid = chips.map((x) => Math.min(c.ante * mult, Math.max(0, x))), pot = paid.reduce((a, b) => a + b, 0), lo = Math.min(...net), k = net.filter((x) => x === lo).length;
        for (let i = 0; i < 4; i++) { const d = (net[i] === lo ? pot / k : 0) - paid[i]; chips[i] += d; golf[i] += d; }
      } else if (live) for (const [a, b] of pairs) {
        let u = c.unit * mult;
        for (const i of [a, b]) if (dblLeft[i] > 0 && R() < c.dbl / 8) { dblLeft[i]--; u *= 2; break; }     // a call-out doubles your own matchup
        const p = line(a, b), win = net[a] < net[b] ? a : net[a] > net[b] ? b : -1;
        if (win < 0) continue;
        // underdog risks the unit, favorite lays the price
        const pw = win === a ? p : 1 - p, amt = pw >= 0.5 ? u : u * (1 - pw) / pw, lose = win === a ? b : a, pay = Math.min(amt, Math.max(0, chips[lose]));
        chips[win] += pay; chips[lose] -= pay; golf[win] += pay; golf[lose] -= pay;
      }
      for (let i = 0; i < 4; i++) if (chips[i] < 1 && h < 17) { o.bust++; if (c.rebuy && inFor[i] === c.buyIn) { chips[i] += c.buyIn; inFor[i] += c.buyIn; o.rebuys++; } }
      const t = worth(), mx = Math.max(...t), ld = t.filter((x) => x === mx).length === 1 ? t.indexOf(mx) : null;
      if (ld != null && leader != null && ld !== leader) o.lead++;
      if (ld != null) leader = ld;
      if (h === 14) lead15 = leader;
      if (h === 8) last9 = t.indexOf(Math.min(...t));
    }
    const tot = chips.reduce((a, b) => a + b, 0), pot = inFor.reduce((a, b) => a + b, 0);
    const net$ = chips.map((x, i) => pot * x / tot - inFor[i]);
    const order = [0, 1, 2, 3].sort((x, y) => net$[y] - net$[x]);
    if (order[0] !== lead15) o.late++;
    if (order[0] === last9 || order[1] === last9) o.last2++;
    if (last9 != null) o.l9.push(net$[last9]);
    for (let i = 0; i < 4; i++) { o.fin.push(net$[i]); o.golfVar += golf[i] ** 2; o.totVar += net$[i] ** 2; o.mean[i] += net$[i]; }
    o.book += book;
  }
  o.fin.sort((a, b) => a - b);
  return { lo: o.fin[Math.floor(0.05 * o.fin.length)], hi: o.fin[Math.floor(0.95 * o.fin.length)], golf: 100 * Math.min(1, o.golfVar / o.totVar), lead: o.lead / N, late: 100 * o.late / N, last2: 100 * o.last2 / N,
    l9: (() => { const v = o.l9.sort((a, b) => a - b); return { m: v.reduce((a, b) => a + b, 0) / v.length, lo: v[Math.floor(0.05 * v.length)], hi: v[Math.floor(0.95 * v.length)] }; })(), extra: o.extra / N, presses: o.presses / N, bust: 100 * o.bust / N / 4, bets: o.bets / N / 4, mean: o.mean.map((x) => x / N), book: o.book / N };
}
const $ = (x) => (x < 0 ? '-$' : '+$') + Math.abs(x).toFixed(0);
function show(label, c) { R = rng(5); const o = sim(c); console.log(label.padEnd(58), `usual night ${$(o.lo)} to ${$(o.hi)} · golf is ${o.golf.toFixed(0).padStart(3)}% of it · lead changes ${o.lead.toFixed(1)} · winner changes after 15: ${o.late.toFixed(0)}% · last at the turn → top two: ${o.last2.toFixed(0)}% · broke ${o.bust.toFixed(1)}% · fair [${o.mean.map((x) => (x >= 0 ? '+' : '') + x.toFixed(1)).join(' ')}]`); }


function show2(label, c) { R = rng(5); const o = sim(c); console.log(label.padEnd(60), `last at the turn → top two ${o.last2.toFixed(0)}% · he ends ${$(o.l9.m)} on average, usually ${$(o.l9.lo)} to ${$(o.l9.hi)} · ${o.presses.toFixed(1)} call-outs a round, ${'$' + o.extra.toFixed(2)} extra put in · winner changes after 15: ${o.late.toFixed(0)}% · lead changes ${o.lead.toFixed(1)} · everyone's usual night ${$(o.lo)} to ${$(o.hi)}`); }
console.log(`${N} rounds each. $20 buy-in, one rebuy, $1 matchup every hole, one $1 bet on the other matchup ($3 when $5+ behind), doubters pay half.\n`);
const B = { stake: 'match', scope: 'other', bet: 1, doubt: 0.5 };
show2('no catch-up rule', B);
show2('last place calls out the LEADER, $1 of fresh money', { ...B, press: 'leader', pressFunded: true });
show2('same, $2', { ...B, press: 'leader', pressFunded: true, pressAmt: 2 });
show2('same, $3', { ...B, press: 'leader', pressFunded: true, pressAmt: 3 });
show2('$2, but only once he is $5+ behind the leader', { ...B, press: 'leader', pressFunded: true, pressAmt: 2, pressGap: 5 });
show2('$2, back nine only', { ...B, press: 'leader', pressFunded: true, pressAmt: 2, pressFrom: 9 });
show2('last place doubles his OWN matchup instead, $1', { ...B, press: 'opp', pressFunded: true });
show2('own matchup, $2', { ...B, press: 'opp', pressFunded: true, pressAmt: 2 });
show2('leader, $2, from his own chips (no fresh money)', { ...B, press: 'leader', pressFunded: false, pressAmt: 2 });
show2('leader, $2 fresh, and a win pays 1.5x', { ...B, press: 'leader', pressFunded: true, pressAmt: 2, pressBonus: 1.5 });
console.log('\n-- clean comparison: the rule only switches on at the turn, so "last at the turn" means the same thing in every row --');
const K = { ...B, press: 'leader', pressFunded: true, pressFrom: 9 };
show2('no catch-up rule', B);
show2('$1 fresh money v the leader, back nine', { ...K, pressAmt: 1 });
show2('$2 fresh money v the leader, back nine', { ...K, pressAmt: 2 });
show2('$2, and a win pays 1.5x (boost paid by the leader)', { ...K, pressAmt: 2, pressBonus: 1.5 });
show2('$2, and a win pays double', { ...K, pressAmt: 2, pressBonus: 2 });
show2('$1, and a win pays double', { ...K, pressAmt: 1, pressBonus: 2 });
