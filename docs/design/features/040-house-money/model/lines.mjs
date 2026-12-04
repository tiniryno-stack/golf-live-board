// What would the posted lines look like? Same score model as the sim (your group's real spread).
const phi = (x) => { const t = 1 / (1 + 0.2316419 * Math.abs(x)); const d = 0.3989423 * Math.exp(-x * x / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
const am = (p) => { const r = p >= 0.5 ? -100 * p / (1 - p) : 100 * (1 - p) / p; const v = Math.round(Math.abs(r) / 5) * 5; return Math.abs(v - 100) < 3 ? 'EVEN' : (r < 0 ? '-' : '+') + v; };
// a = better golfer. gap = strokes a round between them, shot = strokes b gets on this hole, form = a's strokes/hole better than usual today
function line(ma, mb, sda, sdb, shot, formA = 0) {
  const mu = (ma - formA) - (mb - shot), s = Math.sqrt(sda * sda + sdb * sdb + 1 / 6);
  const w = phi((-0.5 - mu) / s), t = phi((0.5 - mu) / s) - w, l = 1 - w - t, p = w / (w + l);
  return { w, t, l, p, a: am(p), b: am(1 - p) };
}
const P = { A: [0.6, 0.85, 11], B: [1.1, 0.95, 20], C: [1.5, 1.05, 27], D: [2.0, 1.15, 36] };
const show = (x, y, shot, form = 0) => { const r = line(P[x][0], P[y][0], P[x][1], P[y][1], shot, form); return `${x} ${r.a.padStart(5)}  ${y} ${r.b.padStart(5)}   (${x} wins ${(100 * r.w).toFixed(0)}%, tie ${(100 * r.t).toFixed(0)}%, ${y} wins ${(100 * r.l).toFixed(0)}%)`; };
console.log('Foursome: A shoots ~11 over, B ~20, C ~27, D ~36\n');
console.log('A v B, no shot on this hole   ', show('A', 'B', 0));
console.log('A v B, B gets a shot          ', show('A', 'B', 1));
console.log('A v C, C gets a shot (16 of 18)', show('A', 'C', 1));
console.log('A v C, no shot (2 of 18)      ', show('A', 'C', 0));
console.log('A v D, D gets 1 shot          ', show('A', 'D', 1));
console.log('A v D, D gets 2 shots         ', show('A', 'D', 2));
console.log('C v D, no shot                ', show('C', 'D', 0));
console.log('C v D, D gets a shot          ', show('C', 'D', 1));
console.log('\nGross (no strokes at all): A v D', show('A', 'D', 0));
// form: today's level = handicap + what the round has shown so far, shrunk. tau = how much a golfer's day varies (strokes a hole)
const tau = 0.2, shrink = (n) => n * tau * tau / (n * tau * tau + 1);
console.log('\nHow much a hot round moves the line (A v B, B gets a shot):');
for (const [n, beat] of [[0, 0], [6, 3], [9, 4], [9, 6], [14, 6], [9, -5]]) { const f = shrink(n) * beat / Math.max(1, n); console.log(`  after ${String(n).padStart(2)} holes, A is ${beat >= 0 ? beat + ' better' : -beat + ' worse'} than usual →`, show('A', 'B', 1, f)); }
