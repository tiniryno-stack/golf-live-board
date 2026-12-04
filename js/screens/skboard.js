// skboard.js — 042 Skins: Board (SPEC §3.5), Final, Watching and Matches (§3.6). Bet Blitz's Board and Matches,
// fed by the skins engine (app.sk()). Money coming to you is green; money out plain; never red or amber.

import { esc, mark } from '../ui.js';
import { HOLES } from '../scoring.js';
import { standings, skinCount, money, r2 } from '../skins.js';
import { bbPays } from './bbboard.js';
import { ordinal } from '../playfor.js';

const name = (app, id) => (id === app.me ? 'You' : app.snapshot.playerById.get(id)?.name || '?');
const ini = (app, id) => (String(app.snapshot.playerById.get(id)?.name || '?').trim()[0] || '?').toUpperCase();

/** The pot stack: one coin per skin riding (newest on the right), more than 5 = five coins then ×N. */
export function potStack(worth, { big = false, drop = false } = {}) {
  const w = Math.max(1, Number(worth) || 1);
  const coins = Array.from({ length: Math.min(5, w) }, (_, i) => `<i${drop && i === Math.min(5, w) - 1 && w > 1 ? ' class="drop"' : ''}></i>`).join('');
  return `<span class="sk-pot${big ? ' big' : ''}" aria-hidden="true">${coins}${w > 5 ? `<b>×${w}</b>` : ''}</span>`;
}

/** The ranked rows with bars from the Even line (Bet Blitz's rows; skins won under the name). */
export function skRows(app, R) {
  const rows = standings(R);
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.result)));
  const body = rows.map((r, i) => {
    const me = r.id === app.me;
    const w = Math.max(r.result ? 2 : 0, (Math.abs(r.result) / max) * 50);
    const bar = Math.abs(r.result) < 0.005 ? '' : `<span class="bb-bar ${r.result > 0 ? 'up' : 'dn'}" style="${r.result > 0 ? 'left:50%' : 'right:50%'};width:${w.toFixed(1)}%;--dl:${i * 80}ms"></span>`;
    return `<button class="bb-hb${me ? ' me' : ''}" data-act="board-player" data-v="${esc(r.id)}">
      <span class="bb-who"><i>${esc(ini(app, r.id))}</i><span><b>${esc(name(app, r.id))}</b><small>${esc(skinCount(r.skins))}</small></span></span>
      <span class="bb-chart">${bar}</span><span class="bb-hv">${money(r.result, { signed: true }) || '$0'}</span></button>`;
  }).join('');
  return `<div class="bb-hbs"><div class="bb-axis"><span>Even</span></div>${body}</div>`;
}

const over = (app, R) => R.done || app.isFinal();

/** What is riding on the next hole: "Hole 6 · ●● · $8" (nothing when it isn't known yet). */
function riding(app, R) {
  const P = R.pos[R.next];
  if (!P || P.off || P.settled || P.worth == null) return '';
  return `<div class="sk-ride"><p class="bb-kicker">Hole ${P.hole}</p>${potStack(P.worth)}<b class="mono">$${P.pot}</b></div>`;
}

export function skBoard(app) {
  const R = app.sk();
  if (!R) return null;
  if (over(app, R)) return skFinal(app, R);
  return `<div class="plain bb-board">
    <p class="bb-kicker">Board · thru ${R.thru ? R.pos[R.thru].hole : 0}</p>
    ${skRows(app, R)}
    <div class="sk-sec">${riding(app, R)}</div>
    <p class="bb-kicker bb-sec">If it ended now</p>
    ${bbPays(app, R)}
  </div>`;
}

export function skFinal(app, R) {
  const rows = standings(R);
  const me = rows.find((r) => r.id === app.me);
  let head;
  if (me) {
    const first = me.rank === 1 && rows.filter((r) => r.rank === 1).length === 1;
    head = `<p class="bb-kicker">Skins · final</p>
      <h1 class="bb-final-h">${first ? 'You won the day' : `${ordinal(me.rank)} of ${rows.length}`}</h1>
      <div class="bb-final-n${me.result > 0.004 ? ' you' : ''}">${money(me.result, { signed: true }) || '$0'}</div>
      <p class="bb-sub">${esc(me.skins ? skinCount(me.skins) : 'No skins')}</p>`;
  } else {
    const top = rows[0];
    head = `<p class="bb-kicker">Skins · final</p><h1 class="bb-final-h">${esc(name(app, top.id))} won the day</h1>`;
  }
  return `<div class="plain bb-board">${head}
    ${skRows(app, R)}
    <p class="bb-kicker bb-sec">Who pays whom</p>
    ${bbPays(app, R)}
    <p class="bb-note">The app keeps the tab; it never moves money.</p>
    ${app.isOrganizer?.() && !app.isFinal() ? '<button class="btn block" style="margin-top:16px" data-act="board-finalize">Finalize round</button>' : ''}
  </div>`;
}

/** One line for the recap / Home: "Andrew +$8, Sean $0, Mike −$4, Chuck −$4". */
export function skResultLine(app, R) {
  return standings(R).map((r) => `${app.snapshot.playerById.get(r.id)?.name || '?'} ${money(r.result, { signed: true }) || '$0'}`).join(', ');
}

// ───────────────────────────────────────────── Matches (§3.6)
export function skMatches(app) {
  const R = app.sk();
  if (!R) return null;
  const me = app.me && R.ids.includes(app.me) ? app.me : null;
  const live = R.next;
  const cell = (k) => {
    const P = R.pos[k];
    let cls = '', t = '';
    if (P.off) return '<span class="bb-scc mu">–</span>'; // a hole that doesn't count (warm-up)
    if (P.settled) {
      if (P.winner) { cls = P.winner === me ? 'w' : 'l'; t = ini(app, P.winner); }
      else if (P.split) { cls = P.split.length < R.n ? (P.split.includes(me) ? 'w' : 't') : 'mu'; t = P.split.length < R.n ? '½' : '–'; }
      else { cls = 'mu sk-c'; t = '›'; }
    }
    if (k === live && !P.settled && !over(app, R)) cls = 'live';
    return `<span class="bb-scc ${cls}">${t}</span>`;
  };
  const nine = (from) => {
    const ks = Array.from({ length: 9 }, (_, i) => from + i);
    const money9 = me ? r2(ks.reduce((s, k) => s + (R.pos[k].settled ? R.pos[k].delta[me] : 0), 0)) : 0;
    const anyPlayed = ks.some((k) => R.pos[k].settled);
    const worth = (k) => (k <= live && R.pos[k].pot != null ? R.pos[k].pot : '');
    return `<div class="bb-sc9"><span class="bb-sch">Hole</span>${ks.map((k) => `<span class="bb-scn">${R.pos[k].hole}</span>`).join('')}<span class="bb-sch r">${from === 1 ? 'Out' : 'In'}</span>
      <span class="bb-sch">Won</span>${ks.map(cell).join('')}<span class="bb-sct${money9 > 0.004 ? ' you' : ''}">${me && anyPlayed ? money(money9, { signed: true }) || '$0' : ''}</span>
      <span class="bb-sch">$</span>${ks.map((k) => `<span class="bb-scn sk-w">${worth(k)}</span>`).join('')}<span></span></div>`;
  };
  const rows = [];
  for (let k = live; k >= 1; k--) {
    const P = R.pos[k];
    if (P.off) continue; // holes that don't count have no row
    const isLive = k === live && !P.settled;
    if (!P.settled && !isLive) continue;
    if (isLive && over(app, R)) continue;
    const d = P.settled && me ? P.delta[me] : null;
    const av = !P.settled ? potStack(P.worth ?? P.atLeast + 1)
      : P.winner ? `<span class="av${P.winner === me ? ' sk-me' : ''}">${esc(ini(app, P.winner))}</span>`
      : P.split && P.split.length < R.n ? '<span class="av">½</span>' : '<span class="av sk-cav">›</span>';
    const carries = P.worth > 1 ? `<span class="sk-s">· ${P.worth} holes</span>` : '';
    const ln = P.pot != null ? `$${P.pot}${carries}` : `$${(P.atLeast + 1) * R.n * R.stake}+`;
    const right = !P.settled ? '<span class="m soft">live</span>'
      : d == null ? '' : P.carried || Math.abs(d) < 0.005 ? '<span class="m mu">–</span>' : `<span class="m${d > 0.004 ? ' you' : ''}">${money(d, { signed: true })}</span>`;
    const open = app.ui.skHoleOpen === k && P.settled;
    rows.push(`<div class="bb-hcell${isLive ? ' live' : ''}"><button class="bb-hrow sk-hrow" ${P.settled ? `data-act="sk-hole" data-v="${k}"` : 'tabindex="-1"'}>
      <span class="hn">${P.hole}</span>${av}<span class="ln">${ln}</span><span class="rs">${right}</span></button>
      ${open ? holeCard(app, R, P, me) : ''}</div>`);
  }
  return `<div class="plain bb-board"><p class="bb-kicker">Matches · skins</p>${nine(1)}${nine(10)}<div class="bb-hrows">${rows.join('')}</div></div>`;
}

function holeCard(app, R, P, me) {
  const sp = app.snapshot.playerById;
  const net = R.sk?.net !== false;
  const val = (id) => (net ? sp.get(id)?.net : sp.get(id)?.gross)?.[P.hole - 1];
  const ids = [...R.ids].sort((a, b) => (b === P.winner) - (a === P.winner) || (val(a) ?? 99) - (val(b) ?? 99));
  const scores = ids.map((id) => `<span class="sk-sc${id === P.winner ? ' won' : ''}">${esc(name(app, id))} ${mark(sp.get(id)?.gross[P.hole - 1], P.par, 28)}</span>`).join('');
  const coins = me ? P.items[me].filter((i) => Math.abs(i.amount) > 0.004)
    .map((i) => `<span class="bb-cn bb-sm${i.amount > 0 ? ' in' : ''}"><i>${esc(ini(app, i.other))}</i>${money(i.amount, { signed: true })}</span>`).join('') : '';
  return `<div class="bb-hcard">
    <div class="bb-vsrow sk-all">${scores}</div>
    ${me ? `<div class="bb-coins">${coins || `<span class="bb-sub">${P.carried ? 'It carried. Nothing moved.' : 'Nothing moved.'}</span>`}</div>` : ''}
  </div>`;
}

export const skBoardActions = {
  'sk-hole': (el, ev, app) => { const k = Number(el.dataset.v); app.ui.skHoleOpen = app.ui.skHoleOpen === k ? null : k; app.render(); },
};
