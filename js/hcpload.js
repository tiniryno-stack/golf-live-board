// hcpload.js — 041 Auto handicap: loading + the phone's cache. Fills app.ui.autoHcp[personId] =
//   { state: 'loading' | 'ready' | 'none' | 'error', index, n, used, rough } and re-renders (the open sheet too).
// Cache: glb.hcpx = { [personId]: { index, n, used, rough, at } } (≤ 60 people), shown at once and refreshed in the
// background when older than 6 hours. Not moved by Add to Home Screen (it rebuilds itself). Strokes are worked out from
// the index and the course on the spot (handicap.strokesFor).

import * as db from './db.js';
import { personRounds } from './locker.js';
import { handicapOf, strokesFor } from './handicap.js';

const KEY = 'glb.hcpx', MAX = 60, FRESH_MS = 6 * 3600 * 1000;
const inflight = new Set();
const SHEETS = ['hcp', 'lobby-hcp']; // the open sheets that show an Auto row redraw when it arrives

const today = () => new Date().toISOString().slice(0, 10);
const cache = () => { const c = db.local.get(KEY, {}); return c && typeof c === 'object' ? c : {}; };
function save(entries) {
  const c = { ...cache(), ...entries };
  const keep = Object.entries(c).sort((a, b) => (b[1]?.at || 0) - (a[1]?.at || 0)).slice(0, MAX);
  db.local.set(KEY, Object.fromEntries(keep));
}
const fromCache = (e) => (e.n ? { state: 'ready', index: e.index, n: e.n, used: e.used, rough: !!e.rough } : { state: 'none' });

/** Start loading the auto handicap of these people (cache first, then the server when stale or missing). */
export function loadAuto(app, personIds) {
  app.ui.autoHcp = app.ui.autoHcp || {};
  const ids = [...new Set((personIds || []).filter(Boolean))];
  const c = cache(), now = Date.now();
  const need = [];
  for (const id of ids) {
    const e = c[id];
    if (e && !app.ui.autoHcp[id]) app.ui.autoHcp[id] = fromCache(e);
    else if (!app.ui.autoHcp[id]) app.ui.autoHcp[id] = { state: 'loading' };
    if ((!e || now - (e.at || 0) > FRESH_MS) && !inflight.has(id)) need.push(id);
  }
  if (!need.length) return;
  need.forEach((id) => inflight.add(id));
  db.fetchHandicapRounds(need).then((rows) => {
    const t = today(), out = {};
    for (const id of need) {
      const h = handicapOf(personRounds(rows, id, t));
      out[id] = h ? { index: h.index, n: h.n, used: h.used, rough: h.rough, at: Date.now() } : { index: null, n: 0, used: 0, rough: false, at: Date.now() };
      app.ui.autoHcp[id] = fromCache(out[id]);
    }
    save(out);
  }).catch(() => {
    for (const id of need) if (app.ui.autoHcp[id]?.state === 'loading') app.ui.autoHcp[id] = { state: 'error' };
  }).finally(() => {
    need.forEach((id) => inflight.delete(id));
    if (app.sheet && SHEETS.includes(app.sheet.type)) app.openSheet(app.sheet.type, app.sheet.props);
    app.render();
  });
}

/** What the Auto button offers for one person on a course: null (hide the row) or { state, strokes, line }. */
export function autoFor(app, personId, course) {
  if (!personId) return null;
  const a = app.ui.autoHcp?.[personId];
  if (!a || a.state === 'error') return null;
  if (a.state === 'loading') return { state: 'loading', strokes: null, line: 'Looking at past rounds…' };
  if (a.state === 'none') return { state: 'none', strokes: null, line: 'No finished rounds yet' };
  const strokes = strokesFor(a.index, course);
  return {
    state: 'ready', strokes, index: a.index,
    line: a.rough ? `Rough: only ${a.n} round${a.n === 1 ? '' : 's'} so far` : `${a.index.toFixed(1)} from ${a.n} rounds`,
  };
}
