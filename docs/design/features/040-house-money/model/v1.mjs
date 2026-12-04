// The rule sheet as one model. $20 buy-in in chips, one rebuy, hole 1 warm-up, rotating matchups at the line,
// one bet a hole on the other matchup against the house, pot split by chip count.
const N = Number(process.argv[2] || 40000);
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let R = rng(33);
const gauss = () => { let u = 0; while (!u) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); };
const phi = (x) => { const t = 1 / (1 + 0.2316419 * Math.abs(x)); const d = 0.3989423 * Math.exp(-x * x / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const soh = (s, si) => Math.floor(s / 18) + (si <= s % 18 ? 1 : 0);
const ROT = [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]];
const m = [0.6, 1.1, 1.5, 2.0], sd = [0.85, 0.95, 1.05, 1.15];
const st = m.map((x) => Math.round(18 * x)).map((x, _, a) => x - Math.min(...a));
const sole = (v, f) => { const x = f(...v); return v.filter((y) => y === x).length === 1 ? v.indexOf(x) : -1; };
const q = (v, p) => v[Math.floor(p * v.length)];

function sim(c) {
  c = { buyIn: 20, unit: 2, bet: 1, doubt: 0.5, net: true, catchUp: true, gap: 5, boost: 2, herd: false, from: 9, callCap: 5, money: 'chips', cap: Infinity, layCap: Infinity, ...c };
  R = rng(33);
  const o = { fin: [], chipVal: [], gv: 0, tv: 0, golfWins: 0, late: 0, last2: 0, lead: 0, bust: 0, doubt$: 0, mean: [0, 0, 0, 0], favLay: [], calls: 0, paidOut: 0, pot: 0, othersMove: [], holeLoss: [], houseEnd: [], hit: [], tax: 0, big: 0, callWin: 0, leadHolds: 0, leadN: 0 };
  for (let r = 0; r < N; r++) {
    const si = shuffle([...Array(18)].map((_, i) => i + 1)), rot0 = Math.floor(R() * 3);
    const chips = [0, 0, 0, 0].map(() => c.buyIn), inFor = [...chips], golf = [0, 0, 0, 0], betPnl = [0, 0, 0, 0];
    let leader = null, lead15 = null, last9 = null, house = 0;
    const worth = () => chips.map((x, i) => x - inFor[i]);
    for (let h = 1; h < 18; h++) {
      const so = st.map((s) => (c.net ? soh(s, si[h]) : 0));
      const line = (a, b) => { const mu = (m[a] - so[a]) - (m[b] - so[b]), s = Math.sqrt(sd[a] ** 2 + sd[b] ** 2 + 1 / 6); const w = phi((-0.5 - mu) / s), l = 1 - phi((0.5 - mu) / s); return w / (w + l); };
      const pairs = ROT[(rot0 + h) % 3], w0 = worth(), last = sole(w0, Math.min), lead = sole(w0, Math.max);
      const net = [0, 1, 2, 3].map((i) => Math.max(-2, Math.round(m[i] + sd[i] * gauss())) - so[i]);
      for (const [a, b] of pairs) {
        const p = line(a, b), win = net[a] < net[b] ? a : net[a] > net[b] ? b : -1, fav = p >= 0.5 ? a : b, pf = Math.max(p, 1 - p);
        o.favLay.push(Math.min(c.layCap, c.unit * pf / (1 - pf)));
        for (const i of pairs.find((x) => !x.includes(a))) {
          if (chips[i] < c.bet) continue;
          const side = c.herd ? fav : R() < 0.5 ? a : b, ps = side === a ? p : 1 - p;
          if (win < 0) continue;
          const opp = side === a ? b : a;
          if (c.money === 'bookie') {           // no house: the player you bet against covers your bet
            if (win === side) { const pay = Math.min(c.bet * (1 - ps) / ps, Math.max(0, chips[opp])); chips[i] += pay; chips[opp] -= pay; betPnl[i] += pay; golf[opp] -= pay; }
            else { chips[i] -= c.bet; chips[win] += c.bet; betPnl[i] -= c.bet; golf[win] += c.bet; }
          } else if (win === side) { const pay = c.bet * (1 - ps) / ps; chips[i] += pay; betPnl[i] += pay; house -= pay; }
          else { chips[i] -= c.bet; betPnl[i] -= c.bet; chips[win] += c.doubt * c.bet; o.doubt$ += c.doubt * c.bet; house += (1 - c.doubt) * c.bet; }
        }
        if (win < 0) continue;
        // the underdog risks the unit; the favorite lays the price (capped by layCap)
        const amt = win === fav ? c.unit : Math.min(c.layCap, c.unit * pf / (1 - pf)), lose = win === a ? b : a, pay = Math.min(amt, Math.max(0, chips[lose]));
        chips[win] += pay; chips[lose] -= pay; golf[win] += pay; golf[lose] -= pay;
      }
      if (c.catchUp && h >= c.from && last >= 0 && lead >= 0 && w0[lead] - w0[last] >= c.gap) {
        o.calls++; const p = line(last, lead), risk = p >= 0.5 ? p / (1 - p) : 1, toWin = Math.min(c.callCap, (p >= 0.5 ? 1 : (1 - p) / p) * c.boost);
        chips[last] += risk; inFor[last] += risk;                       // his own fresh dollar
        if (net[last] < net[lead]) { const pay = Math.min(toWin, Math.max(0, chips[lead])); chips[last] += pay; chips[lead] -= pay; golf[last] += pay; golf[lead] -= pay; o.hit.push(pay); o.tax += pay; o.callWin++; if (pay > 5) o.big++; }
        else if (net[last] > net[lead]) { chips[last] -= risk; chips[lead] += risk; golf[last] -= risk; golf[lead] += risk; o.tax -= risk; }
      }
      { const w1 = worth(); for (let i = 0; i < 4; i++) o.holeLoss.push(w0[i] - w1[i]); }
      for (let i = 0; i < 4; i++) if (chips[i] < 1 && h < 17) { o.bust++; if (inFor[i] < 2 * c.buyIn) { chips[i] += c.buyIn; inFor[i] += c.buyIn; } }
      const t = worth(), ld = sole(t, Math.max);
      if (ld >= 0 && leader != null && ld !== leader) o.lead++;
      if (ld >= 0) leader = ld; if (h === 14) lead15 = leader; if (h === 8) { last9 = t.indexOf(Math.min(...t)); var lead9 = sole(t, Math.max); }
    }
    const tot = chips.reduce((a, b) => a + b, 0), pot = inFor.reduce((a, b) => a + b, 0), val = pot / tot;
    const net$ = c.money === 'chips' ? chips.map((x, i) => x * val - inFor[i]) : chips.map((x, i) => x - inFor[i] + (c.money === 'tab' ? house / 4 : 0)), order = [0, 1, 2, 3].sort((x, y) => net$[y] - net$[x]);
    o.chipVal.push(val); o.houseEnd.push(house); o.paidOut += chips.reduce((s, x) => s + x * val, 0); o.pot += pot;
    if (lead9 >= 0) { o.leadN++; if (order[0] === lead9) o.leadHolds++; }
    if (order[0] !== lead15) o.late++; if (order[0] === last9 || order[1] === last9) o.last2++;
    if (golf.indexOf(Math.max(...golf)) === order[0]) o.golfWins++;
    for (let i = 0; i < 4; i++) { o.fin.push(net$[i]); o.gv += golf[i] ** 2; o.tv += net$[i] ** 2; o.mean[i] += net$[i] / N; o.othersMove.push(net$[i] - (chips[i] - inFor[i])); }
  }
  for (const k of ['fin', 'chipVal', 'favLay', 'othersMove', 'holeLoss', 'houseEnd']) o[k].sort((a, b) => a - b);
  return o;
}
const $ = (x) => (x < 0 ? '-$' : '+$') + Math.abs(x).toFixed(0);
function show(label, c) {
  const o = sim(c);
  console.log(`\n${label}`);
  console.log(`   usual night ${$(q(o.fin, 0.05))} to ${$(q(o.fin, 0.95))} · goes broke ${(100 * o.bust / N / 4).toFixed(1)}% · fair by golfer [${o.mean.map((x) => (x >= 0 ? '+' : '') + x.toFixed(2)).join(' ')}]`);
  console.log(`   golf is ${(100 * Math.min(1, o.gv / o.tv)).toFixed(0)}% of the result · best golfer of the day wins the money ${(100 * o.golfWins / N).toFixed(0)}%`);
  console.log(`   last at the turn → top two ${(100 * o.last2 / N).toFixed(0)}% · winner changes after 15: ${(100 * o.late / N).toFixed(0)}% · lead changes ${(o.lead / N).toFixed(1)} · catch-up call-outs ${(o.calls / N).toFixed(1)} a round`);
  console.log(`   a chip is worth $${q(o.chipVal, 0.05).toFixed(2)} to $${q(o.chipVal, 0.95).toFixed(2)} at the end (lowest ever $${o.chipVal[0].toFixed(2)}) · other people's bets move your payout by ${$(q(o.othersMove, 0.05))} to ${$(q(o.othersMove, 0.95))} · paid out $${(o.paidOut / N).toFixed(2)} of $${(o.pot / N).toFixed(2)} put in · doubters pay each player $${(o.doubt$ / N / 4).toFixed(2)} a round`);
  console.log(`   the favorite risks $${q(o.favLay, 0.5).toFixed(2)} on a typical hole, $${q(o.favLay, 0.9).toFixed(2)} on 1 hole in 10, most ever $${o.favLay[o.favLay.length - 1].toFixed(2)}`);
}

function show3(label, c) {
  const o = sim(c); o.hit.sort((a, b) => a - b);
  console.log(label.padEnd(34), `leader loses a call-out ${(o.callWin / N).toFixed(1)}x a round: usually $${o.hit.length ? q(o.hit, 0.5).toFixed(2) : '0'}, 1 in 10 is $${o.hit.length ? q(o.hit, 0.9).toFixed(2) : '0'}+, most $${o.hit.length ? o.hit[o.hit.length - 1].toFixed(2) : '0'} · a $5+ hit happens in 1 round of ${o.big ? (N / o.big).toFixed(0) : '-'} · costs the leader $${(o.tax / N).toFixed(2)} a round net · leader at the turn still wins ${(100 * o.leadHolds / o.leadN).toFixed(0)}% · last at the turn → top two ${(100 * o.last2 / N).toFixed(0)}% · winner changes after 15: ${(100 * o.late / N).toFixed(0)}% · fair [${o.mean.map((x) => (x >= 0 ? '+' : '') + x.toFixed(2)).join(' ')}]`);
}
show3('no catch-up', { catchUp: false });
show3('no cap (most $7.62)', { callCap: Infinity });
show3('leader never risks more than $5', { callCap: 5 });
show3('never more than $4', { callCap: 4 });
show3('never more than $3', { callCap: 3 });
show3('flat: always $1 to win $2', { callCap: 2 });

console.log('\n=== THE AGREED RULES ===');
show('$20 buy-in, $2 matchup, $1 bets, doubters pay half, catch-up on the back nine ($5+ behind, win pays double, cap $5)', {});
show('same, bets random but nobody uses the catch-up', { catchUp: false });

console.log('\n=== THREE WAYS TO RUN THE MONEY (same rules otherwise) ===');
function showM(label, c) {
  const o = sim(c);
  console.log(`\n${label}`);
  console.log(`   usual night ${$(q(o.fin, 0.05))} to ${$(q(o.fin, 0.95))} · goes broke ${(100 * o.bust / N / 4).toFixed(1)}% · fair by golfer [${o.mean.map((x) => (x >= 0 ? '+' : '') + x.toFixed(2)).join(' ')}]`);
  console.log(`   golf is ${(100 * Math.min(1, o.gv / o.tv)).toFixed(0)}% of the result · best golfer of the day wins the money ${(100 * o.golfWins / N).toFixed(0)}% · last at the turn → top two ${(100 * o.last2 / N).toFixed(0)}% · winner changes after 15: ${(100 * o.late / N).toFixed(0)}%`);
  console.log(`   a player's worst holes: 1 hole in 20 costs $${q(o.holeLoss, 0.95).toFixed(2)}+, 1 in 100 costs $${q(o.holeLoss, 0.99).toFixed(2)}+, most ever $${o.holeLoss[o.holeLoss.length - 1].toFixed(2)}`);
  if (c.money !== 'bookie') console.log(`   the house ends the round at $${q(o.houseEnd, 0.5).toFixed(2)} typically ($${q(o.houseEnd, 0.05).toFixed(2)} to $${q(o.houseEnd, 0.95).toFixed(2)}), so each player's share is $${(q(o.houseEnd, 0.5) / 4).toFixed(2)} ($${(q(o.houseEnd, 0.05) / 4).toFixed(2)} to $${(q(o.houseEnd, 0.95) / 4).toFixed(2)})`);
}
showM('A. chips: the pot is split by chip count (the brief)', { money: 'chips' });
showM('B. the tab: plain dollars, the house result is split four ways at the end', { money: 'tab' });
showM('B2. the tab, doubters pay nothing (a losing bet goes to the house whole)', { money: 'tab', doubt: 0 });
showM('C. no house: the player you bet against covers your bet, and keeps it if you lose', { money: 'bookie' });

console.log('\n=== NO HOUSE, sized down ===');
showM('C. no house, $2 matchup, $1 bets', { money: 'bookie' });
showM('C1. no house, $1.50 matchup, $1 bets', { money: 'bookie', unit: 1.5 });
showM('C2. no house, $1 matchup, $1 bets', { money: 'bookie', unit: 1 });
showM('C3. no house, $1 matchup, $1 bets, $30 buy-in', { money: 'bookie', unit: 1, buyIn: 30 });

console.log('\n=== THE RULE NOW (Andrew, Dec 4): NO HOUSE. $1 matchup, $1 bets against the player in that matchup ===');
const NOW = { money: 'bookie', unit: 1 };
show('$20 buy-in, $1 matchup, $1 bets covered by the player bet against, catch-up on the back nine', NOW);
showM('per-hole swings', NOW);
show3('call-outs, no house', NOW);
{ const o = sim(NOW), gain = o.holeLoss.map((x) => -x).sort((a, b) => a - b), abs = o.holeLoss.map(Math.abs).sort((a, b) => a - b);
  console.log(`   a player's best holes: 1 hole in 20 wins $${q(gain, 0.95).toFixed(2)}+, 1 in 100 wins $${q(gain, 0.99).toFixed(2)}+ · a typical hole moves a player by $${q(abs, 0.5).toFixed(2)}`); }
