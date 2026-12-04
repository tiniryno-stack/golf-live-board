// bbsync.js — 040 Bet Blitz: this phone's view of the round's bets, passes, call-outs and rebuys.
//
// The server (bb_acts_for) returns your own rows, everyone's call-outs / rebuys, and the others' bets once a hole's
// lines have closed. Your own acts go into a small queue (glb.bbq.CODE, latest wins per player, hole and slot) and
// show at once; they send in the background like scores. A bet the server refuses because the lines had closed is
// dropped with a toast ("no bet"). Fetches: on load, after every score that lands, after another phone's "bb" note,
// and every 10 s while the round is open (bets have no realtime feed).

import * as db from './db.js';
import { fromSnap } from './betblitz.js';

const qKey = (code) => `glb.bbq.${code}`;
const slotOf = (k) => (k === 'bet' || k === 'pass' ? 'bet' : k === 'callout' || k === 'nocall' ? 'call' : k);

const S = { app: null, code: null, acts: [], decided: [], loaded: false, timer: null, soonT: null, flushing: false, ver: 0, memo: null, serverSkew: 0 };

export const isOn = () => !!S.code;
export const loaded = () => S.loaded;

function pending() { return S.code ? db.local.get(qKey(S.code), []) || [] : []; }
function setPending(list) { if (S.code) db.local.set(qKey(S.code), list); S.ver++; }

/** Start for a Bet Blitz round (app.js loadRound). */
export function start(app) {
  stop();
  S.app = app; S.code = app.code; S.acts = []; S.decided = []; S.loaded = false; S.ver++;
  fetchNow();
  S.timer = setInterval(() => { if (typeof document === 'undefined' || document.visibilityState !== 'hidden') { fetchNow(); flush(); } }, 10000);
  if (typeof window !== 'undefined') window.addEventListener('online', flush);
}

export function stop() {
  clearInterval(S.timer); clearTimeout(S.soonT);
  if (typeof window !== 'undefined') window.removeEventListener('online', flush);
  S.code = null; S.app = null; S.memo = null;
}

/** A fetch shortly (a score landed, another phone bet). */
export function soon(ms = 600) {
  if (!S.code) return;
  clearTimeout(S.soonT);
  S.soonT = setTimeout(fetchNow, ms);
}

export async function fetchNow() {
  const code = S.code;
  if (!code) return;
  try {
    const res = await db.api.bbActsFor(code);
    if (code !== S.code || !res?.ok) return;
    if (res.now) S.serverSkew = Date.parse(res.now) - Date.now();
    const sig = JSON.stringify([res.acts, res.decided]);
    const was = JSON.stringify([S.acts, S.decided]);
    S.acts = res.acts || []; S.decided = res.decided || [];
    const first = !S.loaded;
    S.loaded = true;
    if (sig !== was || first) { S.ver++; S.app?.render(); }
  } catch { /* offline: keep what we have */ }
}

/** Every act this phone knows: the server's plus your unsent ones (which win). */
export function acts() {
  const mine = pending().map((q) => ({ player_id: q.pid, hole: q.hole, kind: q.kind, on_player: q.on || null, updated_at: `9999-${q.ts}` }));
  return [...S.acts, ...mine];
}

/** Who has bet or passed on a hole (no sides): for the last call ending early. */
export function decidedOn(hole) {
  const ids = new Set(S.decided.filter((d) => Number(d.hole) === hole).map((d) => d.player_id));
  for (const q of pending()) if (q.hole === hole && slotOf(q.kind) === 'bet') ids.add(q.pid);
  return ids;
}

/** The whole round's money (betblitz.fromSnap), memoized per snapshot + acts. */
export function round(snap) {
  if (!snap) return null;
  if (S.memo && S.memo.snap === snap && S.memo.ver === S.ver) return S.memo.R;
  const R = fromSnap(snap, acts());
  S.memo = { snap, ver: S.ver, R };
  return R;
}

/** Bet, pass, call out, decline, rebuy: shows at once, sends in the background. */
export function act(pid, hole, kind, on = null) {
  if (!S.code) return;
  const list = pending().filter((q) => !(q.pid === pid && q.hole === hole && slotOf(q.kind) === slotOf(kind)));
  list.push({ pid, hole, kind, on, ts: Date.now() });
  setPending(list);
  S.app?.render();
  setTimeout(flush, 50);
}

export async function flush() {
  const code = S.code;
  if (!code || S.flushing) return;
  S.flushing = true;
  let sent = false;
  try {
    for (const q of pending()) {
      let res;
      try { res = await db.api.bbAct(code, q.pid, q.hole, q.kind, q.on || null); } catch { break; } // no signal: keep it
      if (code !== S.code) return;
      if (res?.error === 'not_open' && res.stage) continue; // the round isn't open yet: try again later
      // settled: drop it (a newer tap for the same slot stays queued)
      setPending(pending().filter((x) => !(x.pid === q.pid && x.hole === q.hole && slotOf(x.kind) === slotOf(q.kind) && x.ts === q.ts)));
      if (res?.ok) {
        S.acts = S.acts.filter((a) => !(a.player_id === q.pid && Number(a.hole) === q.hole && slotOf(a.kind) === slotOf(q.kind)));
        S.acts.push({ player_id: q.pid, hole: q.hole, kind: q.kind, on_player: q.on || null, updated_at: res.now || new Date().toISOString() });
        if (slotOf(q.kind) === 'bet' && !S.decided.some((d) => d.player_id === q.pid && Number(d.hole) === q.hole)) S.decided.push({ player_id: q.pid, hole: q.hole });
        S.ver++;
        sent = true;
      } else if (res?.error === 'closed' && slotOf(q.kind) !== 'rebuy') {
        S.app?.toast({ title: `Hole ${q.hole}: no bet`, sub: 'The lines had closed before it reached the others.' });
      } else if (res?.error === 'used') {
        S.app?.toast({ title: 'One rebuy a round', sub: 'You already bought back in.' });
      }
    }
  } finally {
    S.flushing = false;
    if (sent) { S.app?.bbNote?.(); }
    S.app?.render();
  }
}

/** Unsent acts (Home's update check never reloads over them). */
export const unsent = () => pending().length;
/** The server's clock, as this phone last heard it. */
export const serverNow = () => Date.now() + S.serverSkew;
