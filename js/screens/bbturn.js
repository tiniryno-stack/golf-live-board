// bbturn.js — 040 Bet Blitz: the turn (SPEC §2.5). Full screen, three pages, after you tap Next hole on a scored hole
// (034's hole slide still runs underneath):
//   1 · What it paid     a coin flies for every dollar that moved (green when it lands on you), the total counts up
//   2 · The bets are in  you v your next opponent at the line; each bettor's initial drops into the tile he backed
//   3 · What's riding    your matchup and your bet as coin pills, best case / worst case
// Press and hold pauses (timers and CSS motion), a tap skips to the next page, "Play hole N" closes.
// Lives in its own root (#bb-turn), outside the render loop.

import { esc } from '../ui.js';
import { posOf } from '../scoring.js';
import { oppOf, otherPair, myStake, lineWin, matchWin, matchRisk, money, dollars, fmtLine, r2 } from '../betblitz.js';
import * as bbsync from '../bbsync.js';

const LAND0 = 900, GAP = 1000, HOLD_MS = 180;
const T = { root: null, app: null, pages: [], page: 0, t0: 0, el: 0, paused: false, timer: null, down: null, onDone: null };

const nm = (app, id) => (id === app.me ? 'You' : app.snapshot.playerById.get(id)?.name || '?');
const ini = (app, id) => (String(app.snapshot.playerById.get(id)?.name || '?').trim()[0] || '?').toUpperCase();
const cn = (app, id, amt, { small = false } = {}) => `<span class="bb-cn${small ? ' bb-sm' : ''}${amt > 0.004 ? ' in' : ''}"><i>${esc(ini(app, id))}</i>${money(amt, { signed: true })}</span>`;

export const isOpen = () => !!T.root;

/** Show the turn for hole h (just scored) → nh (next; null after the last hole). */
export function showTurn(app, h, nh) {
  const R = app.bb();
  if (!R || !app.me) return;
  const st = app.snapshot.settings;
  const k = posOf(st, h);
  const seenKey = `glb.seen.${app.code}.bbturn`;
  app.ui.bbTurnSeen = app.ui.bbTurnSeen || {};
  if (app.ui.bbTurnSeen[h]) return; // once per hole on this visit (Undo + Next again doesn't replay it)
  app.ui.bbTurnSeen[h] = true;
  void seenKey;
  bbsync.fetchNow();
  const pages = [];
  if (k >= 2 && R.pos[k].settled) pages.push({ kind: 'paid', k });
  if (nh != null && k + 1 <= 18) pages.push({ kind: 'bets', k: k + 1 }, { kind: 'riding', k: k + 1 });
  if (!pages.length) return;
  open(app, pages, nh);
}

function open(app, pages, nh) {
  close();
  T.app = app; T.pages = pages; T.page = 0; T.nh = nh;
  const root = document.createElement('div');
  root.id = 'bb-turn';
  root.className = 'bb-turn';
  document.body.appendChild(root);
  T.root = root;
  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointercancel', onUp);
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-bbt]');
    if (b) { e.stopPropagation(); close(); }
  });
  draw();
  T.timer = setInterval(tick, 100);
}

export function close() {
  clearInterval(T.timer);
  const was = !!T.root;
  if (T.root) T.root.remove();
  T.root = null;
  const app = T.app;
  app?.render();
  // 040 §2.7: out of money after this hole → one sheet: Buy back in · Not now
  const R = was && app?.bb?.();
  if (R && app.me && R.out[app.me] && (R.rebuys[app.me] || 0) < 1 && !app.sheet) app.openSheet('bb-rebuy', {});
}

function onDown(e) {
  if (e.target.closest('[data-bbt]')) return;
  T.down = { at: Date.now(), held: false };
  T.holdT = setTimeout(() => { if (T.down) { T.down.held = true; pause(true); } }, HOLD_MS);
}
function onUp(e) {
  clearTimeout(T.holdT);
  const d = T.down;
  T.down = null;
  if (!d) return;
  if (d.held) { pause(false); return; }
  if (e.type === 'pointerup' && !e.target.closest('[data-bbt]')) nextPage();
}
function pause(on) {
  if (!T.root) return;
  if (on && !T.paused) { T.el += Date.now() - T.t0; T.paused = true; }
  else if (!on && T.paused) { T.t0 = Date.now(); T.paused = false; }
  T.root.classList.toggle('paused', T.paused);
  const h = T.root.querySelector('.bb-hold');
  if (h) h.textContent = T.paused ? 'Paused' : 'Hold to pause';
}
const elapsed = () => T.el + (T.paused ? 0 : Date.now() - T.t0);
function nextPage() {
  if (T.page >= T.pages.length - 1) return; // the last page waits for Play hole N
  T.page++;
  draw();
}

function tick() {
  if (!T.root || T.paused) return;
  const p = T.pages[T.page];
  const e = elapsed();
  if (p.kind === 'paid' && p.coins) {
    let sum = 0;
    p.coins.forEach((c, i) => { if (e >= LAND0 + i * GAP + 700) sum = r2(sum + c.a); });
    const big = T.root.querySelector('.bb-big');
    if (big && big.dataset.v !== String(sum)) {
      big.dataset.v = String(sum);
      big.textContent = money(sum, { signed: true }) || '$0';
      big.classList.toggle('you', sum > 0.004);
    }
  }
  if (p.kind === 'bets' && e > 1500 && !p.refetched) { p.refetched = true; bbsync.fetchNow().then(() => { if (T.root && T.pages[T.page] === p) { const keep = elapsed(); draw(keep); } }); }
  if (e >= p.ms) nextPage();
}

function draw(keepEl = 0) {
  const app = T.app, p = T.pages[T.page];
  const R = app.bb();
  if (!R) { close(); return; }
  const body = p.kind === 'paid' ? paid(app, R, p) : p.kind === 'bets' ? bets(app, R, p) : riding(app, R, p);
  const prog = T.pages.map((_, i) => `<i class="${i < T.page ? 'done' : i === T.page ? 'run' : ''}"><b style="animation-duration:${i === T.page ? p.ms : 0}ms"></b></i>`).join('');
  const label = T.nh != null ? `Play hole ${T.nh}` : 'See the Board';
  T.root.innerHTML = `<div class="bb-tp" style="--el:${keepEl}ms">
    <div class="bb-prog">${prog}</div>
    <div class="bb-kick"><span>${esc(p.kicker)}</span><span class="bb-hold">${T.paused ? 'Paused' : 'Hold to pause'}</span></div>
    ${body}
    <div class="bb-flex"></div>
    <button class="btn primary big block bb-play" data-bbt="go">${esc(label)}</button></div>`;
  T.t0 = Date.now(); T.el = keepEl;
  T.root.classList.toggle('paused', T.paused);
}

// ───────────────────────────────────────────── page 1: what it paid
function itemText(app, R, P, it) {
  const o = nm(app, it.other);
  if (it.kind === 'matchup') return it.void ? 'No matchup' : it.back ? `Tied ${o}` : it.amount > 0 ? `Beat ${o} at ${fmtLine(it.line)}` : `Lost to ${o} at ${fmtLine(it.line)}`;
  if (it.kind === 'bet') return `Your ${money(R.st.bet)} on ${nm(app, it.on)}`;
  if (it.kind === 'against') return `${o} bet against you`;
  return it.amount > 0 && P.callout?.caller === app.me ? `Called out ${o}` : P.callout?.caller === app.me ? `Called out ${o}` : `${o} called you out`;
}

function paid(app, R, p) {
  const P = R.pos[p.k], me = app.me;
  const items = [...P.items[me]];
  const mb = P.bets[me];
  if (!items.some((i) => i.kind === 'bet')) items.splice(1, 0, { kind: 'none', amount: 0, text: mb === 'pass' ? 'You passed' : 'No bet' });
  const coins = items.filter((i) => Math.abs(i.amount) > 0.004).map((i) => ({ from: i.amount > 0 ? i.other : me, to: i.amount > 0 ? me : i.other, a: i.amount, it: i }));
  p.coins = coins;
  p.ms = Math.max(7000, LAND0 + coins.length * GAP + 3500);
  p.kicker = `Hole ${P.hole} · what it paid`;
  const m = items.find((i) => i.kind === 'matchup');
  const opp = oppOf(P, me);
  const title = !m || m.void ? 'No matchup.' : m.back ? `You tied ${nm(app, opp)}.` : m.amount > 0 ? `You beat ${nm(app, opp)}.` : `${nm(app, opp)} beat you.`;
  const sp = app.snapshot.playerById;
  const net = (id) => sp.get(id)?.net[P.hole - 1];
  const sub = opp && !m?.void ? `Your ${net(me)} to ${esc(nm(app, opp))}’s ${net(opp)}, net.` : '';
  // the scene: the other three on top, you bottom centre
  const W = Math.min(window.innerWidth, 480) - 32, others = R.ids.filter((id) => id !== me);
  const at = {};
  others.forEach((id, i) => { at[id] = [Math.round(W * (0.16 + 0.34 * i)), 26]; });
  at[me] = [Math.round(W / 2), 116];
  const av = (id) => `<div class="bb-pl${id === me ? ' me' : ''}" style="left:${at[id][0]}px;top:${at[id][1] - 22}px"><i>${esc(ini(app, id))}</i><span>${esc(nm(app, id))}</span></div>`;
  const fly = coins.map((c, i) => {
    const [x0, y0] = at[c.from], [x1, y1] = at[c.to];
    return `<span class="bb-fly${c.a > 0 ? ' in' : ''}" style="left:${x0}px;top:${y0}px;--dx:${x1 - x0}px;--dy:${y1 - y0}px;--dl:${LAND0 + i * GAP - 700}ms">${money(Math.abs(c.a))}</span>`;
  }).join('');
  let n = 0;
  const rows = items.map((it) => {
    const moved = Math.abs(it.amount) > 0.004;
    const dl = moved ? LAND0 + (n++) * GAP : LAND0 + coins.length * GAP;
    const a = it.kind === 'none' ? '–' : it.back || it.void ? 'back' : money(it.amount, { signed: true });
    return `<div class="bb-r bb-late" style="--dl:${dl}ms"><span>${esc(it.text || itemText(app, R, P, it))}</span><b class="${it.amount > 0.004 ? 'you' : ''}">${a}</b></div>`;
  }).join('');
  const up = r2(R.pos[p.k].stackAfter[me] - (R.inFor[me]));
  const end = LAND0 + coins.length * GAP + 300;
  return `<h1 class="bb-h">${esc(title)}</h1>${sub ? `<p class="bb-sub">${sub}</p>` : ''}
    <div class="bb-scene">${others.map(av).join('')}${av(me)}${fly}</div>
    <div class="bb-big" data-v="0">$0</div>
    <div class="bb-rows">${rows}</div>
    <p class="bb-at bb-late" style="--dl:${end}ms">You’re at <b>${dollars(P.stackAfter[me])}</b> · ${up >= 0 ? 'up' : 'down'} ${money(Math.abs(up))}</p>`;
}

// ───────────────────────────────────────────── page 2: the bets are in
function tile(app, R, P, id, { big = true, dl0 = 900, hidden = false, step = { n: 0 } } = {}) {
  const me = app.me;
  const backers = hidden ? [] : R.ids.filter((x) => { const b = P.bets[x]; return b && b !== 'pass' && b.on === id; });
  const drops = hidden ? '<span class="bb-av2">?</span>' : backers.map((x) => `<span class="bb-av2 drop${x === me ? ' me' : ''}" style="--dl:${dl0 + (step.n++) * 1000}ms">${esc(ini(app, x))}</span>`).join('');
  return `<div class="bb-tile${id === me ? ' me' : ''}${big ? '' : ' sm'}"><span class="bb-tn">${esc(nm(app, id))}</span><b class="mono">${fmtLine(P.line[id])}</b><span class="bb-avs">${drops}</span></div>`;
}
function bets(app, R, p) {
  const P = R.pos[p.k], me = app.me;
  const hidden = R.bb?.betsShown === 'after';
  p.kicker = `Hole ${P.hole} · the bets are in`;
  const opp = oppOf(P, me), other = otherPair(P, me);
  const step = { n: 0 };
  const nb = R.ids.filter((x) => P.bets[x] && P.bets[x] !== 'pass').length;
  p.ms = Math.max(7000, 900 + nb * 1000 + 4000);
  if (!opp || P.voids.has(me) || P.voids.has(opp)) return `<h1 class="bb-h">No matchup this hole.</h1>`;
  return `<h1 class="bb-h">You play ${esc(nm(app, opp))}.</h1>
    <div class="bb-vs">${tile(app, R, P, me, { hidden, step })}<span class="bb-v">v</span>${tile(app, R, P, opp, { hidden, step })}</div>
    ${other ? `<p class="bb-lab">The other match</p><div class="bb-vs sm">${tile(app, R, P, other[0], { big: false, hidden, step })}<span class="bb-v">v</span>${tile(app, R, P, other[1], { big: false, hidden, step })}</div>` : ''}`;
}

// ───────────────────────────────────────────── page 3: what's riding on it
function riding(app, R, p) {
  const P = R.pos[p.k], me = app.me;
  const hidden = R.bb?.betsShown === 'after';
  p.kicker = `Hole ${P.hole} · what’s riding on it`;
  p.ms = 10000;
  const opp = oppOf(P, me);
  if (!opp || P.voids.has(me) || P.voids.has(opp)) return `<h1 class="bb-h">No matchup this hole.</h1><p class="bb-sub">Scores only from here.</p>`;
  const L = P.line[me], u = R.st.unit;
  const winM = matchWin(L, u), loseM = matchRisk(L, u);
  const doubters = hidden ? [] : R.ids.filter((x) => { const b = P.bets[x]; return x !== me && x !== opp && b && b !== 'pass' && b.on === opp; });
  const winCoins = [cn(app, opp, winM, { small: true }), ...doubters.map((x) => cn(app, x, R.st.bet, { small: true }))];
  const loseCoins = [cn(app, opp, -loseM, { small: true }), ...doubters.map((x) => cn(app, x, -lineWin(P.line[opp], R.st.bet), { small: true }))];
  const s = myStake(R, p.k, me, { hidden });
  const row = (lab, coins, eq, win) => `<div class="bb-frow"><span class="bb-fl">${esc(lab)}</span><span class="bb-cns">${coins.join('')}<b class="bb-eq${win ? ' you' : ''}">${money(eq, { signed: true })}</b></span></div>`;
  let best = s.win, worst = -s.risk;
  let betCard = '';
  const b = P.bets[me], pair = otherPair(P, me);
  if (b && b !== 'pass' && pair) {
    const q = pair.find((x) => x !== b.on), w = lineWin(P.line[b.on], R.st.bet);
    best = r2(best + w); worst = r2(worst - R.st.bet);
    betCard = `<div class="bb-flow"><p class="bb-lab">Your bet · ${money(R.st.bet)} on ${esc(nm(app, b.on))} ${fmtLine(P.line[b.on])}</p>
      ${row(`${nm(app, b.on)} wins`, [cn(app, q, w, { small: true })], w, true)}
      ${row(`${nm(app, q)} wins`, [cn(app, q, -R.st.bet, { small: true })], -R.st.bet, false)}</div>`;
  } else betCard = `<div class="bb-flow"><p class="bb-lab">Your bet</p><p class="bb-sub">${b === 'pass' ? 'You passed.' : 'No bet.'}</p></div>`;
  return `<div class="bb-vs">${tile(app, R, P, me, { hidden, dl0: -99999 })}<span class="bb-v">v</span>${tile(app, R, P, opp, { hidden, dl0: -99999 })}</div>
    <div class="bb-flow"><p class="bb-lab">Your matchup</p>
      ${row('You win', winCoins, s.win, true)}
      ${row(`${nm(app, opp)} wins`, loseCoins, -s.risk, false)}</div>
    ${betCard}
    <div class="bb-pills"><div class="win"><span class="bb-lab">Best case</span><b>${money(best, { signed: true })}</b></div><div><span class="bb-lab">Worst case</span><b>${money(worst, { signed: true })}</b></div></div>`;
}
