// skenter.js — 042 Skins on the calm Enter (SPEC §3.3). enter.js calls these only when app.isSkins().
//
//   skMatchLine(app, h)   the pot stack + "Skin $8 · 1 carry"; once the hole's last score lands, the result:
//                         "Yours · +$6" (green) / "Sean takes it · $8" / "Tied · carries to hole 7";
//                         another tee time still behind: "Skin $4+ · waiting on hole 4"
//   skLockedBit(app, h)   the locked line's result: "Sean · $8" / "carried"
//   skQuietTag(app, p, h) "· skin" after the winner's name in the quiet row
// Pure money comes from skins.js (app.sk()).

import { esc } from '../ui.js';
import { posOf, HOLES } from '../scoring.js';
import { money } from '../skins.js';
import { potStack } from './skboard.js';

const nm = (app, id) => app.snapshot.playerById.get(id)?.name || '?';
const posAt = (app, h) => posOf(app.snapshot.settings, h);
const DROP_MS = 750;

const carries = (n) => (n > 0 ? ` · ${n} carr${n === 1 ? 'y' : 'ies'}` : '');

/** The match line's inner HTML for a live hole. */
export function skMatchLine(app, h) {
  const R = app.sk();
  if (!R) return '';
  const k = posAt(app, h), P = R.pos[k];
  if (!P) return '';
  if (P.off) return '<span class="ce-us ellipsis">Warm-up · this hole doesn’t count</span>'; // the organizer took it out
  const me = app.me;
  // the hole's last score is in and it has settled: the result
  if (P.settled) {
    if (P.winner) {
      if (P.winner === me) return `<span class="ce-us ellipsis sk-worth">${potStack(P.worth)}<b class="sk-y">Yours · ${money(P.delta[me], { signed: true })}</b></span>`;
      return `<span class="ce-us ellipsis sk-worth">${potStack(P.worth)}<span class="ellipsis">${esc(nm(app, P.winner))} takes it · $${P.pot}</span></span>`;
    }
    if (P.split) {
      const mine = P.split.includes(me) && P.split.length < R.n;
      const txt = P.split.length === R.n ? 'Tied · nobody takes it' : mine ? `Split · ${money(P.delta[me], { signed: true })}` : `Split · $${P.pot}`;
      return `<span class="ce-us ellipsis sk-worth">${potStack(P.worth)}${mine ? `<b class="sk-y">${txt}</b>` : `<span>${txt}</span>`}</span>`;
    }
    const nxP = R.pos.slice(k + 1).find((x) => x && !x.off);
    const nx = nxP ? nxP.hole : null;
    return `<span class="ce-us ellipsis sk-worth">${potStack(P.worth + 1)}<span class="ellipsis">Tied · carries${nx ? ` to hole ${nx}` : ''}</span></span>`;
  }
  // worth not known yet: an earlier hole waits on the other tee time
  if (P.worth == null) {
    const wait = R.pos.find((x) => x && !x.settled && !x.off);
    const lo = (P.atLeast + 1) * R.n * R.stake;
    return `<span class="ce-us ellipsis sk-worth">${potStack(P.atLeast + 1)}<span class="ellipsis">Skin $${lo}+ · waiting on hole ${wait ? wait.hole : h}</span></span>`;
  }
  // arriving on a hole a tie just fed: the newest coin drops in once
  const now = Date.now();
  app.ui.skSeen = app.ui.skSeen || {};
  if (P.carryIn > 0 && !app.ui.skSeen[h]) { app.ui.skSeen[h] = true; app.ui.skDrop = { hole: h, at: now }; }
  const drop = app.ui.skDrop && app.ui.skDrop.hole === h && now - app.ui.skDrop.at < DROP_MS + 400;
  const stack = potStack(P.worth, { drop });
  return `<span class="ce-us ellipsis sk-worth"${drop ? ` data-t0="${app.ui.skDrop.at}"` : ''}>${stack}<span class="ellipsis">Skin $${P.pot}${carries(P.carryIn)}</span></span>`;
}

/** The locked line's result for a played hole: "Sean · $8", "carried". */
export function skLockedBit(app, h) {
  const R = app.sk();
  const P = R?.pos[posAt(app, h)];
  if (P?.off) return 'doesn’t count';
  if (!P?.settled) return '';
  if (P.winner) return `${esc(P.winner === app.me ? 'You' : nm(app, P.winner))} · $${P.pot}`;
  if (P.split) return P.split.length === R.n ? 'nobody' : `split · $${P.pot}`;
  return 'carried';
}

/** "· skin" after the player who took this hole (the quiet row = the rest of your tee time). */
export function skQuietTag(app, p, h) {
  const R = app.sk();
  const P = R?.pos[posAt(app, h)];
  return P?.settled && P.winner === p.id ? '<small class="bb-your">· skin</small>' : '';
}
