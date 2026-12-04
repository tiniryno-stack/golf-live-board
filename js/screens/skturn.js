// skturn.js — 042 Skins: the turn (SPEC §3.4). Full screen, one page, after you tap Next hole on a hole that has
// settled (034's hole slide still runs underneath). Bet Blitz's turn shell (.bb-turn): kicker + Hold to pause, one
// progress segment, "Play hole N" (or "See the Board"). Press and hold pauses; the button closes it.
//   won      a coin flies from every other player to the winner; the big number = your money, counting up
//   carries  every player's coin drops into the next hole's pot; the number counts $4 → $8
//   last     tied: split by the players tied for low (a coin from each player outside the tie to each in it)
// Both end with the next hole's stakes: Win it +$6 · Lose it −$2. If the hole hasn't settled (another tee time is
// behind) the turn doesn't play and isn't replayed later.

import { esc } from '../ui.js';
import { posOf } from '../scoring.js';
import { money, r2, skinCount } from '../skins.js';
import { potStack } from './skboard.js';

const LAND0 = 900, HOLD_MS = 180, FLY = 760;
const T = { root: null, app: null, page: null, t0: 0, el: 0, paused: false, timer: null, down: null, nh: null };

const nm = (app, id) => (id === app.me ? 'You' : app.snapshot.playerById.get(id)?.name || '?');
const ini = (app, id) => (String(app.snapshot.playerById.get(id)?.name || '?').trim()[0] || '?').toUpperCase();
const cn = (app, id, amt) => `<span class="bb-cn bb-sm${amt > 0.004 ? ' in' : ''}"><i>${esc(ini(app, id))}</i>${money(amt, { signed: true })}</span>`;
const list = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

export const isOpen = () => !!T.root;

/** Show the turn for hole h (just scored) → nh (next; null after the last hole). */
export function showSkTurn(app, h, nh) {
  const R = app.sk();
  if (!R || !app.me || !R.ids.includes(app.me)) return;
  const k = posOf(app.snapshot.settings, h);
  app.ui.skTurnSeen = app.ui.skTurnSeen || {};
  if (app.ui.skTurnSeen[h]) return; // once per hole on this visit (Undo + Next again doesn't replay it)
  if (!R.pos[k]?.settled) return; // the other tee time is behind: Board and Matches have it
  app.ui.skTurnSeen[h] = true;
  open(app, { k }, nh);
}

function open(app, page, nh) {
  close();
  T.app = app; T.page = page; T.nh = nh; T.paused = false;
  const root = document.createElement('div');
  root.id = 'sk-turn';
  root.className = 'bb-turn sk-turn';
  document.body.appendChild(root);
  T.root = root;
  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointercancel', onUp);
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-skt]');
    if (b) { e.stopPropagation(); close(); }
  });
  draw();
  T.timer = setInterval(tick, 100);
}

export function close() {
  clearInterval(T.timer);
  if (T.root) T.root.remove();
  T.root = null;
  T.app?.render();
}

function onDown(e) {
  if (e.target.closest('[data-skt]')) return;
  T.down = { at: Date.now(), held: false };
  T.holdT = setTimeout(() => { if (T.down) { T.down.held = true; pause(true); } }, HOLD_MS);
}
function onUp() {
  clearTimeout(T.holdT);
  const d = T.down;
  T.down = null;
  if (d?.held) pause(false);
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

function tick() {
  if (!T.root || T.paused) return;
  const p = T.page, e = elapsed();
  const landed = p.coins ? p.coins.filter((c) => e >= c.at + FLY).length : 0;
  const v = p.count ? p.count(landed) : 0;
  const big = T.root.querySelector('.bb-big');
  if (big && big.dataset.v !== String(v)) {
    big.dataset.v = String(v);
    big.textContent = p.fmt(v);
    big.classList.toggle('you', !!p.green && v > 0.004);
  }
}

function draw() {
  const app = T.app, p = T.page;
  const R = app.sk();
  if (!R) { close(); return; }
  const body = page(app, R, p);
  const label = T.nh != null ? `Play hole ${T.nh}` : 'See the Board';
  T.root.innerHTML = `<div class="bb-tp" style="--el:0ms">
    <div class="bb-prog"><i class="run"><b style="animation-duration:${p.ms}ms"></b></i></div>
    <div class="bb-kick"><span>${esc(p.kicker)}</span><span class="bb-hold">${T.paused ? 'Paused' : 'Hold to pause'}</span></div>
    ${body}
    <div class="bb-flex"></div>
    <button class="btn primary big block bb-play" data-skt="go">${esc(label)}</button></div>`;
  T.t0 = Date.now(); T.el = 0;
  T.root.classList.toggle('paused', T.paused);
}

/** Skins won through position k. */
function skinsThru(R, k, id) {
  let n = 0;
  for (let i = 1; i <= k; i++) {
    const P = R.pos[i];
    if (!P.settled) continue;
    if (P.winner === id) n += P.worth;
    else if (P.split?.includes(id) && P.split.length < R.n) n += P.worth / P.split.length;
  }
  return n;
}

function page(app, R, p) {
  const P = R.pos[p.k], me = app.me, n = R.n;
  const gap = n > 4 ? 600 : 1000;
  const sp = app.snapshot.playerById;
  const net = R.sk?.net !== false;
  const sc = (id) => (net ? sp.get(id)?.net : sp.get(id)?.gross)?.[P.hole - 1];
  const strokesDecided = net && R.ids.some((id) => sp.get(id)?.net?.[P.hole - 1] !== sp.get(id)?.gross?.[P.hole - 1]);
  // the scene: the other players across the top (two rows past four), you bottom centre
  const W = Math.min(window.innerWidth, 480) - 32;
  const others = R.ids.filter((id) => id !== me);
  const at = {};
  const m = others.length, row1 = m > 4 ? Math.ceil(m / 2) : m;
  others.forEach((id, i) => {
    const r = i < row1 ? 0 : 1, j = r ? i - row1 : i, cnt = r ? m - row1 : row1;
    at[id] = [Math.round(W * (cnt === 1 ? 0.5 : 0.12 + (0.76 * j) / (cnt - 1))), r ? 74 : 26];
  });
  const carried = P.carried || (P.split && P.split.length === n);
  at[me] = [Math.round(W / 2), 128];
  const av = (id) => `<div class="bb-pl${id === me ? ' me' : ''}" style="left:${at[id][0]}px;top:${at[id][1] - 22}px"><i>${esc(ini(app, id))}</i><span>${esc(nm(app, id))}</span></div>`;
  // coins
  const coins = [];
  let title, sub = '', kicker, extra = '';
  const nextP = R.pos.slice(p.k + 1).find((x) => x && !x.off) || null; // skip holes that don't count
  if (P.winner) {
    kicker = `Hole ${P.hole} · skin${P.worth > 1 ? ` · ${P.worth} holes` : ''}`;
    title = P.winner === me ? 'You won the skin.' : `${nm(app, P.winner)} won the skin.`;
    sub = `${P.winner === me ? 'Your' : `${nm(app, P.winner)}’s`} ${sc(P.winner)} beat everyone${strokesDecided ? ', net' : ''}.`;
    R.ids.filter((id) => id !== P.winner).forEach((id, i) => coins.push({ from: id, to: P.winner, a: P.each, at: LAND0 + i * gap - FLY }));
  } else if (P.split && P.split.length < n) {
    kicker = `Hole ${P.hole} · split${P.worth > 1 ? ` · ${P.worth} holes` : ''}`;
    title = `${list(P.split.map((id) => nm(app, id)))} split it.`;
    sub = `${list(P.split.map((id) => nm(app, id)))} ${P.split.length === 2 ? 'both' : 'all'} made ${sc(P.split[0])}.`;
    let i = 0;
    for (const t of P.split) for (const id of R.ids) if (!P.split.includes(id)) coins.push({ from: id, to: t, a: r2(P.each / P.split.length), at: LAND0 + (i++) * gap - FLY });
  } else if (P.split) {
    kicker = `Hole ${P.hole} · no skin`;
    title = 'Nobody takes the last one.';
    sub = `Everyone made ${sc(R.ids[0])}.`;
  } else {
    kicker = `Hole ${P.hole} · no skin`;
    title = 'It carries.';
    const tied = P.tied.map((id) => nm(app, id));
    sub = `${list(tied)} ${P.tied.length === 2 ? 'both' : 'all'} made ${sc(P.tied[0])}.`;
  }
  p.kicker = kicker;
  let scene, big;
  if (carried && !P.split) {
    // every player's coin drops into the next hole's pot
    const target = [Math.round(W / 2), 132];
    const all = [...R.ids];
    const row = all.length > 5 ? Math.ceil(all.length / 2) : all.length;
    all.forEach((id, i) => {
      const r = i < row ? 0 : 1, j = r ? i - row : i, cnt = r ? all.length - row : row;
      at[id] = [Math.round(W * (cnt === 1 ? 0.5 : 0.12 + (0.76 * j) / (cnt - 1))), r ? 74 : 26];
    });
    all.forEach((id, i) => coins.push({ from: id, to: null, a: R.stake, at: LAND0 + i * gap - FLY }));
    const fly = coins.map((c) => `<span class="bb-fly" style="left:${at[c.from][0]}px;top:${at[c.from][1]}px;--dx:${target[0] - at[c.from][0]}px;--dy:${target[1] - at[c.from][1]}px;--dl:${c.at}ms">${money(c.a)}</span>`).join('');
    scene = `<div class="bb-scene">${all.map(av).join('')}<div class="sk-target" style="left:${target[0]}px;top:${target[1] - 12}px;--pd:${LAND0 + (coins.length - 1) * gap}ms">${potStack(P.worth + 1, { big: true, drop: true })}</div>${fly}</div>`;
    const from = P.pot, to = nextP ? nextP.pot : P.pot;
    p.count = (landed) => Math.round(from + ((to - from) * landed) / Math.max(1, coins.length));
    p.fmt = (v) => `$${v}`;
    p.green = false;
    big = `<p class="bb-lab">Hole ${nextP ? nextP.hole : ''} is worth</p><div class="bb-big" data-v="${from}">$${from}</div>`;
  } else {
    const fly = coins.map((c) => `<span class="bb-fly${c.to === me ? ' in' : ''}" style="left:${at[c.from][0]}px;top:${at[c.from][1]}px;--dx:${at[c.to][0] - at[c.from][0]}px;--dy:${at[c.to][1] - at[c.from][1]}px;--dl:${c.at}ms">${money(c.a)}</span>`).join('');
    scene = `<div class="bb-scene">${others.map(av).join('')}${av(me)}${fly}</div>`;
    const mine = coins.map((c) => (c.to === me ? c.a : c.from === me ? -c.a : 0));
    p.count = (landed) => r2(mine.slice(0, landed).reduce((s, x) => s + x, 0));
    p.fmt = (v) => money(v, { signed: true }) || '$0';
    p.green = true;
    const pills = (P.items[me] || []).filter((i) => Math.abs(i.amount) > 0.004).map((i) => cn(app, i.other, i.amount)).join('');
    const end = LAND0 + coins.length * gap;
    const up = P.resultAfter[me], won = skinsThru(R, p.k, me);
    big = `<div class="bb-big" data-v="0">$0</div>
      ${pills ? `<div class="bb-coins bb-late" style="--dl:${end - 300}ms">${pills}</div>` : ''}
      <p class="bb-at bb-late" style="--dl:${end}ms">You’re ${up > 0.004 ? `up <b>${money(up)}</b>` : up < -0.004 ? `down <b>${money(-up)}</b>` : '<b>even</b>'}${won ? ` · ${esc(skinCount(won))}` : ''}</p>`;
  }
  p.coins = coins;
  p.ms = Math.max(7000, LAND0 + coins.length * gap + 3500);
  if (nextP) {
    const each = nextP.each ?? R.stake;
    extra = `<div class="bb-pills"><div class="win"><span class="bb-lab">Win it</span><b>${money(each * (n - 1), { signed: true })}</b></div><div><span class="bb-lab">Lose it</span><b>${money(-each, { signed: true })}</b></div></div>`;
  }
  return `<h1 class="bb-h">${esc(title)}</h1>${sub ? `<p class="bb-sub">${esc(sub)}</p>` : ''}${scene}${big}${extra}`;
}
