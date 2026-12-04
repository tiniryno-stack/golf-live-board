// A worked example with the model's real lines. Golfers are made up: Andrew ~11 over, Sean ~20, Mike ~27, Chuck ~36.
const phi = (x) => { const t = 1 / (1 + 0.2316419 * Math.abs(x)); const d = 0.3989423 * Math.exp(-x * x / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
const names = ['Andrew', 'Sean', 'Mike', 'Chuck'], m = [0.6, 1.1, 1.5, 2.0], sd = [0.85, 0.95, 1.05, 1.15], st = [0, 9, 16, 25];
const soh = (s, si) => Math.floor(s / 18) + (si <= s % 18 ? 1 : 0);
const am = (p) => (p >= 0.5 ? '-' + Math.round(100 * p / (1 - p)) : '+' + Math.round(100 * (1 - p) / p));
const $ = (x) => (x < 0 ? '-$' : '$') + Math.abs(x).toFixed(2);
const chips = [20, 20, 20, 20]; let house = 0;
function line(a, b, si) { const mu = (m[a] - soh(st[a], si)) - (m[b] - soh(st[b], si)), s = Math.sqrt(sd[a] ** 2 + sd[b] ** 2 + 1 / 6); const w = phi((-0.5 - mu) / s), l = 1 - phi((0.5 - mu) / s); return w / (w + l); }
function hole(n, si, par, matchups, gross, bets) {
  console.log(`\n=== HOLE ${n} (par ${par}, handicap hole ${si}) ===`);
  const net = gross.map((g, i) => g - soh(st[i], si));
  console.log('strokes here: ' + names.map((x, i) => `${x} ${soh(st[i], si)}`).join(', '));
  for (const [a, b] of matchups) {
    const p = line(a, b, si);
    console.log(`\n${names[a]} ${am(p)}  v  ${names[b]} ${am(1 - p)}`);
    console.log(`  scores: ${names[a]} ${gross[a]} (net ${net[a]}), ${names[b]} ${gross[b]} (net ${net[b]})`);
    const win = net[a] < net[b] ? a : net[a] > net[b] ? b : -1;
    if (win < 0) console.log('  tie: matchup money back, bets back');
    else {
      const pw = win === a ? p : 1 - p, lose = win === a ? b : a, amt = pw >= 0.5 ? 2 : 2 * (1 - pw) / pw;
      chips[win] += amt; chips[lose] -= amt;
      console.log(`  matchup: ${names[win]} wins ${$(amt)} from ${names[lose]} (${pw >= 0.5 ? 'favorite wins the $2' : 'underdog risked $2'})`);
    }
    for (const [who, on] of bets.filter(([, on]) => on === a || on === b)) {
      const ps = on === a ? p : 1 - p;
      if (win < 0) { console.log(`  bet: ${names[who]} had $1 on ${names[on]} (${am(ps)}): back`); continue; }
      if (win === on) { const pay = (1 - ps) / ps; chips[who] += pay; house -= pay; console.log(`  bet: ${names[who]} had $1 on ${names[on]} (${am(ps)}): wins ${$(pay)} from the house`); }
      else { chips[who] -= 1; chips[win] += 0.5; house += 0.5; console.log(`  bet: ${names[who]} had $1 on ${names[on]} (${am(ps)}): loses $1 → 50c to ${names[win]} (he doubted him), 50c to the house`); }
    }
  }
  console.log('\nchips now: ' + names.map((x, i) => `${x} ${$(chips[i])}`).join(' · ') + ` · total ${$(chips.reduce((a, b) => a + b, 0))} (house is ${house >= 0 ? 'up' : 'down'} ${$(Math.abs(house))})`);
}
hole(2, 7, 4, [[0, 1], [2, 3]], [3, 5, 5, 7], [[2, 0], [3, 1], [0, 3], [1, 3]]);
hole(3, 14, 4, [[0, 2], [1, 3]], [4, 5, 4, 6], [[1, 0], [3, 2], [0, 1], [2, 3]]);
// catch-up example
console.log('\n=== LATER: HOLE 12 (par 4, handicap hole 16), a catch-up call-out ===');
{ const si = 16, p = line(3, 0, si), dog = p < 0.5, risk = dog ? 1 : p / (1 - p), win = Math.min(5, (dog ? (1 - p) / p : 1) * 2);
  console.log(`say Andrew leads at +$9.40 and Chuck is alone in last at -$8.10 (so $5+ behind)`);
  console.log(`line: Chuck ${am(p)} v Andrew ${am(1 - p)}. Chuck puts up ${$(risk)} of new money. A normal win would pay ${$(dog ? (1 - p) / p : 1)}; the catch-up doubles it to ${$(win)} (cap $5).`);
  console.log(`  Chuck wins the hole → Andrew pays him ${$(win)} · Andrew wins → he keeps Chuck's ${$(risk)} · tie → back`); }
// the end
console.log('\n=== THE END: the house is the four of you, split evenly ===');
{ const c = [35.2, 25.6, 22.4, 12.8], inFor = [20, 20, 20, 24], pot = inFor.reduce((a, b) => a + b, 0), tot = c.reduce((a, b) => a + b, 0), hs = pot - tot, fin = c.map((x, i) => x - inFor[i] + hs / 4);
  console.log(`say the stacks end: ${names.map((x, i) => `${x} ${$(c[i])}`).join(' · ')} = ${$(tot)}`);
  console.log(`money put in: 4 × $20 + Chuck's $4 of catch-up money = ${$(pot)}. The stacks hold ${$(tot)}, so the house is ${$(hs)}: ${$(hs / 4)} each. (A typical round: the house $12 down.)`);
  console.log(names.map((x, i) => `${x}: ${$(c[i])} stack − ${$(inFor[i])} in ${hs < 0 ? '−' : '+'} ${$(Math.abs(hs / 4))} for the house = ${(fin[i] >= 0 ? '+' : '') + fin[i].toFixed(2)}`).join('\n'));
  console.log('who pays whom: Chuck → Andrew $12.20 · Chuck → Sean $2.00 · Mike → Sean $0.60'); }
