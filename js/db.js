// db.js — everything that talks to Supabase: load a round, device ID + name
// claim, leave, let-them-in, RPC writes, realtime, the offline queue, and the
// organizer's audit log. No DOM here; app.js decides what to show.

import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';
import { migratedOwner } from './identity.js';
import { homeCard, keepQueued, parseTime, lobbyState } from './lobby.js';

// ───────────────────────────────────────────── local storage (never throws)

// Test phones (sim.html): `?sim=3` gives this page its own storage space ("sim3.glb.…"), so
// 8 copies of the app in one browser act like 8 phones (own device ID, own name, own PIN).
export const SIM = (() => {
  try {
    const m = /[?&]sim=([1-9]|1[0-6])(&|$)/.exec(location.search);
    return m ? Number(m[1]) : 0;
  } catch {
    return 0;
  }
})();
const PREFIX = SIM ? `sim${SIM}.` : '';

export const local = {
  get(key, fallback = null) {
    try {
      const v = localStorage.getItem(PREFIX + key);
      return v == null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch { /* private mode / full: in-memory only */ }
  },
  del(key) {
    try {
      localStorage.removeItem(PREFIX + key);
    } catch { /* ignore */ }
  },
  /** This phone's keys (without the test-phone prefix). */
  keys() {
    try {
      const all = Object.keys(localStorage);
      return PREFIX ? all.filter((k) => k.startsWith(PREFIX)).map((k) => k.slice(PREFIX.length)) : all.filter((k) => !/^sim\d+\./.test(k));
    } catch {
      return [];
    }
  },
};

export function uuid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ───────────────────────────────────────────── moving to the home screen app
// iPhone gives a home screen app its own storage, apart from Safari's, so it would start as a new
// phone. Home's "Add to Home Screen" button puts this phone's keys into the page link
// (`#move=…`, after the # so it never reaches a server); iPhone saves that link with the icon, and
// on its first open the home screen app copies the keys in and clears the link. Safari ignores it,
// so a link sent by mistake does nothing in a friend's browser.

/** Running as a home screen app (no Safari bars)? Tests set `__GLB_STANDALONE`. */
export const STANDALONE = (() => {
  try {
    if (typeof globalThis.__GLB_STANDALONE === 'boolean') return globalThis.__GLB_STANDALONE;
    return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  } catch {
    return false;
  }
})();

/** iPhone / iPad (Safari's Add to Home Screen steps). Tests set `__GLB_IOS`. */
export function isIOS() {
  if (typeof globalThis.__GLB_IOS === 'boolean') return globalThis.__GLB_IOS;
  try { return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); } catch { return false; }
}

/** An iPhone or Android phone (not an iPad or a computer): the app-only gate's devices (024 §6).
 *  Tests set `__GLB_PHONE` (or `__GLB_IOS`). */
export function isPhone() {
  if (typeof globalThis.__GLB_PHONE === 'boolean') return globalThis.__GLB_PHONE;
  if (typeof globalThis.__GLB_IOS === 'boolean') return globalThis.__GLB_IOS;
  try { return /iPhone|iPod|Android/.test(navigator.userAgent); } catch { return false; }
}

const MOVE_KEYS =/^glb\.(device|recent|people|theme|crews|crew$|owner$|hasApp$|me\.|admin\.|brief\.|who\.|coach\.|seen\.|lobbyhost\.)/;
const toB64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));

/** The link that carries this phone over: `#move=…` (device ID, owner, rounds, crew, organizer PINs).
 *  `round` (024 §6) = a round code: the home screen app then opens straight into that round. */
export function moveLink(round = null) {
  const keys = {};
  for (const k of local.keys()) {
    if (!MOVE_KEYS.test(k)) continue;
    // 025 rev: a link made for one round (the lobby's Add to Home Screen steps show it in the address bar) carries no
    // organizer PIN for any other round.
    if (round && k.startsWith('glb.admin.') && k !== `glb.admin.${round}`) continue;
    keys[k] = local.get(k);
  }
  return `#move=${toB64(JSON.stringify({ v: 1, keys, ...(round ? { round } : {}) }))}`;
}

/** On load: take a `#move=` link (home screen app only, and only if it isn't set up yet), then clear it. */
export const moved = (() => {
  try {
    const m = /^#move=([A-Za-z0-9_-]+)$/.exec(location.hash);
    if (!m) return false;
    history.replaceState(null, '', `${location.pathname}${location.search}#/`);
    if (!STANDALONE) {
      // 025 rev: a reload in Safari while the Add to Home Screen steps show the move link goes back to that round,
      // but only on the phone that made it (the round is in its own Recent rounds). A mis-sent link still does nothing.
      try {
        const r = JSON.parse(fromB64(m[1]))?.round;
        const mine = (local.get('glb.recent') || []).some((x) => x?.code === r);
        if (typeof r === 'string' && /^[A-Z0-9]{4,8}$/.test(r) && mine) history.replaceState(null, '', `${location.pathname}${location.search}#/e/${r}`);
      } catch { /* Home */ }
      return false;
    }
    const data = JSON.parse(fromB64(m[1]));
    // 024 §6: a move link made for one round opens the home screen app straight into it.
    const round = typeof data?.round === 'string' && /^[A-Z0-9]{4,8}$/.test(data.round) ? data.round : null;
    if (round) history.replaceState(null, '', `${location.pathname}${location.search}#/e/${round}`);
    if (local.keys().some((k) => k.startsWith('glb.me.'))) return false;
    if (data?.v !== 1 || !data.keys || typeof data.keys !== 'object') return false;
    let n = 0;
    for (const [k, v] of Object.entries(data.keys)) {
      if (!MOVE_KEYS.test(k)) continue;
      if (k === 'glb.device' && !(typeof v === 'string' && UUID_RE.test(v))) continue;
      local.set(k, v);
      n++;
    }
    if (data.keys['glb.theme'] === 'light') document.documentElement.dataset.theme = 'light';
    return n > 0;
  } catch {
    return false;
  }
})();

/** Random per-phone ID, generated once and kept in localStorage. Never sent back to other phones. */
export const deviceId = (() => {
  let id = local.get('glb.device');
  if (typeof id !== 'string' || !UUID_RE.test(id)) {
    id = uuid();
    local.set('glb.device', id);
  }
  return id;
})();

export const normCode = (c) => String(c || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

// Per-round memory on this phone
export const me = {
  get: (code) => local.get(`glb.me.${code}`),
  set: (code, pid) => (pid ? local.set(`glb.me.${code}`, pid) : local.del(`glb.me.${code}`)),
};
export const admin = {
  get: (code) => local.get(`glb.admin.${code}`),
  set: (code, pin) => (pin ? local.set(`glb.admin.${code}`, pin) : local.del(`glb.admin.${code}`)),
};

/**
 * Crews this phone belongs to (feature 006): [{ id, name, me }] in glb.crews, the selected one in glb.crew.
 * A phone is in a crew by knowing its id: from an invite, from starting it, or from a round it played in.
 * `me` = this phone's person in that crew (from "Which one are you?" or the round it played).
 */
export const crews = {
  all() {
    const list = local.get('glb.crews', []);
    const known = new Set(list.map((c) => c.id));
    for (const r of local.get('glb.recent', [])) {
      if (r.crew_id && !known.has(r.crew_id) && !r.practice) { list.push({ id: r.crew_id, name: null, me: r.personId || null }); known.add(r.crew_id); }
    }
    return list;
  },
  save(list) { local.set('glb.crews', list); },
  get(id) { return crews.all().find((c) => c.id === id) || null; },
  /** Add or update one crew (name / me), keeping the others. */
  put(c) {
    const list = crews.all();
    const i = list.findIndex((x) => x.id === c.id);
    if (i >= 0) list[i] = { ...list[i], ...Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined)) };
    else list.unshift({ id: c.id, name: c.name ?? null, me: c.me ?? null });
    crews.save(list);
  },
  leave(id) {
    crews.save(crews.all().filter((c) => c.id !== id));
    local.set('glb.crewsLeft', [...new Set([...(local.get('glb.crewsLeft', [])), id])]);
    if (local.get('glb.crew') === id) local.del('glb.crew');
  },
  /** The crew Home shows: the last one picked, else the newest. Crews you left stay gone. */
  current() {
    const left = new Set(local.get('glb.crewsLeft', []));
    const list = crews.all().filter((c) => !left.has(c.id));
    return list.find((c) => c.id === local.get('glb.crew')) || list[0] || null;
  },
  visible() {
    const left = new Set(local.get('glb.crewsLeft', []));
    return crews.all().filter((c) => !left.has(c.id));
  },
  select(id) { local.set('glb.crew', id); local.set('glb.crewsLeft', (local.get('glb.crewsLeft', [])).filter((x) => x !== id)); },
};

/** Recent rounds opened on this phone (Home + "Run it back"). */
export const recent = {
  all: () => local.get('glb.recent', []),
  remove(code) {
    local.set('glb.recent', recent.all().filter((r) => r.code !== code));
  },
  remember(ev) {
    if (!ev?.code) return;
    const was = recent.all().find((r) => r.code === ev.code);
    const list = recent.all().filter((r) => r.code !== ev.code);
    list.unshift({
      ...(was?.lobbyPid ? { lobbyPid: was.lobbyPid } : {}), ...(was?.lobby ? { lobby: was.lobby } : {}), // 025: who this phone was
      code: ev.code, name: ev.name, played_on: ev.played_on || null, crew_id: ev.crew_id || null,
      practice: String(ev.settings?.practice) === 'true' || undefined,
      course: ev.course?.shortName || ev.course?.name || '', at: Date.now(),
    });
    local.set('glb.recent', list.slice(0, 12));
  },
  /** Home's summary for a round (game, your name, live hole / place, how it went): merged in, keeps its spot. */
  note(code, patch) {
    if (!code || !patch) return;
    const list = recent.all();
    const i = list.findIndex((r) => r.code === code);
    if (i < 0) return;
    const { live, result, ...rest } = list[i];
    const next = { ...rest, ...patch, seen: Date.now() };
    if (!patch.live) delete next.live;
    if (!patch.result) delete next.result;
    if (!patch.lobby) delete next.lobby; // 025: Home's Coming up card (lobbyPid stays: who this phone was)
    const strip = (o) => JSON.stringify({ ...o, seen: 0 });
    if (strip(next) === strip(list[i])) return; // nothing new: don't rewrite storage on every redraw
    list[i] = next;
    local.set('glb.recent', list);
  },
};

/**
 * 025: refresh Home's "Coming up" cards from the server (one select for the lobby rounds this phone knows, not past):
 * teams drafted, start times, a spot given to a sub, called off. Returns how many cards changed.
 */
export async function refreshLobbies(nowMs = Date.now()) {
  const today = new Date(nowMs - 86400000).toISOString().slice(0, 10);
  // Dec 4: also today's rounds that lost their card when scoring opened but were never entered on this phone (no
  // `live` yet), so they come back on Home as the live card instead of only a row under Rounds → Other rounds.
  const mine = recent.all().filter((r) => (r.lobby && (!r.played_on || r.played_on >= today))
    || (!r.lobby && !r.live && !r.done && !r.practice && r.played_on && r.played_on >= today));
  if (!mine.length) return 0;
  const rows = (await select(sb().from('events').select('code,name,played_on,course,roster,settings').in('code', mine.map((r) => r.code)))) || [];
  const o = owner.get();
  let n = 0;
  const list = recent.all();
  for (const ev of rows) {
    const i = list.findIndex((r) => r.code === ev.code);
    if (i < 0) continue;
    const card = homeCard(ev, { pid: list[i].lobbyPid || null, personId: o?.personId || null }, nowMs);
    const next = { ...list[i], played_on: ev.played_on || list[i].played_on, lobby: card || undefined };
    if (!card) delete next.lobby;
    // Scoring is open: show it on Home as live ("Back in ›") until the round's own summary takes over.
    let st = null;
    try { st = lobbyState(ev, nowMs); } catch { /* an old shape */ }
    if (!card && st?.open && !st.past && st.stage !== 'off' && !next.live && !next.done) { next.live = { hole: null, line: '' }; next.seen = nowMs; }
    if (JSON.stringify(next) !== JSON.stringify(list[i])) { list[i] = next; n++; }
  }
  if (n) local.set('glb.recent', list);
  return n;
}

/** 025: the server's clock minus this phone's (ms), learned from answers that carry `now`. */
export const clock = {
  skew: 0,
  learn(serverNow) {
    const t = parseTime(serverNow);
    if (Number.isFinite(t)) clock.skew = t - Date.now();
  },
  now: () => Date.now() + clock.skew,
};

/** The people this phone has played as (personId), so a new phone or home screen app can find its rounds (Nov 5). */
export const people = {
  all: () => local.get('glb.people', []),
  add(personId) {
    if (!personId) return;
    const list = people.all();
    if (!list.includes(personId)) local.set('glb.people', [...list, personId].slice(-6));
  },
};

/**
 * The owner (024 §2): the one person this device belongs to, glb.owner = { personId, name }.
 * Set on the first real pick (Yes, that's me), never from a practice round, never by playing as
 * someone else; only "I'm not <name>" clears it. A cleared owner is stored as { personId: null }
 * so the one-time migration below never brings it back.
 */
export const owner = {
  get() {
    const o = local.get('glb.owner');
    return o?.personId ? o : null;
  },
  set(personId, name = null) {
    if (!personId) return;
    local.set('glb.owner', { personId, name: name || null });
    people.add(personId); // Home finds this person's rounds on a new phone
  },
  /** Fill in the name the first time a round shows it (a migrated owner only has the personId). */
  name(personId, name) {
    const o = owner.get();
    if (o && o.personId === personId && name && o.name !== name) local.set('glb.owner', { ...o, name });
  },
  clear() {
    const o = owner.get();
    local.set('glb.owner', { personId: null });
    if (!o) return;
    // Forget them everywhere this phone thought they were "me", so nothing puts them back.
    local.set('glb.people', people.all().filter((id) => id !== o.personId));
    const list = local.get('glb.crews', []);
    if (list.some((c) => c.me === o.personId)) crews.save(list.map((c) => (c.me === o.personId ? { ...c, me: null } : c)));
  },
};

// First run of 024 on a phone that played before: the owner is the crew `me`, else the first person
// it played as. Runs only while glb.owner has never been written (after a #move= link is taken in).
(() => {
  if (local.get('glb.owner') !== null) return; // missing key → null; a cleared owner is an object
  const pid = migratedOwner({ crews: local.get('glb.crews', []), people: people.all() });
  if (pid) local.set('glb.owner', { personId: pid, name: null });
})();

/**
 * Rounds you're in that this phone has never opened (a new phone, or the home screen app's own storage):
 * every event whose roster has the owner (024: only the owner; glb.people while there's no owner yet).
 * Added to Recent rounds in date order, newest first. Returns how many were added.
 */
export let lastSynced = [];
export async function syncMyRounds(fallbackIds = []) {
  const o = owner.get();
  let ids = o ? [o.personId] : people.all();
  if (!ids.length) ids = fallbackIds.filter(Boolean); // 037: the preview copy acts as Andrew on a browser with no rounds
  if (!ids.length) return 0;
  const found = new Map();
  for (const personId of ids) {
    const rows = (await select(sb().from('events').select('code,name,played_on,crew_id,course,roster,settings,created_at')
      .contains('roster', { players: [{ personId }] }).order('created_at', { ascending: false }).limit(20))) || [];
    for (const r of rows) found.set(r.code, r);
  }
  const have = new Set(recent.all().map((r) => r.code));
  const add = [...found.values()].filter((r) => !have.has(r.code) && String(r.settings?.practice) !== 'true');
  if (!add.length) return 0;
  const rows = add.map((ev) => ({
    code: ev.code, name: ev.name, played_on: ev.played_on || null, crew_id: ev.crew_id || null,
    course: ev.course?.shortName || ev.course?.name || '', at: Date.parse(ev.created_at) || 0, synced: true,
    // Nov 24: a round that hasn't started goes straight under Coming up (refreshLobbies only updates known lobbies)
    ...(() => { try { const c = homeCard(ev, { pid: null, personId: o?.personId || null }, clock.now()); return c ? { lobby: c } : {}; } catch { return {}; } })(),
  }));
  const list = [...recent.all(), ...rows].sort((a, b) => (b.at || 0) - (a.at || 0));
  local.set('glb.recent', list.slice(0, 12));
  lastSynced = rows; // Nov 24: a resumed app away from Home toasts the newest one
  return rows.length;
}

/**
 * Home, once per open: rounds in this phone's Recent list that no longer exist (deleted by the organizer, or a cleanup)
 * are forgotten, so Home never lists a round that opens on "No round". Only on a successful answer from the server:
 * no signal (select throws) changes nothing. Returns how many were dropped.
 */
export async function pruneGoneRounds() {
  const codes = [...new Set(recent.all().map((r) => r.code).filter((c) => /^[A-Z0-9]{4,8}$/.test(String(c || ''))))];
  if (!codes.length) return 0;
  const rows = await select(sb().from('events').select('code').in('code', codes));
  if (!Array.isArray(rows)) return 0;
  const alive = new Set(rows.map((r) => r.code));
  const gone = codes.filter((c) => !alive.has(c));
  gone.forEach(forgetRound);
  return gone.length;
}

/** Forget everything this phone kept about a round (after it's deleted). */
export function forgetRound(code) {
  if (!code) return;
  recent.remove(code);
  try {
    const re = new RegExp(`^glb\\.[A-Za-z]+\\.${code}(\\.|$)`);
    for (const k of local.keys()) if (re.test(k)) local.del(k);
  } catch { /* storage unavailable */ }
}

// ───────────────────────────────────────────── client

let client = null;
export function sb() {
  if (!client) {
    if (!globalThis.supabase?.createClient) throw new Error('Supabase library did not load');
    client = globalThis.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      realtime: { params: { eventsPerSecond: 20 } },
    });
  }
  return client;
}

/** Thrown when the request never got an answer (no signal, server down). */
export class NetworkError extends Error {
  constructor(message, code) {
    super(message || 'No connection');
    this.network = true;
    this.code = code || null; // e.g. PGRST202 = function not in the database yet
  }
}

async function rpc(name, args) {
  let res;
  try {
    res = await sb().rpc(name, args);
  } catch (e) {
    throw new NetworkError(e?.message);
  }
  if (res.error) throw new NetworkError(res.error.message, res.error.code);
  return res.data || { ok: false, error: 'empty_response' };
}

async function select(query) {
  let res;
  try {
    res = await query;
  } catch (e) {
    throw new NetworkError(e?.message);
  }
  if (res.error) throw new NetworkError(res.error.message);
  return res.data;
}

// ───────────────────────────────────────────── reads

const SCORE_COLS = 'player_id,hole,strokes,updated_by,updated_at';

export async function fetchEvent(code) {
  return select(sb().from('events').select('*').eq('code', normCode(code)).maybeSingle());
}

export async function fetchScores(eventId) {
  return (await select(sb().from('scores').select(SCORE_COLS).eq('event_id', eventId))) || [];
}

export async function fetchJoinRequests(eventId) {
  const since = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  return (await select(
    sb().from('join_requests').select('*').eq('event_id', eventId).eq('status', 'pending').gte('created_at', since)
  )) || [];
}

/** Round + its scores + pending "let them in" asks. Null if the code doesn't exist. */
export async function fetchRound(code) {
  const event = await fetchEvent(code);
  if (!event) return null;
  const [scores, joinRequests] = await Promise.all([fetchScores(event.id), fetchJoinRequests(event.id)]);
  return { event, scores, joinRequests };
}

/** Every round in a crew, with scores — for Season standings and past names in Setup. */
export async function fetchCrewRounds(crewId) {
  if (!crewId) return [];
  const events = (await select(sb().from('events').select('*').eq('crew_id', crewId).order('played_on'))) || [];
  if (!events.length) return [];
  const ids = events.map((e) => e.id);
  const scores = (await select(sb().from('scores').select(`event_id,${SCORE_COLS}`).in('event_id', ids))) || [];
  return events.map((event) => ({ event, scores: scores.filter((s) => s.event_id === event.id) }));
}

/**
 * 035 Scorecard locker: every round a person is on (no limit), each with only that player's scores
 * (two .eq() filters per round, in parallel; never a whole round's scores, never .or()).
 */
export async function fetchPersonRounds(personId) {
  if (!personId) return [];
  const events = (await select(sb().from('events').select('id,code,name,played_on,created_at,finalized_at,course,roster,settings,crew_id')
    .contains('roster', { players: [{ personId }] }))) || [];
  const keep = events.filter((e) => String(e.settings?.practice) !== 'true');
  // 036 §6.1: the card back lists everyone who finished, so fetch each round's whole score set (≤ 16 × 18 rows),
  // one query per round, in parallel. Never one query across all rounds (the 1,000-row limit, 035 §4.2).
  return Promise.all(keep.map(async (event) => {
    const p = (event.roster?.players || []).find((x) => x?.personId === personId);
    const scores = p ? (await select(sb().from('scores').select('player_id,hole,strokes').eq('event_id', event.id))) || [] : [];
    return { event, scores };
  }));
}

/** 041: the rounds behind some people's auto handicaps: [{ event, scores }] (locker.personRounds' input). One events
 *  query per person, de-duplicated by id, then one small scores query per round for just those people's players. */
export async function fetchHandicapRounds(personIds) {
  const ids = [...new Set((personIds || []).filter(Boolean))];
  if (!ids.length) return [];
  const lists = await Promise.all(ids.map((personId) => select(sb().from('events').select('id,code,name,played_on,created_at,finalized_at,course,roster,settings,crew_id')
    .contains('roster', { players: [{ personId }] }))));
  const byId = new Map();
  for (const e of lists.flat()) if (e && String(e.settings?.practice) !== 'true' && !byId.has(e.id)) byId.set(e.id, e);
  return Promise.all([...byId.values()].map(async (event) => {
    const pids = (event.roster?.players || []).filter((p) => p && ids.includes(p.personId)).map((p) => p.id);
    const scores = pids.length ? (await select(sb().from('scores').select('player_id,hole,strokes').eq('event_id', event.id).in('player_id', pids))) || [] : [];
    return { event, scores };
  }));
}

/** 035: rosters of some rounds by code (to find who this phone played as when it has no owner). */
export async function fetchRosters(codes) {
  const list = [...new Set((codes || []).filter((c) => /^[A-Z0-9]{4,8}$/.test(String(c || ''))))];
  if (!list.length) return [];
  return (await select(sb().from('events').select('code,roster,settings').in('code', list))) || [];
}

/** 035: which of a person's packs were opened (card_opens rows). */
export async function fetchCardOpens(personId) {
  if (!personId) return [];
  return (await select(sb().from('card_opens').select('event_id,person_id,player_id,opened_at').eq('person_id', personId))) || [];
}

/** 035: packs opened on this phone while offline: [{ code, personId }], sent on the next load. */
export const lockerPending = {
  all: () => local.get('glb.lockerPending', []),
  add(code, personId) {
    const list = lockerPending.all();
    if (!list.some((x) => x.code === code && x.personId === personId)) local.set('glb.lockerPending', [...list, { code, personId }].slice(-60));
  },
  remove(code, personId) {
    local.set('glb.lockerPending', lockerPending.all().filter((x) => !(x.code === code && x.personId === personId)));
  },
};

// ───────────────────────────────────────────── write functions (all return { ok, error?, ... })

export const api = {
  createEvent: ({ name, course, roster, settings, playedOn, crewId }) =>
    rpc('create_event', {
      p_name: name, p_course: course, p_roster: roster, p_settings: settings,
      p_played_on: playedOn || null, p_crew_id: crewId || null,
    }),
  verifyAdmin: (code, pin) => rpc('verify_admin', { p_code: code, p_admin_pin: pin }),
  claimedPlayers: (code) => rpc('claimed_players', { p_code: code }),
  whoami: async (code) => {
    const res = await rpc('whoami', { p_code: code, p_device_id: deviceId });
    if (res?.now) clock.learn(res.now); // 025: the server decides when scoring opens
    return res;
  },
  // 025 · Team Ryder Cup lobby
  markInApp: async (code) => {
    const res = await rpc('mark_in_app', { p_code: code, p_device_id: deviceId });
    if (res?.now) clock.learn(res.now);
    return res;
  },
  // Nov 24: has this person opened a round in the home screen app? Safari asks before it claims their spot.
  personHasApp: (personId) => rpc('person_has_app', { p_person_id: personId }),
  lobbyStatus: (code, pin) => rpc('lobby_status', { p_code: code, p_admin_pin: pin }),
  lobbyCounts: (code) => rpc('lobby_counts', { p_code: code }),
  setRoundDate: (code, pin, date, opensAt = null) => rpc('set_round_date', { p_code: code, p_admin_pin: pin, p_date: date, p_opens_at: opensAt }),
  claimPlayer: (code, playerId) => rpc('claim_player', { p_code: code, p_player_id: playerId, p_device_id: deviceId }),
  leaveRound: (code) => rpc('leave_round', { p_code: code, p_device_id: deviceId }),
  notMe: (code) => rpc('not_me', { p_code: code, p_device_id: deviceId }), // 024 §4: "I'm not Baker"
  requestJoin: (code, playerId) => rpc('request_join', { p_code: code, p_player_id: playerId, p_device_id: deviceId }),
  approveJoin: (code, requestId, adminPin = null) =>
    rpc('approve_join', { p_code: code, p_approver_device_id: deviceId, p_request_id: requestId, p_admin_pin: adminPin }),
  denyJoin: (code, requestId, adminPin = null) =>
    rpc('deny_join', { p_code: code, p_approver_device_id: deviceId, p_request_id: requestId, p_admin_pin: adminPin }),
  updateEvent: (code, pin, { course, roster, settings, name }) =>
    rpc('update_event', { p_code: code, p_admin_pin: pin, p_course: course, p_roster: roster, p_settings: settings, p_name: name ?? null }),
  releasePlayer: (code, pin, playerId) => rpc('release_player', { p_code: code, p_admin_pin: pin, p_player_id: playerId }),
  auditLog: (code, pin) => rpc('get_audit_log', { p_code: code, p_admin_pin: pin }),
  resetRound: (code, pin) => rpc('reset_round', { p_code: code, p_admin_pin: pin }),
  finalizeRound: (code, pin, final = true) => rpc('finalize_round', { p_code: code, p_admin_pin: pin, p_final: final }),
  pickTeamName: (code, name) => rpc('pick_team_name', { p_code: code, p_device_id: deviceId, p_name: name }),
  deleteRound: (code, pin) => rpc('delete_round', { p_code: code, p_admin_pin: pin }),
  // Crews + people (Oct 21): who's in a crew, and whether a full name is free.
  crewPeople: (crewId) => rpc('crew_people', { p_crew_id: crewId }),
  personNameCheck: ({ first, last, nickname = null, crewId = null, personId = null }) =>
    rpc('person_name_check', { p_first: first, p_last: last, p_nickname: nickname, p_crew_id: crewId, p_person_id: personId }),
  // Crews step 2+ (features 006–009)
  crewInfo: (crewId) => rpc('crew_info', { p_crew_id: crewId, p_device_id: deviceId }),
  crewByInvite: (code) => rpc('crew_by_invite', { p_code: code }),
  createCrew: (name, personId = null) => rpc('create_crew', { p_device_id: deviceId, p_name: name, p_person_id: personId }),
  renameCrew: (crewId, name) => rpc('rename_crew', { p_crew_id: crewId, p_device_id: deviceId, p_name: name }),
  resetInvite: (crewId) => rpc('reset_invite', { p_crew_id: crewId, p_device_id: deviceId }),
  claimCrewPerson: (crewId, personId) => rpc('claim_crew_person', { p_crew_id: crewId, p_device_id: deviceId, p_person_id: personId }),
  crewNewPerson: (crewId, { first, last, nickname = null }) =>
    rpc('crew_new_person', { p_crew_id: crewId, p_device_id: deviceId, p_first: first, p_last: last, p_nickname: nickname }),
  removeCrewPerson: (crewId, personId) => rpc('remove_crew_person', { p_crew_id: crewId, p_device_id: deviceId, p_person_id: personId }),
  startSeason: (crewId, name, startsOn = null) => rpc('start_season', { p_crew_id: crewId, p_device_id: deviceId, p_name: name, p_starts_on: startsOn }),
  // 035 Scorecard locker
  // 040 Bet Blitz: a bet / pass / call-out / rebuy for your own player, and what this phone may see.
  bbAct: (code, playerId, hole, kind, on = null) => rpc('bb_act', { p_code: code, p_device_id: deviceId, p_player_id: playerId, p_hole: hole, p_kind: kind, p_on: on }),
  bbActsFor: (code) => rpc('bb_acts_for', { p_code: code, p_device_id: deviceId }),
  openCard: (code, personId) => rpc('open_card', { p_code: code, p_person_id: personId, p_device_id: deviceId }),
  lockerAdmin: () => rpc('locker_admin', {}),
  upsertScore: (code, playerId, hole, strokes) =>
    rpc('upsert_score', { p_code: code, p_device_id: deviceId, p_player_id: playerId, p_hole: hole, p_strokes: strokes }),
  fillScore: (code, playerId, hole, strokes) =>
    rpc('fill_score', { p_code: code, p_device_id: deviceId, p_player_id: playerId, p_hole: hole, p_strokes: strokes }),
  adminUpsertScore: (code, pin, playerId, hole, strokes) =>
    rpc('admin_upsert_score', { p_code: code, p_admin_pin: pin, p_player_id: playerId, p_hole: hole, p_strokes: strokes }),
};

// ───────────────────────────────────────────── offline queue
// Score writes go into a localStorage queue keyed by (player, hole) — latest value
// wins — then flush in the background. Retry on `online`, on returning to the
// page, and every 15s. A write the server rejects is dropped, not retried.

const qKey = (code) => `glb.queue.${code}`;

export const queue = {
  items: (code) => local.get(qKey(code), []),
  count: (code) => queue.items(code).length,
  /** Nov 24: unsent scores in any round on this phone (the update check never reloads over them). */
  any: () => { try { return local.keys().some((k) => k.startsWith('glb.queue.') && (local.get(k, []) || []).length > 0); } catch { return false; } },
  has: (code, playerId, hole) => queue.items(code).some((i) => i.playerId === playerId && i.hole === hole),
  value: (code, playerId, hole) => queue.items(code).find((i) => i.playerId === playerId && i.hole === hole),
  put(code, item) {
    const list = queue.items(code).filter((i) => !(i.playerId === item.playerId && i.hole === item.hole));
    list.push({ ...item, ts: Date.now() });
    local.set(qKey(code), list);
  },
  clear: (code) => local.del(qKey(code)),
  /** Remove only if nobody queued a newer value for the same cell meanwhile. */
  settle(code, item) {
    const list = queue.items(code).filter(
      (i) => !(i.playerId === item.playerId && i.hole === item.hole && i.strokes === item.strokes && i.admin === item.admin)
    );
    local.set(qKey(code), list);
  },
};

const sync = { code: null, timer: null, interval: null, flushing: false, again: false, handlers: {}, pin: () => null };

/**
 * Start the queue for a round.
 * handlers: { onSaved(item, res), onReject(item, error), onChange(count), adminPin: () => pin }
 */
export function startQueue(code, handlers) {
  stopQueue();
  sync.code = code;
  sync.handlers = handlers || {};
  sync.interval = setInterval(() => flush(), 15000);
  window.addEventListener('online', onOnline);
  flush();
}

export function stopQueue() {
  clearInterval(sync.interval);
  clearTimeout(sync.timer);
  window.removeEventListener('online', onOnline);
  sync.code = null;
}

function onOnline() {
  flush();
}

/** Optimistic write: queued immediately, sent shortly after the last tap. */
/** fill: only if the cell is still empty on the server (Next hole with a tile left at par). */
export function writeScore(code, { playerId, hole, strokes, asAdmin = false, fill = false }) {
  queue.put(code, { playerId, hole, strokes: strokes ?? null, admin: !!asAdmin, ...(fill ? { fill: true } : {}) });
  sync.handlers.onChange?.(queue.count(code));
  clearTimeout(sync.timer);
  sync.timer = setTimeout(() => flush(), 600);
}

export async function flush() {
  const code = sync.code;
  if (!code) return;
  if (sync.flushing) {
    sync.again = true;
    return;
  }
  sync.flushing = true;
  try {
    for (const item of queue.items(code)) {
      let res;
      try {
        if (item.admin) {
          const pin = sync.handlers.adminPin?.();
          res = pin ? await api.adminUpsertScore(code, pin, item.playerId, item.hole, item.strokes) : { ok: false, error: 'bad_pin' };
        } else if (item.fill) {
          res = await api.fillScore(code, item.playerId, item.hole, item.strokes);
        } else {
          res = await api.upsertScore(code, item.playerId, item.hole, item.strokes);
        }
      } catch (e) {
        break; // no signal — keep everything, try again later
      }
      if (res?.now) clock.learn(res.now);
      // 025: a not_open refusal moments before opening (a phone clock a little fast) stays queued and goes again
      // when the round opens; every other refusal is final, so not_open writes never pile up.
      if (keepQueued(res)) { sync.handlers.onReject?.(item, res.error, { ...res, kept: true }); continue; }
      queue.settle(code, item);
      if (res.ok) sync.handlers.onSaved?.(item, res);
      else sync.handlers.onReject?.(item, res.error, res);
    }
  } finally {
    sync.flushing = false;
    sync.handlers.onChange?.(queue.count(code));
    if (sync.again) {
      sync.again = false;
      setTimeout(() => flush(), 50);
    }
  }
}

// ───────────────────────────────────────────── realtime
// One channel per round: scores, events (setting changes), join_requests, plus
// a small broadcast for "joined" / "left" notes. On error: reconnect with
// backoff and refetch; if it keeps failing, poll every 20s instead.

/**
 * handlers: { onScore(row), onEvent(row), onJoinRequest(row), onNote(payload), onStatus(status), onResync() }
 * Returns { send(payload), reconnect(), close(), status() }
 */
export function subscribe(eventId, handlers) {
  const h = handlers || {};
  let channel = null;
  let gen = 0;
  let failures = 0;
  let pollTimer = null;
  let retryTimer = null;
  let closed = false;
  let state = 'connecting';

  const setState = (s) => {
    state = s;
    h.onStatus?.(s);
  };
  const startPolling = () => {
    if (pollTimer) return;
    pollTimer = setInterval(() => h.onResync?.(), 20000);
  };
  const stopPolling = () => {
    clearInterval(pollTimer);
    pollTimer = null;
  };

  function open() {
    if (closed) return;
    const my = ++gen;
    let ch;
    try {
      ch = sb().channel(`round:${eventId}`, { config: { broadcast: { self: false } } });
    } catch {
      failures++;
      startPolling();
      return;
    }
    channel = ch;
    ch.on('postgres_changes', { event: '*', schema: 'public', table: 'scores', filter: `event_id=eq.${eventId}` }, (p) => {
      if (my === gen && p.new && p.new.player_id) h.onScore?.(p.new);
    })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'events', filter: `id=eq.${eventId}` }, (p) => {
        if (my === gen && p.new) h.onEvent?.(p.new);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'join_requests', filter: `event_id=eq.${eventId}` }, (p) => {
        if (my === gen && p.new) h.onJoinRequest?.(p.new);
      })
      .on('broadcast', { event: 'note' }, (msg) => {
        if (my === gen) h.onNote?.(msg.payload);
      })
      .subscribe((status) => {
        if (my !== gen || closed) return;
        if (status === 'SUBSCRIBED') {
          const wasDown = failures > 0;
          failures = 0;
          stopPolling();
          setState('live');
          if (wasDown) h.onResync?.();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          failures++;
          setState('reconnecting');
          if (failures >= 3) startPolling();
          clearTimeout(retryTimer);
          retryTimer = setTimeout(reconnect, Math.min(30000, 1500 * failures));
        }
      });
  }

  function reconnect() {
    if (closed) return;
    const old = channel;
    channel = null;
    gen++;
    if (old) {
      try {
        sb().removeChannel(old);
      } catch { /* ignore */ }
    }
    h.onResync?.();
    open();
  }

  open();
  return {
    status: () => state,
    isLive: () => state === 'live',
    reconnect,
    async send(payload) {
      try {
        await channel?.send({ type: 'broadcast', event: 'note', payload });
      } catch { /* notes are best-effort */ }
    },
    close() {
      closed = true;
      gen++;
      stopPolling();
      clearTimeout(retryTimer);
      if (channel) {
        try {
          sb().removeChannel(channel);
        } catch { /* ignore */ }
      }
      channel = null;
    },
  };
}
