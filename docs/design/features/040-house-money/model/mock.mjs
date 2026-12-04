// A worked example of the rule as it stands (Dec 4): NO HOUSE. $1 matchup at the line, one $1 bet against the
// player in the other matchup. Lines use hole difficulty and today's form (BRIEF §7). Every payment is rounded to
// the cent. Golfers are made up: Andrew ~11 over, Sean ~20, Mike ~27, Chuck ~36.
const phi = (x) => { const t = 1 / (1 + 0.2316419 * Math.abs(x)); const d = 0.3989423 * Math.exp(-x * x / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
const names = ['Andrew', 'Sean', 'Mike', 'Chuck'], m = [0.6, 1.1, 1.5, 2.0], sd = [0.85, 0.95, 1.05, 1.15], st = [0, 9, 16, 25];
const UNIT = 1, BET = 1, T = 0.3, CAP = 2, KM = 0.027, KS = 0.012;
const soh = (s, si) => Math.floor(s / 18) + (si <= s % 18 ? 1 : 0);
const am = (p) => (p >= 0.5 ? '-' + Math.round(100 * p / (1 - p)) : '+' + Math.round(100 * (1 - p) / p));
const r2 = (x) => Math.round(x * 100) / 100;
const $ = (x) => (x < 0 ? '-$' : '$') + Math.abs(x).toFixed(2);
const sg = (x) => (x < 0 ? '−$' : '+$') + Math.abs(x).toFixed(2);
const stack = [20, 20, 20, 20], miss = [0, 0, 0, 0]; let played = 0;
const wm = (si) => 1 + KM * (9.5 - si), ws = (si) => 1 + KS * (9.5 - si);
const form = (i) => (played ? (played * T * T / (played * T * T + 1)) * miss[i] / played : 0);
const expect = (i, si) => (m[i] + form(i)) * wm(si);          // strokes over par this hole expects of him today
function line(a, b, si) {
  const mu = (expect(a, si) - soh(st[a], si)) - (expect(b, si) - soh(st[b], si)), s = Math.sqrt((sd[a] * ws(si)) ** 2 + (sd[b] * ws(si)) ** 2 + 1 / 6);
  const w = phi((-0.5 - mu) / s), l = 1 - phi((0.5 - mu) / s); return w / (w + l);
}
const record = (gross, par, si) => { for (let i = 0; i < 4; i++) miss[i] += Math.max(-CAP, Math.min(CAP, gross[i] - par - m[i] * wm(si))); played++; };
const move = (from, to, amt, d) => { stack[from] = r2(stack[from] - amt); stack[to] = r2(stack[to] + amt); d[from] = r2(d[from] - amt); d[to] = r2(d[to] + amt); };

function hole(n, si, par, matchups, gross, bets) {
  console.log(`\n=== HOLE ${n} (par ${par}, handicap hole ${si}) ===`);
  const net = gross.map((g, i) => g - soh(st[i], si)), d = [0, 0, 0, 0];
  console.log('strokes here: ' + names.map((x, i) => `${x} ${soh(st[i], si)}`).join(', '));
  for (const [a, b] of matchups) {
    const p = line(a, b, si), dog = p < 0.5 ? a : b, fav = dog === a ? b : a, pd = Math.min(p, 1 - p), lay = r2(UNIT * (1 - pd) / pd);
    console.log(`\n${names[a]} ${am(p)}  v  ${names[b]} ${am(1 - p)}   (${names[dog]} risks ${$(UNIT)} to win ${$(lay)} · ${names[fav]} risks ${$(lay)} to win ${$(UNIT)})`);
    console.log(`  scores: ${names[a]} ${gross[a]} (net ${net[a]}), ${names[b]} ${gross[b]} (net ${net[b]})`);
    const win = net[a] < net[b] ? a : net[a] > net[b] ? b : -1, lose = win === a ? b : a;
    if (win < 0) console.log('  tie: nothing moves on the matchup, bets come back');
    else { const amt = win === dog ? lay : UNIT; move(lose, win, amt, d); console.log(`  matchup: ${names[lose]} pays ${names[win]} ${$(amt)}`); }
    for (const [who, on] of bets.filter(([, on]) => on === a || on === b)) {
      const ps = on === a ? p : 1 - p, opp = on === a ? b : a, pay = r2(BET * (1 - ps) / ps);
      const tag = `${names[who]}'s $1 on ${names[on]} (${am(ps)}, against ${names[opp]}: $1 to win ${$(pay)})`;
      if (win < 0) console.log(`  bet: ${tag}: back`);
      else if (win === on) { move(opp, who, pay, d); console.log(`  bet: ${tag}: wins. ${names[opp]} pays ${names[who]} ${$(pay)}`); }
      else { move(who, opp, BET, d); console.log(`  bet: ${tag}: loses. ${names[opp]} keeps the $1`); }
    }
  }
  record(gross, par, si);
  console.log('\non this hole:  ' + names.map((x, i) => `${x} ${sg(d[i])}`).join(' · '));
  console.log('stacks now:    ' + names.map((x, i) => `${x} ${$(stack[i])}`).join(' · ') + ` · total ${$(stack.reduce((a, b) => a + b, 0))}`);
}

console.log('=== HOLE 1 (par 4, handicap hole 11): the warm-up. Nothing counts; the lines for hole 2 are open ===');
{ const g = [4, 5, 6, 6]; console.log('scores: ' + names.map((x, i) => `${x} ${g[i]}`).join(', ')); record(g, 4, 11); }
const P2 = line(0, 1, 7);
hole(2, 7, 4, [[0, 1], [2, 3]], [3, 5, 5, 7], [[2, 0], [3, 1], [0, 3], [1, 3]]);
hole(3, 14, 4, [[0, 2], [1, 3]], [4, 5, 4, 6], [[1, 0], [3, 2], [0, 1], [2, 3]]);

// a bad hole: the favorite loses his matchup with both bets against him
console.log('\n=== WHAT A BAD HOLE LOOKS LIKE (the same hole 2, if both Mike and Chuck had bet on Andrew) ===');
{ const lay = r2((1 - P2) / P2);
  console.log(`Andrew ${am(P2)} beats Sean ${am(1 - P2)}: Sean pays Andrew ${$(lay)} for the matchup, ${$(lay)} to Mike and ${$(lay)} to Chuck = ${$(r2(3 * lay))} on one hole.`);
  console.log(`If Sean had won instead: $1 from Andrew, and he keeps both $1 bets = +$3.00.`); }

// catch-up example
console.log('\n=== LATER: HOLE 12 (par 4, handicap hole 16), a catch-up call-out ===');
{ const si = 16, p = line(3, 0, si), dog = p < 0.5, risk = dog ? 1 : r2(p / (1 - p)), win = r2(Math.min(5, (dog ? (1 - p) / p : 1) * 2));
  console.log(`say Andrew leads at +$9.40 and Chuck is alone in last at -$8.10 (so $5+ behind)`);
  console.log(`line (with the form from holes 1 to 3): Chuck ${am(p)} v Andrew ${am(1 - p)}. Chuck puts up ${$(risk)} of new money. A normal win would pay ${$(r2(dog ? (1 - p) / p : 1))}; the catch-up doubles it to ${$(win)} (cap $5).`);
  console.log(`  Chuck wins the hole → Andrew pays him ${$(win)} · Andrew wins → he keeps Chuck's ${$(risk)} · tie → back`); }

// the end
console.log('\n=== THE END: nothing to adjust ===');
{ const c = [32.4, 22.6, 19.4, 9.6], inFor = [20, 20, 20, 24], fin = c.map((x, i) => r2(x - inFor[i]));
  console.log(`say the stacks end: ${names.map((x, i) => `${x} ${$(c[i])}`).join(' · ')} = ${$(c.reduce((a, b) => a + b, 0))}`);
  console.log(`money put in: 4 × $20 + Chuck's $4 of catch-up money = ${$(inFor.reduce((a, b) => a + b, 0))}. Same total: every dollar only moved between players.`);
  console.log(names.map((x, i) => `${x}: ${$(c[i])} − ${$(inFor[i])} in = ${sg(fin[i])}`).join('\n'));
  console.log('who pays whom: Chuck → Andrew $12.40 · Chuck → Sean $2.00 · Mike → Sean $0.60'); }
