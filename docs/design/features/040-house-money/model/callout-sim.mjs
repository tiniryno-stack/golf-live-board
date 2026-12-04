// Call-outs: Monte Carlo of rule sets. Calibrated on the group's real rounds
// (36 player-rounds: +1.39 a hole on average, best +0.22, worst +3.17, per-hole SD ~1.0, gross tie rate 26%).
// Usage: node callout-sim.mjs [rounds]

const N = Number(process.argv[2] || 20000);

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let R = rng(7);
const gauss = () => { let u = 0, v = 0; while (!u) u = R(); v = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const phi = (x) => { const t = 1 / (1 + 0.2316419 * Math.abs(x)); const d = 0.3989423 * Math.exp(-x * x / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const strokesOnHole = (s, si) => Math.floor(s / 18) + (si <= s % 18 ? 1 : 0);

const F = 0.30;   // share of a hole's luck you can see after the tee shots
const G = 0.15;   // share only the player knows (lie, nerves, the club in hand)

export const LINEUPS = {
  spread: { m: [0.6, 1.1, 1.5, 2.0], sd: [0.85, 0.95, 1.05, 1.15] },
  even:   { m: [1.2, 1.3, 1.4, 1.5], sd: [0.95, 1.0, 1.0, 1.05] },
};

const BASE = { tie: 'push', duck: ['flat', 1], stakes: [1, 2, 3], doubleBack: false, supply: ['unlimited'], info: 'tee', pileOn: false, base: true, baseScale: 1, strokes: 'full', line: 'none' };

function makeSim(cfg, lineup, strat = ['smart', 'smart', 'smart', 'smart']) {
  const { m, sd } = lineup;
  const full = m.map((x) => Math.round(18 * x));
  const low = Math.min(...full);
  const st = full.map((x) => x - low);
  const K = cfg.info === 'tee' ? 1 : 0;
  const duckCost = (s) => cfg.duck[0] === 'free' ? 0 : cfg.duck[0] === 'flat' ? Math.min(cfg.duck[1], s) : cfg.duck[1] * s;

  // challenger a's edge per unit stake over b, as viewer v sees it
  function edge(h, a, b, v) {
    const so = (i) => cfg.strokes === 'none' ? 0 : h.so[i];
    const known = (i) => sd[i] * (Math.sqrt(F) * h.T[i] * K + (v === i ? Math.sqrt(G) * h.P[i] * K : 0));
    const left = (i) => sd[i] * sd[i] * (1 - F * K - (v === i ? G * K : 0));
    const mu = (m[a] - so(a) + known(a)) - (m[b] - so(b) + known(b));
    const s = Math.sqrt(left(a) + left(b) + 1 / 6);
    const pW = phi((-0.5 - mu) / s), pT = phi((0.5 - mu) / s) - pW, pL = 1 - pW - pT;
    const qL = cfg.tie === 'defender' ? pL + pT : pL;
    const [wa, wb] = line(h, a, b);
    return pW * wa - qL * wb;
  }
  // the app's line: what each side wins per point staked, priced before anyone hits (handicaps + who gets a shot here)
  function line(h, a, b) {
    if (cfg.line !== 'odds') return [1, 1];
    const so = (i) => cfg.strokes === 'none' ? 0 : h.so[i];
    const mu = (m[a] - so(a)) - (m[b] - so(b));
    const s = Math.sqrt(sd[a] * sd[a] + sd[b] * sd[b] + 1 / 6);
    const pW = phi((-0.5 - mu) / s), pT = phi((0.5 - mu) / s) - pW, pL = 1 - pW - pT;
    const qL = cfg.tie === 'defender' ? pL + pT : pL;
    return [2 * qL / (pW + qL), 2 * pW / (pW + qL)];
  }
  // responder's pick given the challenger's edge E as the responder believes it
  function respond(E, s, kind) {
    if (kind === 'naive') return 'accept';
    let best = 'accept', val = -s * E;
    if (kind !== 'proud' && -duckCost(s) > val) { best = 'duck'; val = -duckCost(s); }
    if (cfg.doubleBack) { const dv = E >= -0.5 ? -2 * s * E : s; if (dv > val + 1e-9) { best = 'double'; val = dv; } }
    return best;
  }
  function callValue(E, s) {
    const r = respond(E, s, 'smart');
    return r === 'duck' ? duckCost(s) : r === 'accept' ? s * E : Math.max(2 * s * E, -s);
  }

  const stats = { rounds: 0, calls: 0, played: 0, ducks: 0, doubles: 0, dblDucks: 0, stakeSum: 0, piles: 0, sweeps: 0, carries: 0,
    duel: [0, 0, 0, 0], duelSq: [0, 0, 0, 0], worst: [], leadChanges: 0, lateWinner: 0, lastTop2: 0, decided: 0, strokeCalls: 0,
    baseVar: 0, totVar: 0, calib: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]] };
  let evPool = null;   // sorted best-call values per player-hole (from the warm-up), for timing scarce call-outs

  function round(collect) {
    const si = shuffle([...Array(18)].map((_, i) => i + 1));
    const duel = [0, 0, 0, 0], base = [0, 0, 0, 0];
    let tokens = [0, 0, 0, 0];
    const sup = cfg.supply;
    const refill = () => { tokens = [0, 1, 2, 3].map(() => sup[0] === 'unlimited' ? Infinity : sup[1]); };
    refill();
    let carried = [];
    let leader = null, leadAt15 = null, lastAt9 = null;
    for (let hole = 0; hole < 18; hole++) {
      if (hole === 9 && (sup[0] === 'perNine' || sup[0] === 'trail')) refill();
      const h = { T: [gauss(), gauss(), gauss(), gauss()], P: [gauss(), gauss(), gauss(), gauss()], so: st.map((s) => strokesOnHole(s, si[hole])) };
      const net = [0, 1, 2, 3].map((i) => {
        const z = m[i] + sd[i] * (Math.sqrt(F) * h.T[i] + Math.sqrt(G) * h.P[i] + Math.sqrt(1 - F - G) * gauss());
        return Math.max(-2, Math.round(z)) - (cfg.strokes === 'none' ? 0 : h.so[i]);
      });
      const tot = () => [0, 1, 2, 3].map((i) => duel[i] + (cfg.base ? base[i] : 0));
      const duels = carried.map((d) => ({ ...d })); carried = [];
      const busy = new Set(duels.map((d) => d.a + '-' + d.b));
      const pairBusy = (a, b) => busy.has(a + '-' + b) || busy.has(b + '-' + a);
      const t0 = tot(), minT = Math.min(...t0);
      const trailer = sup[0] === 'trail' && t0.filter((x) => x === minT).length === 1 ? t0.indexOf(minT) : -1;
      const holesLeft = sup[0] === 'perRound' ? 18 - hole : (hole < 9 ? 9 - hole : 18 - hole);

      for (const a of shuffle([0, 1, 2, 3])) {
        const free = a === trailer;
        if (!free && tokens[a] <= 0) continue;
        let pick = null;
        if (strat[a] === 'naive') {
          const p = sup[0] === 'unlimited' ? 0.5 : Math.min(1, tokens[a] / holesLeft);
          const opts = [0, 1, 2, 3].filter((b) => b !== a && !pairBusy(a, b));
          if (opts.length && (free || R() < p)) pick = { b: opts[Math.floor(R() * opts.length)], s: cfg.stakes[Math.floor(R() * cfg.stakes.length)], v: 0 };
        } else {
          for (const b of [0, 1, 2, 3]) {
            if (b === a || pairBusy(a, b)) continue;
            const E = edge(h, a, b, a);
            for (const s of cfg.stakes) { const v = callValue(E, s) + R() * 1e-6; if (!pick || v > pick.v) pick = { b, s, v }; }   // equal value = pick at random, not by seat
          }
          if (collect && pick) collect.push(pick.v);
          let th = 0.02;
          if (pick && !free && tokens[a] !== Infinity && evPool) {
            const q = Math.max(0, 1 - tokens[a] / holesLeft);
            th = Math.max(0.02, evPool[Math.min(evPool.length - 1, Math.floor(q * evPool.length))]);
          }
          if (!pick || pick.v < th) pick = null;
        }
        if (!pick) continue;
        if (!free) tokens[a] -= 1;
        const { b, s } = pick;
        stats.calls++;
        if (h.so[a] > h.so[b]) stats.strokeCalls++;
        busy.add(a + '-' + b);
        // pile-on: the others may join against b at the same stake
        const gang = [a];
        if (cfg.pileOn) for (const k of shuffle([0, 1, 2, 3])) {
          if (k === a || k === b || pairBusy(k, b) || strat[k] === 'naive') continue;
          if (cfg.pileCost && k !== trailer && tokens[k] <= 0) continue;
          if (edge(h, k, b, k) > (cfg.pileCost ? 0.3 : 0.15)) { gang.push(k); busy.add(k + '-' + b); if (cfg.pileCost && k !== trailer) tokens[k] -= 1; }
        }
        if (gang.length > 1) {
          stats.piles++;
          // b answers once for everyone: take them all on (a sweep pays double) or duck them all
          let acc = 0, pSweep = 1;
          for (const k of gang) { const E = edge(h, k, b, b); acc += -s * E; pSweep *= Math.max(0, (1 - E) / 2); }
          acc += pSweep * s * gang.length;
          if (strat[b] === 'smart' && -duckCost(s) * gang.length > acc) { stats.ducks++; for (const k of gang) { duel[k] += duckCost(s); duel[b] -= duckCost(s); } }
          else { stats.played++; stats.stakeSum += s; duels.push({ gang, b, s, pile: true, lines: gang.map((k) => line(h, k, b)) }); }
          continue;
        }
        const r = respond(edge(h, a, b, b), s, strat[b]);
        if (r === 'duck') { stats.ducks++; duel[a] += duckCost(s); duel[b] -= duckCost(s); continue; }
        if (r === 'double') {
          stats.doubles++;
          const Ea = edge(h, a, b, a);
          if (strat[a] !== 'naive' && strat[a] !== 'proud' && 2 * s * Ea < -s) { stats.dblDucks++; duel[a] -= s; duel[b] += s; continue; }
          stats.played++; stats.stakeSum += 2 * s; { const [wa, wb] = line(h, a, b); duels.push({ a, b, s: 2 * s, carries: 0, pred: null, wa, wb }); } continue;
        }
        stats.played++; stats.stakeSum += s;
        { const [wa, wb] = line(h, a, b); duels.push({ a, b, s, carries: 0, pred: edge(h, a, b, a), wa, wb }); }
      }

      // settle
      for (const d of duels) {
        if (d.pile) {
          const res = d.gang.map((k) => net[d.b] < net[k] ? 1 : net[d.b] > net[k] ? -1 : (cfg.tie === 'defender' ? 1 : 0));
          const sweep = res.every((x) => x === 1);
          if (sweep) stats.sweeps++;
          d.gang.forEach((k, i) => { const [wa, wb] = d.lines[i]; const pay = res[i] === 1 ? d.s * wb * (sweep ? cfg.sweep ?? 2 : 1) : res[i] === -1 ? -d.s * wa : 0; duel[d.b] += pay; duel[k] -= pay; });
          continue;
        }
        let w = net[d.a] < net[d.b] ? 1 : net[d.a] > net[d.b] ? -1 : 0;
        if (d.pred != null && cfg.tie !== 'defender') { const k = Math.max(0, Math.min(4, Math.floor((d.pred + 0.1) / 0.2))); stats.calib[k][0] += w; stats.calib[k][1]++; }
        if (w === 0) {
          if (cfg.tie === 'defender') w = -1;
          else if (cfg.tie === 'again' && hole < 17 && d.carries < 1) { stats.carries++; carried.push({ a: d.a, b: d.b, s: d.s, carries: 1, pred: null, wa: 1, wb: 1 }); continue; }
          else if (cfg.tie === 'carry' && hole < 17 && d.carries < 2) { stats.carries++; carried.push({ a: d.a, b: d.b, s: d.s * 2, carries: d.carries + 1, pred: null, wa: 1, wb: 1 }); continue; }
        }
        const pay = w === 1 ? d.s * d.wa : w === -1 ? -d.s * d.wb : 0;
        duel[d.a] += pay; duel[d.b] -= pay;
      }
      // split point: 1 point to the low net, ties split it (shown zero-sum: minus the 1/4 everyone averages)
      const lo = Math.min(...net), k = net.filter((x) => x === lo).length;
      for (let i = 0; i < 4; i++) base[i] += cfg.baseScale * ((net[i] === lo ? 1 / k : 0) - 0.25);

      const t = tot(), mx = Math.max(...t), lead = t.filter((x) => x === mx).length === 1 ? t.indexOf(mx) : null;
      if (lead != null && leader != null && lead !== leader) stats.leadChanges++;
      if (lead != null) leader = lead;
      if (hole === 14) leadAt15 = leader;
      if (hole === 8) { const mn = Math.min(...t); lastAt9 = t.indexOf(mn); }
      if (hole === 17) {
        const order = [0, 1, 2, 3].sort((x, y) => t[y] - t[x]);
        if (order[0] !== leadAt15) stats.lateWinner++;
        if (order[0] === lastAt9 || order[1] === lastAt9) stats.lastTop2++;
      }
    }
    if (!collect) {
      stats.rounds++;
      for (let i = 0; i < 4; i++) { stats.duel[i] += duel[i]; stats.duelSq[i] += duel[i] * duel[i]; stats.baseVar += base[i] * base[i]; stats.totVar += (base[i] + duel[i]) ** 2; }
      stats.worst.push(Math.min(...duel));
    }
  }
  return {
    run(n) {
      if (cfg.supply[0] !== 'unlimited' && strat.includes('smart') || strat.includes('proud')) { const pool = []; const keep = cfg.supply; cfg = { ...cfg, supply: ['unlimited'] }; for (let i = 0; i < 1500; i++) round(pool); cfg = { ...cfg, supply: keep }; evPool = pool.sort((x, y) => x - y); for (const k of ['calls', 'played', 'ducks', 'doubles', 'dblDucks', 'stakeSum', 'piles', 'sweeps', 'carries', 'leadChanges', 'lateWinner', 'lastTop2', 'strokeCalls']) stats[k] = 0; stats.calib = stats.calib.map(() => [0, 0]); }
      for (let i = 0; i < n; i++) round(null);
      const s = stats, r = s.rounds;
      s.worst.sort((x, y) => x - y);
      return {
        calls: s.calls / r, played: s.played / r, duckPct: s.calls ? 100 * s.ducks / s.calls : 0, dblPct: s.calls ? 100 * s.doubles / s.calls : 0,
        avgStake: s.played ? s.stakeSum / s.played : 0, piles: s.piles / r, sweeps: s.sweeps / r, carries: s.carries / r,
        mean: s.duel.map((x) => x / r), sd: s.duel.map((x, i) => Math.sqrt(s.duelSq[i] / r - (x / r) ** 2)),
        worst5: s.worst[Math.floor(0.05 * r)], leadChanges: s.leadChanges / r, lateWinner: 100 * s.lateWinner / r, lastTop2: 100 * s.lastTop2 / r,
        strokeCallPct: s.calls ? 100 * s.strokeCalls / s.calls : 0, duelShare: 100 * (1 - s.baseVar / s.totVar),
        calib: s.calib.map(([w, n]) => n ? (w / n).toFixed(2) : '-'),
      };
    },
  };
}

const f1 = (x) => (x >= 0 ? ' ' : '') + x.toFixed(1);
const f2 = (x) => (x >= 0 ? '+' : '') + x.toFixed(2);
function line(label, o) {
  console.log(label.padEnd(34), `calls ${f1(o.calls)}  played ${f1(o.played)}  duck ${o.duckPct.toFixed(0).padStart(2)}%  dbl ${o.dblPct.toFixed(0).padStart(2)}%  stake ${o.avgStake.toFixed(1)}  ` +
    `swing ±${(o.sd.reduce((a, b) => a + b) / 4).toFixed(1)}  bad day ${f1(o.worst5)}  lead chg ${o.leadChanges.toFixed(1)}  late win ${o.lateWinner.toFixed(0)}%  last→top2 ${o.lastTop2.toFixed(0)}%  ` +
    `fair [${o.mean.map(f2).join(' ')}]  duels ${o.duelShare.toFixed(0)}% of result`);
}
function run(label, over, lineup = 'spread', strat) { R = rng(7); const o = makeSim({ ...BASE, ...over }, LINEUPS[lineup], strat).run(N); line(label, o); return o; }


const which = process.argv[3] || 'all';
const L = { line: 'odds' };
if (which === 'all' || which === 'line') {
  console.log(`\n== ${N} rounds each · foursome about 11 / 20 / 27 / 36 over · everyone plays smart ==`);
  console.log('fair = average call-out points a round for [best … worst] golfer');
  console.log('\n-- A. does it need a line? (3 per nine, duck = 1, tie = push) --');
  run('gross, no line', { supply: ['perNine', 3], strokes: 'none' });
  run('net, no line', { supply: ['perNine', 3] });
  run('net + the app sets the payout', { supply: ['perNine', 3], ...L });
  run('same, even foursome', { supply: ['perNine', 3], ...L }, 'even');
}
if (which === 'all' || which === 'core') {
  const c = { ...L, supply: ['perNine', 3] };
  console.log('\n-- B. what ducking costs (with the line, 3 per nine, tie = push, stakes 1-3) --');
  run('duck free', { ...c, duck: ['free'] });
  run('duck costs 1 (flat)', { ...c, duck: ['flat', 1] });
  run('duck costs half the stake', { ...c, duck: ['frac', 0.5] });
  run('duck costs the whole stake', { ...c, duck: ['frac', 1] });
  console.log('\n-- C. ties (duck = half) --');
  const d = { ...c, duck: ['frac', 0.5] };
  run('tie = push', { ...d, tie: 'push' });
  run('tie = called-out player wins', { ...d, tie: 'defender' });
  run('tie = rolls on, doubled', { ...d, tie: 'carry' });
  console.log('\n-- D. how many call-outs (duck = half, tie = called-out wins) --');
  const e = { ...L, duck: ['frac', 0.5], tie: 'defender' };
  run('unlimited', { ...e });
  run('1 per nine', { ...e, supply: ['perNine', 1] });
  run('2 per nine', { ...e, supply: ['perNine', 2] });
  run('3 per nine', { ...e, supply: ['perNine', 3] });
  run('4 per nine', { ...e, supply: ['perNine', 4] });
  run('6 for the round', { ...e, supply: ['perRound', 6] });
  run('2 per nine + last place free', { ...e, supply: ['trail', 2] });
  run('3 per nine + last place free', { ...e, supply: ['trail', 3] });
  console.log('\n-- E. double it back / timing / pile-on / stakes (2 per nine + last place free) --');
  const g = { ...e, supply: ['trail', 2] };
  run('as above', g);
  run('+ double it back', { ...g, doubleBack: true });
  run('+ pile-on, sweep pays double', { ...g, pileOn: true });
  run('+ pile-on, sweep pays 1.5x', { ...g, pileOn: true, sweep: 1.5 });
  run('stakes always 2', { ...g, stakes: [2] });
  run('stakes 1-5', { ...g, stakes: [1, 2, 3, 4, 5] });
  run('must call before anyone hits', { ...g, info: 'blind' });
  console.log('\n-- F. how much the golf itself counts (same rules; "duels x% of result") --');
  run('hole worth 1 (split point)', { ...g, doubleBack: true, pileOn: true, sweep: 1.5 });
  run('hole worth 2', { ...g, doubleBack: true, pileOn: true, sweep: 1.5, baseScale: 2 });
  run('hole worth 4 (ante 1 each)', { ...g, doubleBack: true, pileOn: true, sweep: 1.5, baseScale: 4 });
}
if (which === 'all' || which === 'skill') {
  console.log('\n-- G. who gets farmed? (the F rules, hole worth 2) --');
  const c = { ...L, duck: ['frac', 0.5], tie: 'defender', supply: ['trail', 2], doubleBack: true, pileOn: true, sweep: 1.5, baseScale: 2 };
  run('everyone smart', c);
  for (let i = 0; i < 4; i += 3) {
    const s = ['smart', 'smart', 'smart', 'smart'];
    s[i] = 'naive'; run(`player ${i + 1} loose (random calls, never ducks)`, c, 'spread', [...s]);
    s[i] = 'proud'; run(`player ${i + 1} smart but never ducks`, c, 'spread', [...s]);
  }
  const t = ['naive', 'naive', 'naive', 'naive']; t[1] = 'smart';
  run('player 2 smart, the rest loose', c, 'spread', t);
  run('everyone loose', c, 'spread', ['naive', 'naive', 'naive', 'naive']);
}
if (which === 'debug') {
  LINEUPS.same = { m: [1.3, 1.3, 1.3, 1.3], sd: [1, 1, 1, 1] };
  LINEUPS.rev = { m: [2.0, 1.5, 1.1, 0.6], sd: [1.15, 1.05, 0.95, 0.85] };
  LINEUPS.sameSd = { m: [0.6, 1.1, 1.5, 2.0], sd: [1, 1, 1, 1] };
  const c = { line: 'odds', supply: ['perNine', 3] };
  run('identical four', c, 'same');
  run('spread, reversed seats', c, 'rev');
  run('spread, same sd', c, 'sameSd');
  run('identical, unlimited', { line: 'odds' }, 'same');
}

if (which === 'final') {
  console.log('fair = average call-out points a round for [best … worst] golfer; "duels x%" = how much of the final result comes from call-outs');
  const c = { duck: ['frac', 0.5], stakes: [2], supply: ['trail', 2], doubleBack: true, tie: 'push' };
  console.log('\n-- H. candidate: stake 2, duck costs 1, double back once, 2 per nine + last place free --');
  run('tie = push, no line', c);
  run('tie = push, with line', { ...c, line: 'odds' });
  run('tie = play it again next hole', { ...c, tie: 'again' });
  run('+ pile-on (joining costs a call-out), 2x', { ...c, tie: 'again', pileOn: true, pileCost: true });
  run('+ pile-on (joining costs one), 1.5x', { ...c, tie: 'again', pileOn: true, pileCost: true, sweep: 1.5 });
  console.log('\n-- I. how much each hole should be worth on its own --');
  const d = { ...c, tie: 'again', pileOn: true, pileCost: true };
  for (const b of [1, 2, 3, 4]) run(`hole worth ${b} to the low net`, { ...d, baseScale: b });
  console.log('\n-- J. candidate rules, hole worth 3: who gets farmed --');
  const e = { ...d, baseScale: 3 };
  run('everyone smart', e);
  run('even foursome', e, 'even');
  run('player 2 loose, never ducks', e, 'spread', ['smart', 'naive', 'smart', 'smart']);
  run('player 2 smart but never ducks', e, 'spread', ['smart', 'proud', 'smart', 'smart']);
  run('player 2 smart, the rest loose', e, 'spread', ['naive', 'smart', 'naive', 'naive']);
  run('everyone loose', e, 'spread', ['naive', 'naive', 'naive', 'naive']);
  run('no call-outs at all', { ...e, supply: ['perRound', 0] });
}
