// bbenter.js — 040 Bet Blitz on the calm Enter (SPEC §2.4, §2.6, §2.7). enter.js calls these only when app.isBB().
//
//   bbCarts(app, h)          your card group = your matchup (you + your opponent); the quiet row = the other matchup
//   bbMatchLine(app, h)      "+190 vs Sean · win $2.90 · risk $1.53" (warm-up: "Warm-up · nothing counts")
//   bbLabelBits(app, p, h)   { line, right }: the opponent's line after his name, bettor chips on the right
//   bbQuietTag(app, p, h)    "· your $1" after the player you bet on
//   bbFoot(app, h, next)     where Next hole sits: the next hole's bet card until you bet or pass, else a status line
//                            above Next hole; broke with no rebuy = "$0 Scores only from here"
// Pure money comes from betblitz.js (app.bb()); taps go to app.bbAct (bbsync queue).

import { esc, icon } from '../ui.js';
import { posOf, holeAt, HOLES } from '../scoring.js';
import { oppOf, otherPair, myStake, lineWin, money, fmtLine, betWindow } from '../betblitz.js';
import * as bbsync from '../bbsync.js';

export const LAST_CALL_MS = 30000;
const nm = (app, id) => app.snapshot.playerById.get(id)?.name || '?';
export const ini = (app, id) => (String(nm(app, id)).trim()[0] || '?').toUpperCase();
const posAt = (app, h) => posOf(app.snapshot.settings, h);

/** A small coin chip: initial + amount (".mc"). */
export const chip = (app, id, txt, { me = false } = {}) => `<span class="bb-mc${me ? ' me' : ''}"><i>${esc(ini(app, id))}</i>${esc(txt)}</span>`;

/** Carts for ceCarts: [you + your opponent], [the other two]. Warm-up: you alone, then the other three. */
export function bbCarts(app, h) {
  const snap = app.snapshot, R = app.bb();
  const P = R?.pos[posAt(app, h)];
  const me = snap.playerById.get(app.me);
  if (!me) return null;
  const opp = P ? oppOf(P, app.me) : null;
  const rest = snap.players.filter((p) => p.id !== app.me && p.id !== opp);
  return [{ teamId: null, players: [me, ...(opp ? [snap.playerById.get(opp)] : [])] }, ...(rest.length ? [{ teamId: 'rest', players: rest }] : [])];
}

const hiddenBets = (R) => R?.bb?.betsShown === 'after';

/** The match line's inner HTML for a live hole. */
export function bbMatchLine(app, h) {
  const R = app.bb();
  if (!R || !app.me) return '';
  const k = posAt(app, h), P = R.pos[k];
  if (P.warmup) {
    const n2 = R.pos[2] ? oppOf(R.pos[2], app.me) : null;
    return `<span class="ce-us ellipsis"><b class="bb-wu">Warm-up</b> · nothing counts${n2 ? ` · hole ${R.pos[2].hole}: you v ${esc(nm(app, n2))}` : ''}</span>`;
  }
  if (P.voids.has(app.me) || (oppOf(P, app.me) && P.voids.has(oppOf(P, app.me)))) return '<span class="ce-us ellipsis">No matchup this hole</span>';
  const s = myStake(R, k, app.me, { hidden: hiddenBets(R) });
  if (!s) return '';
  return `<span class="ce-us ellipsis bb-ml"><b class="bb-ln">${fmtLine(s.line)}</b> vs <b>${esc(nm(app, s.opp))}</b> · win ${money(s.win)} · risk ${money(s.risk)}</span>`;
}

/** Bits on a card label: the opponent's line, and who bet on this player (or "called you out"). */
export function bbLabelBits(app, p, h) {
  const R = app.bb();
  if (!R) return { line: '', right: '' };
  const k = posAt(app, h), P = R.pos[k];
  if (P.warmup || P.voids.has(p.id)) return { line: '', right: '' };
  const line = p.id !== app.me && P.line[p.id] != null ? ` <span class="bb-ln2">${fmtLine(P.line[p.id])}</span>` : '';
  let right = '';
  if (p.id === app.me && P.callout && P.callout.leader === app.me) {
    right = `<span class="bb-warn">${esc(nm(app, P.callout.caller))} called you out · ${money(P.callout.win)}</span>`;
  } else if (hiddenBets(R)) {
    right = p.id === app.me ? '<span class="bb-mc"><i>?</i>hidden</span>' : '';
  } else {
    right = R.ids.filter((x) => { const b = P.bets[x]; return b && b !== 'pass' && b.on === p.id; })
      .map((x) => chip(app, x, money(R.st.bet), { me: x === app.me })).join('');
  }
  return { line, right: right ? `<span class="bb-chips">${right}</span>` : '' };
}

/** "· your $1" after the player you bet on (the quiet row = the other matchup). */
export function bbQuietTag(app, p, h) {
  const R = app.bb();
  if (!R || !app.me) return '';
  const P = R.pos[posAt(app, h)], b = P?.bets[app.me];
  return b && b !== 'pass' && b.on === p.id ? `<small class="bb-your">· your ${money(R.st.bet)}</small>` : '';
}

/** The hole the bet card is for (the next hole), its position, and where the bet stands. */
export function betTarget(app, h) {
  const R = app.bb();
  if (!R || !app.me) return null;
  const k = posAt(app, h) + 1;
  if (k > HOLES) return null;
  const P = R.pos[k];
  const win = betWindow(R, k); // open | closed | soon
  const mine = P.bets[app.me];
  const call = P.callable && P.callable.caller === app.me ? P.callable : null;
  return { R, k, P, hole: P.hole, par: P.par, win, mine, call, callAct: null };
}

/** Last call: from the hole's last score (its time on the server), 30 s; ends early when all four have decided. */
function lastCall(app, t, cur) {
  if (!cur?.complete) return null;
  const snap = app.snapshot;
  const at = Math.max(...snap.players.map((p) => Date.parse(p.meta?.[cur.hole - 1]?.at || '') || 0));
  const start = at > 0 ? Math.min(at, bbsync.serverNow()) : bbsync.serverNow();
  const left = LAST_CALL_MS - (bbsync.serverNow() - start);
  const all = bbsync.decidedOn(t.hole).size >= 4;
  return { left: Math.max(0, left), over: left <= 0 || all };
}

/** The foot of Enter on the hole you're playing (live, at the frontier). `next` = the Next hole button's HTML. */
export function bbFoot(app, h, next) {
  const t = betTarget(app, h);
  if (!t) return next;
  const { R, k, P } = t;
  const me = app.me;
  const cur = R.pos[k - 1];
  // Out of money with no rebuy left (or not taken): scores only.
  if (cur.voids.has(me) && R.rebuys[me] >= 1) return `<div class="bb-brk"><b>$0</b><span>Scores only from here</span></div>${next}`;
  if (R.stack[me] <= 0.004 && cur.complete) return `<div class="bb-brk"><b>$0</b><span>Out of money</span><button class="link-btn bb-lk" data-act="bb-rebuy-sheet">Buy back in</button></div>${next}`;
  if (t.win === 'soon' || t.win === 'none') return next;
  const lc = lastCall(app, t, cur);
  const changing = app.ui.bbChange === t.hole;
  if (lc && lc.over) {
    if (changing) app.ui.bbChange = null;
    return statusLine(app, t, true) + next;
  }
  const undecidedCall = t.call && !callChoice(R, me, t.hole);
  if (!undecidedCall && t.mine && !changing) return statusLine(app, t, false) + next;
  const clock = lc ? `<span class="bb-last">last call 0:${String(Math.ceil(lc.left / 1000)).padStart(2, '0')}</span>` : '';
  const head = (sub, right) => `<div class="nh"><span class="nhn">Hole ${P.hole}</span><span class="mu">Par ${P.par}</span>${clock || `<span class="mu ellipsis">· ${sub}</span>`}${right}</div>`;
  if (undecidedCall) {
    const c = t.call;
    return `<div class="bb-next">${head('call out the leader', '')}<div class="bb-ticket">
      <button class="bb-side lit" data-act="bb-call" data-v="callout"><span class="t ellipsis">Call out ${esc(nm(app, c.leader))}</span><span class="w">${money(c.stake)} wins ${money(c.win)}</span></button>
      <button class="bb-side" data-act="bb-call" data-v="nocall"><span class="t">Not this hole</span><span class="w">Bet as usual</span></button></div></div>`;
  }
  const pair = otherPair(P, me);
  if (!pair || pair.some((id) => P.voids.has(id)) || P.voids.has(me)) return next;
  const called = callChoice(R, me, t.hole) === 'callout' ? `${esc(nm(app, t.call?.leader || ''))}’s called out · your bet` : 'your bet';
  const side = (id) => {
    const L = P.line[id], was = P.moved[id] != null ? ` · was ${fmtLine(P.moved[id])}` : '';
    const sel = t.mine && t.mine !== 'pass' && t.mine.on === id;
    return `<button class="bb-side lit${sel ? ' sel' : ''}" data-act="bb-bet" data-v="${esc(id)}" data-h="${P.hole}"><span class="t"><span class="ellipsis">${esc(nm(app, id))}</span> <span class="mono">${fmtLine(L)}</span></span><span class="w ellipsis">${money(R.st.bet)} wins ${money(lineWin(L, R.st.bet))}${was}</span></button>`;
  };
  return `<div class="bb-next">${head(called, `<button class="bb-lk" data-act="bb-pass" data-h="${P.hole}">Pass</button>`)}<div class="bb-ticket">${pair.map(side).join('')}</div></div>`;
}

function callChoice(R, me, hole) {
  const P = R.pos.find((x) => x && x.hole === hole);
  return P?.calls?.[me] || null;
}

function statusLine(app, t, locked) {
  const { R, P } = t;
  const b = t.mine;
  let txt;
  if (b && b !== 'pass') txt = `Hole ${P.hole} bet: <b>${money(R.st.bet)} on ${esc(nm(app, b.on))}</b> to win ${money(lineWin(P.line[b.on], R.st.bet))}`;
  else if (b === 'pass') txt = `Hole ${P.hole}: <b>you passed</b>`;
  else txt = `Hole ${P.hole}: <b>no bet</b>`;
  return `<div class="ce-status muted bb-st">${locked ? icon('lock', 14) : ''}<span class="ellipsis">${txt}</span>${locked ? '' : `<button class="bb-lk" data-act="bb-change" data-h="${P.hole}">Change</button>`}</div>`;
}

/** While a last call runs, Enter redraws every second (the countdown). */
export function bbTicking(app, h) {
  const t = betTarget(app, h);
  if (!t || t.win !== 'closed') return false;
  const lc = lastCall(app, t, t.R.pos[t.k - 1]);
  return !!lc && !lc.over;
}

/** Is the Next-hole button hidden behind the bet card right now? */
export function bbBlocksNext(app, h) {
  const html = bbFoot(app, h, '<i data-next></i>');
  return !html.includes('data-next');
}

export const bbActions = {
  'bb-bet': (el, ev, app) => { app.bbAct(Number(el.dataset.h), 'bet', el.dataset.v); app.ui.bbChange = null; },
  'bb-pass': (el, ev, app) => { app.bbAct(Number(el.dataset.h), 'pass'); app.ui.bbChange = null; },
  'bb-change': (el, ev, app) => { app.ui.bbChange = Number(el.dataset.h); app.render(); },
  'bb-call': (el, ev, app) => {
    const t = betTarget(app, app.ui.hole);
    if (t) app.bbAct(t.hole, el.dataset.v);
  },
};

export { holeAt };
