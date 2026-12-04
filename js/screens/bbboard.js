// bbboard.js — 040 Bet Blitz: Board (SPEC §2.9), Final (§2.10), Watching (§2.10) and Matches (§2.8).
//
// Board: "Board · thru N", one row per player ranked by result (stack − what he put in): avatar, name, stack; a bar
// from a dashed "Even" line (right = up, left = down); the amount. Yours green. Tap a row → the round card.
// "If it ended now": fewest payments as coin pills. Final: the result big, the same rows, Who pays whom, one note.
// Watching: the live hole's two matchups above the rows. Matches: a front / back scorecard of your matchups, then one
// row per hole (newest first) that grows to show every coin that moved.

import { esc, icon } from '../ui.js';
import { posOf, holeAt, HOLES } from '../scoring.js';
import { standings, settleUp, money, dollars, fmtLine, oppOf, otherPair, r2, betWindow } from '../betblitz.js';
import { ordinal } from '../playfor.js';

const name = (app, id) => (id === app.me ? 'You' : app.snapshot.playerById.get(id)?.name || '?');
const ini = (app, id) => (String(app.snapshot.playerById.get(id)?.name || '?').trim()[0] || '?').toUpperCase();
const cnp = (app, id, amt, { inn = false } = {}) => `<span class="bb-cn bb-sm${inn ? ' in' : ''}"><i>${esc(ini(app, id))}</i>${money(amt)}</span>`;

/** The ranked rows with bars from the Even line. */
export function bbRows(app, R, { final = false } = {}) {
  const rows = standings(R);
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.result)));
  const body = rows.map((r, i) => {
    const me = r.id === app.me;
    const w = Math.max(r.result ? 2 : 0, (Math.abs(r.result) / max) * 50);
    const bar = Math.abs(r.result) < 0.005 ? '' : `<span class="bb-bar ${r.result > 0 ? 'up' : 'dn'}" style="${r.result > 0 ? 'left:50%' : 'right:50%'};width:${w.toFixed(1)}%;--dl:${i * 80}ms"></span>`;
    return `<button class="bb-hb${me ? ' me' : ''}" data-act="board-player" data-v="${esc(r.id)}">
      <span class="bb-who"><i>${esc(ini(app, r.id))}</i><span><b>${esc(name(app, r.id))}</b><small>${dollars(r.stack)}${R.inFor[r.id] > R.buyIn ? ` · in ${money(R.inFor[r.id])}` : ''}</small></span></span>
      <span class="bb-chart">${bar}</span><span class="bb-hv">${money(r.result, { signed: true }) || '$0'}</span></button>`;
  }).join('');
  return `<div class="bb-hbs"><div class="bb-axis"><span>Even</span></div>${body}</div>`;
}

/** Who pays whom, as coin pills: [S] $5.80 → (M). */
export function bbPays(app, R) {
  const pays = settleUp(R.result);
  if (!pays.length) return '<p class="bb-sub">Nobody owes anybody.</p>';
  return `<div class="bb-pay">${pays.map((p) => `<div class="bb-pay2"><span class="bb-cn bb-sm${p.to === app.me ? ' in' : ''}"><i>${esc(ini(app, p.from))}</i>${money(p.amount)}</span>${icon('fwd', 18)}<span class="bb-to${p.to === app.me ? ' me' : ''}">${esc(ini(app, p.to))}</span></div>`).join('')}</div>`;
}

/** The live hole's two matchups (watching). */
function liveBlock(app, R) {
  const k = Math.min(HOLES, R.thru + 1), P = R.pos[k];
  if (!P || P.warmup || !P.pairs.length) return '';
  const hidden = R.bb?.betsShown === 'after' && !P.complete;
  const row = ([a, b]) => {
    const side = (id) => {
      const chips = hidden ? '' : R.ids.filter((x) => { const bt = P.bets[x]; return bt && bt !== 'pass' && bt.on === id; }).map((x) => `<span class="bb-mc"><i>${esc(ini(app, x))}</i>${money(R.st.bet)}</span>`).join('');
      const g = app.snapshot.playerById.get(id)?.gross[P.hole - 1];
      return `<b>${esc(name(app, id))}</b> <span class="mono">${fmtLine(P.line[id])}</span>${chips}${g != null ? ` <span class="mono">${g}</span>` : ''}`;
    };
    return `<div class="bb-lm">${side(a)}<span class="sp"></span><span class="soft">v</span><span class="sp"></span>${side(b)}</div>`;
  };
  return `<p class="bb-kicker">Hole ${P.hole} · live</p><div class="bb-live">${P.pairs.map(row).join('')}</div>`;
}

const over = (app, R) => R.thru >= HOLES || app.isFinal();

export function bbBoard(app) {
  const R = app.bb();
  if (!R) return null;
  if (over(app, R)) return bbFinal(app, R);
  const thru = R.thru;
  const watching = !app.me || !R.ids.includes(app.me);
  return `<div class="plain bb-board">
    ${watching ? liveBlock(app, R) : ''}
    <p class="bb-kicker">Board · thru ${thru ? R.pos[thru].hole : 0}</p>
    ${bbRows(app, R)}
    <p class="bb-kicker bb-sec">If it ended now</p>
    ${bbPays(app, R)}
  </div>`;
}

export function bbFinal(app, R) {
  const rows = standings(R);
  const me = rows.find((r) => r.id === app.me);
  let head = '';
  if (me) {
    const first = me.rank === 1 && rows.filter((r) => r.rank === 1).length === 1;
    head = `<p class="bb-kicker">Bet Blitz · final</p>
      <h1 class="bb-final-h">${first ? 'You won the day' : `${ordinal(me.rank)} of ${rows.length}`}</h1>
      <div class="bb-final-n${me.result > 0.004 ? ' you' : ''}">${money(me.result, { signed: true }) || '$0'}</div>
      <p class="bb-sub">${dollars(me.stack)} back on your ${money(R.inFor[me.id])}</p>`;
  } else {
    const top = rows[0];
    head = `<p class="bb-kicker">Bet Blitz · final</p><h1 class="bb-final-h">${esc(name(app, top.id))} won the day</h1>`;
  }
  return `<div class="plain bb-board">${head}
    ${bbRows(app, R, { final: true })}
    <p class="bb-kicker bb-sec">Who pays whom</p>
    ${bbPays(app, R)}
    <p class="bb-note">The app keeps the tab; it never moves money.</p>
    ${app.isOrganizer?.() && !app.isFinal() ? '<button class="btn block" style="margin-top:16px" data-act="board-finalize">Finalize round</button>' : ''}
  </div>`;
}

/** One line for the recap / Home: "Andrew +$12.40, Sean +$2.60, Mike −60c, Chuck −$14.40". */
export function bbResultLine(app, R) {
  return standings(R).map((r) => `${app.snapshot.playerById.get(r.id)?.name || '?'} ${money(r.result, { signed: true }) || '$0'}`).join(', ');
}

// ───────────────────────────────────────────── Matches (§2.8)
export function bbMatches(app) {
  const R = app.bb();
  if (!R) return null;
  const me = app.me && R.ids.includes(app.me) ? app.me : R.ids[0];
  const st = app.snapshot.settings;
  const live = Math.min(HOLES, R.thru + 1);
  const cell = (k) => {
    const P = R.pos[k];
    if (P.warmup) return { vs: '', c: '<span class="bb-scc mu">–</span>' };
    const o = oppOf(P, me);
    const m = P.items[me].find((i) => i.kind === 'matchup');
    let cls = '', t = '';
    if (P.settled && m) { if (m.void) { cls = 'mu'; t = '–'; } else if (m.back) { cls = 't'; t = '½'; } else if (m.amount > 0) { cls = 'w'; t = 'W'; } else { cls = 'l'; t = 'L'; } }
    if (k === live && !P.settled) cls = 'live';
    return { vs: o ? ini(app, o) : '', c: `<span class="bb-scc ${cls}">${t}</span>` };
  };
  const nine = (from) => {
    const ks = Array.from({ length: 9 }, (_, i) => from + i);
    const money9 = r2(ks.reduce((s, k) => s + (R.pos[k].settled ? R.pos[k].delta[me] : 0), 0));
    const cs = ks.map(cell);
    const anyPlayed = ks.some((k) => R.pos[k].settled);
    return `<div class="bb-sc9"><span class="bb-sch">Hole</span>${ks.map((k) => `<span class="bb-scn">${R.pos[k].hole}</span>`).join('')}<span class="bb-sch r">${from === 1 ? 'Out' : 'In'}</span>
      <span class="bb-sch">Vs</span>${cs.map((c) => `<span class="bb-sco">${esc(c.vs)}</span>`).join('')}<span></span>
      <span class="bb-sch">Won</span>${cs.map((c) => c.c).join('')}<span class="bb-sct${money9 > 0.004 ? ' you' : ''}">${anyPlayed ? money(money9, { signed: true }) || '$0' : ''}</span></div>`;
  };
  // hole rows, newest first: the next hole (line open), the live hole, then played holes
  const rows = [];
  for (let k = Math.min(HOLES, live + 1); k >= 2; k--) {
    const P = R.pos[k];
    const o = oppOf(P, me);
    if (!o) continue;
    const isLive = k === live && !P.settled;
    const isNext = k === live + 1;
    if (isNext && betWindow(R, k) === 'soon') continue;
    const prevL = P.moved[me];
    const ln = isNext && prevL != null ? `<s>${fmtLine(prevL)} →</s>${fmtLine(P.line[me])}` : fmtLine(P.line[me]);
    const d = P.settled ? P.delta[me] : null;
    const chips = isLive ? R.ids.filter((x) => { const b = P.bets[x]; return b && b !== 'pass' && b.on === me; }).map((x) => `<span class="bb-mc"><i>${esc(ini(app, x))}</i>${money(R.st.bet)}</span>`).join('') : '';
    const open = app.ui.bbHoleOpen === k && P.settled;
    rows.push(`<div class="bb-hcell${isLive ? ' live' : ''}"><button class="bb-hrow" ${P.settled ? `data-act="bb-hole" data-v="${k}"` : 'tabindex="-1"'}>
      <span class="hn">${P.hole}</span><span class="av">${esc(ini(app, o))}</span><span class="ln">${ln}</span>
      <span class="rs">${chips}${d != null ? `<span class="m${d > 0.004 ? ' you' : ''}">${money(d, { signed: true }) || '$0'}</span>` : isNext ? '<span class="m soft">next</span>' : ''}</span></button>
      ${open ? holeCard(app, R, P, me) : ''}</div>`);
  }
  return `<div class="plain bb-board"><p class="bb-kicker">Matches · your matchups</p>${nine(1)}${nine(10)}<div class="bb-hrows">${rows.join('')}</div></div>`;
}

function holeCard(app, R, P, me) {
  const sp = app.snapshot.playerById;
  const o = oppOf(P, me), other = otherPair(P, me);
  const g = (id) => sp.get(id)?.gross[P.hole - 1];
  const coins = P.items[me].filter((i) => Math.abs(i.amount) > 0.004)
    .map((i) => `<span class="bb-cn bb-sm${i.amount > 0 ? ' in' : ''}"><i>${esc(ini(app, i.other))}</i>${money(i.amount, { signed: true })}</span>`).join('');
  return `<div class="bb-hcard">
    <div class="bb-vsrow">You ${g(me) ?? '–'} <span class="mu">v</span> ${esc(name(app, o))} ${g(o) ?? '–'}</div>
    <div class="bb-coins">${coins || '<span class="bb-sub">Nothing moved.</span>'}</div>
    ${other ? `<div class="bb-vsrow small">${esc(name(app, other[0]))} ${g(other[0]) ?? '–'} v ${esc(name(app, other[1]))} ${g(other[1]) ?? '–'}</div>` : ''}
  </div>`;
}

export const bbBoardActions = {
  'bb-hole': (el, ev, app) => { const k = Number(el.dataset.v); app.ui.bbHoleOpen = app.ui.bbHoleOpen === k ? null : k; app.render(); },
};
export { holeAt, posOf };
