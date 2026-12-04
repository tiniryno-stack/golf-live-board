// In-memory stand-in for the Supabase project, used by the headless-browser checks
// (fit-the-screen + smoke). It mirrors supabase/schema.sql: same tables, same
// write-function names, arguments and { ok, error } answers, and the same
// foursome rule (via scoring.js's sameFoursome, which mirrors _same_foursome).
//
// Realtime isn't mocked: the websocket is refused, so the app falls back to
// refetching (on return-to-page and polling), which is what the checks drive.

import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { sameFoursome, playOrder } from '../js/scoring.js';
import { COURSES } from '../js/courses.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SUPABASE = 'https://yxreupqzwgjzhfosnjbj.supabase.co';
const OGA = 'https://api.opengolfapi.org';
// OpenGolfAPI stand-in: Twin Creeks (real record), plus fictional test courses.
export const OGA_FIXTURES = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/opengolf.json'), 'utf8'));
// course_geo stand-in (GPS yardages stage 3): a fictional Mesquite Hollow row (18 greens, ready) and a partial
// Cedar Bend (front nine only). The `course-geo` function route "builds" a row by answering from these.
export const GEO_FIXTURES = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/geo.json'), 'utf8'));
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function createBackend() {
  const t = {
    events: [], secrets: new Map(), claims: [], joins: [], jdev: new Map(), audit: [], scores: [],
    crews: new Map(), people: new Map(), members: new Map(), // crews + people (mirrors _sync_crew)
    crewClaims: [], seasons: [], // features 006 / 008
    course_geo: [], // GPS yardages stage 3: the course-geo function route fills it (tests may push fixture rows)
    card_opens: [], // 035: { event_id, person_id, player_id, opened_at } (written by open_card only)
    bet_acts: [], // 040: { event_id, player_id, hole, slot, kind, on_player, updated_at } (bb_act only; read via bb_acts_for)
  };
  let auditId = 1;
  // backend.clock (ms, or null = the real clock) drives every timestamp and the 025 lobby gate.
  const nowMs = () => (backend.clock ?? Date.now());
  const now = () => new Date(nowMs()).toISOString();
  // Postgres's JSON form of a timestamptz (to_jsonb): "2026-11-07T13:30:00.000000+00:00".
  const pgTs = (ms) => (ms == null || !Number.isFinite(ms) ? null : new Date(ms).toISOString().replace(/\.(\d{3})Z$/, '.$1000+00:00'));
  // Mirrors _lobby_gate: null = scores may be written; else the not_open refusal.
  const lobbyGate = (e) => {
    const l = e.settings?.lobby;
    if (!l || typeof l !== 'object' || Array.isArray(l)) return null; // 029: every round with a lobby (was Team Ryder Cup only)
    const at = l.opensAt ? Date.parse(l.opensAt) : NaN;
    const early = l.openedEarly === true || l.openedEarly === 'true';
    if (l.stage === 'ready' && Number.isFinite(at) && (early || nowMs() >= at)) return null;
    return { ok: false, error: 'not_open', opens_at: pgTs(Number.isFinite(at) ? at : null), now: pgTs(nowMs()), stage: l.stage || 'lobby' };
  };
  const ev = (code) => t.events.find((e) => e.code === String(code || '').trim().toUpperCase()) || null;
  const player = (e, pid) => (e.roster.players || []).find((p) => p.id === pid) || null;
  const pname = (e, pid) => player(e, pid)?.name ?? pid;
  const log = (e, actor, action) => t.audit.push({ id: auditId++, event_id: e.id, at: now(), actor, action });
  const adminOk = (e, pin) => pin != null && t.secrets.get(e.id) === String(pin).trim();
  const claimOf = (e, dev) => t.claims.find((c) => c.event_id === e.id && c.device_id === dev) || null;
  const lastHole = (e, pid) =>
    Math.max(0, ...t.scores.filter((s) => s.event_id === e.id && s.player_id === pid && s.strokes != null).map((s) => s.hole));
  const no = (error, extra = {}) => ({ ok: false, error, ...extra });
  // 040 Bet Blitz helpers (mirror _play_pos / _hole_at / _bb_closed)
  const bbStart = (e) => (Number(e.settings?.startHole) === 10 ? 10 : 1);
  const bbPos = (e, hole) => ((hole - bbStart(e) + 18) % 18) + 1;
  const bbHole = (e, pos) => ((bbStart(e) - 1 + pos - 1) % 18) + 1;
  const bbScores = (e, hole) => t.scores.filter((s) => s.event_id === e.id && s.hole === hole && s.strokes != null);
  const bbCount = (e, hole) => bbScores(e, hole).length;
  const bbClosed = (e, hole) => {
    const pos = bbPos(e, hole);
    if (pos < 2) return true;
    const prev = bbScores(e, bbHole(e, pos - 1));
    if (prev.length < e.roster.players.length) return false;
    if (bbCount(e, hole) > 0) return true;
    const last = Math.max(...prev.map((s) => Date.parse(s.updated_at)));
    if (nowMs() > last + 45000) return true;
    return t.bet_acts.filter((a) => a.event_id === e.id && a.hole === hole && a.slot === 'bet').length >= 4;
  };

  // Mirrors the events_sync_crew trigger: people / crews / crew_members follow every roster.
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const trimmed = (v, n) => (String(v ?? '').trim() || null)?.slice(0, n) ?? null;
  const fullKey = (x) => [x.first_name, x.last_name, x.nickname || ''].map((v) => String(v).toLowerCase()).join('|');
  function syncCrew(e, oldRoster = null) {
    if (!e.crew_id || String(e.settings?.practice) === 'true') return;
    if (!t.crews.has(e.crew_id)) t.crews.set(e.crew_id, { id: e.crew_id, name: null, invite_code: null, owner_device: null, owner_person: null });
    for (const p of e.roster?.players || []) {
      if (!UUID.test(p.personId || '')) continue;
      const first = trimmed(p.firstName ?? String(p.name || '').trim().split(' ')[0], 24);
      if (!first) continue;
      const next = { id: p.personId, first_name: first, last_name: trimmed(p.lastName, 30), nickname: trimmed(p.nickname, 24) };
      const cur = t.people.get(p.personId);
      const clash = next.last_name && [...t.people.values()].some((x) => x.id !== next.id && x.last_name && fullKey(x) === fullKey(next));
      if (!cur) t.people.set(next.id, clash ? { ...next, last_name: null, nickname: null } : next);
      else if ('firstName' in p && !clash) Object.assign(cur, next);
      const isNew = !oldRoster || !(oldRoster.players || []).some((o) => o.personId === p.personId);
      const k = `${e.crew_id}|${p.personId}`;
      const m = t.members.get(k);
      if (!m) t.members.set(k, { crew_id: e.crew_id, person_id: p.personId, last_played: e.played_on, rounds: 1, removed: false });
      else {
        if (String(e.played_on) > String(m.last_played)) m.last_played = e.played_on;
        if (isNew) m.rounds += 1;
      }
    }
  }

  // crews step 2+ helpers (mirror _invite_code / _crew_owner_ok / _crew_card)
  const inviteCode = () => {
    let c;
    do { c = Array.from({ length: 6 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join(''); }
    while ([...t.crews.values()].some((x) => x.invite_code === c));
    return c;
  };
  const crewRounds = (id) => t.events.filter((e) => e.crew_id === id && String(e.settings?.practice) !== 'true');
  function ownerOk(id, dev) {
    const c = t.crews.get(id);
    if (!c) return false;
    if (!c.owner_device) {
      c.owner_device = dev;
      c.owner_person = t.crewClaims.find((x) => x.crew_id === id && x.device_id === dev)?.person_id || null;
      return true;
    }
    return c.owner_device === dev;
  }
  function crewCard(id, dev) {
    const c = t.crews.get(id);
    const rounds = crewRounds(id);
    const dates = rounds.map((e) => e.played_on).filter(Boolean).sort();
    return {
      id, name: c.name, code: c.invite_code, isOwner: !c.owner_device || c.owner_device === dev, hasOwner: !!c.owner_device,
      owner: t.people.get(c.owner_person)?.first_name || null,
      players: [...t.members.values()].filter((m) => m.crew_id === id && !m.removed).length,
      rounds: rounds.length, since: dates[0] || null,
      me: t.crewClaims.find((x) => x.crew_id === id && x.device_id === dev)?.person_id || null,
      claimed: t.crewClaims.filter((x) => x.crew_id === id && x.device_id !== dev).map((x) => x.person_id),
      seasons: t.seasons.filter((x) => x.crew_id === id).map((x) => ({ id: x.id, name: x.name, startsOn: x.starts_on, createdAt: x.created_at })),
    };
  }

  function approver(e, pid, dev, pin) {
    if (pin != null && adminOk(e, pin)) return 'Organizer';
    const c = claimOf(e, dev);
    if (!c) return null;
    const posted = new Set(t.scores.filter((s) => s.event_id === e.id && s.player_id === pid && s.strokes != null).map((s) => s.hole));
    const order = playOrder(e.settings);
    let gi = order.findIndex((h) => !posted.has(h));
    if (gi < 0) gi = 17;
    for (const h of [order[gi], order[Math.max(gi - 1, 0)]]) {
      if (sameFoursome(e.roster, e.settings, c.player_id, pid, h)) return pname(e, c.player_id);
    }
    return null;
  }

  function writeScore(e, pid, hole, strokes, by) {
    if (!(hole >= 1 && hole <= 18)) return no('bad_hole');
    if (strokes != null && (strokes < 1 || strokes > 15)) return no('bad_strokes');
    if (!player(e, pid)) return no('unknown_player');
    const row = t.scores.find((s) => s.event_id === e.id && s.player_id === pid && s.hole === hole);
    if (row && row.strokes === strokes) return { ok: true, unchanged: true };
    if (!row && strokes == null) return { ok: true, unchanged: true };
    const at = now();
    const old = row?.strokes ?? null;
    if (row) Object.assign(row, { strokes, updated_by: by, updated_at: at });
    else t.scores.push({ event_id: e.id, player_id: pid, hole, strokes, updated_by: by, updated_at: at });
    log(e, by, `Hole ${hole} · ${pname(e, pid)} ${strokes == null ? `cleared (was ${old})` : old == null ? strokes : `${old} → ${strokes}`}`);
    return { ok: true, updated_at: at, updated_by: by };
  }

  const rpc = {
    create_event({ p_name, p_course, p_roster, p_settings, p_played_on, p_crew_id }) {
      if (!String(p_name || '').trim()) return no('name_required');
      let code;
      do code = Array.from({ length: 5 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
      while (ev(code));
      const id = randomUUID();
      const pin = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
      const crew = p_crew_id || randomUUID();
      const e = {
        id, code, name: String(p_name).trim().slice(0, 60), played_on: p_played_on || now().slice(0, 10), crew_id: crew,
        course: p_course, roster: p_roster, settings: p_settings, created_at: now(), updated_at: now(), finalized_at: null,
      };
      t.events.push(e);
      t.secrets.set(id, pin);
      syncCrew(e);
      log(e, 'System', `Round created at ${p_course?.name || 'a course'}`);
      return { ok: true, id, code, admin_pin: pin, crew_id: crew };
    },
    verify_admin({ p_code, p_admin_pin }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      return adminOk(e, p_admin_pin) ? { ok: true } : no('bad_pin');
    },
    claimed_players({ p_code }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      return { ok: true, players: t.claims.filter((c) => c.event_id === e.id).map((c) => c.player_id).sort() };
    },
    whoami({ p_code, p_device_id }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      return { ok: true, player_id: claimOf(e, p_device_id)?.player_id ?? null, now: pgTs(nowMs()) };
    },
    claim_player({ p_code, p_player_id, p_device_id }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      const p = player(e, p_player_id);
      if (!p) return no('unknown_player');
      const mine = claimOf(e, p_device_id);
      if (mine?.player_id === p_player_id) return { ok: true, player_id: p_player_id };
      if (mine) return no('already_playing', { player_id: mine.player_id });
      if (t.claims.some((c) => c.event_id === e.id && c.player_id === p_player_id)) return no('taken');
      t.claims.push({ event_id: e.id, player_id: p_player_id, device_id: p_device_id, claimed_at: now(), in_app: false });
      log(e, p.name, `Joined as ${p.name}`);
      return { ok: true, player_id: p_player_id };
    },
    leave_round({ p_code, p_device_id }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      const c = claimOf(e, p_device_id);
      if (!c) return { ok: true, player_id: null };
      t.claims = t.claims.filter((x) => x !== c);
      log(e, pname(e, c.player_id), `${pname(e, c.player_id)}'s phone left the round`);
      return { ok: true, player_id: c.player_id };
    },
    // 024 §4 "I'm not Baker" (mirrors not_me in schema.sql): free this device's claim, relabel that player's
    // own-entry scores entered since the claim so they stop counting as theirs.
    not_me({ p_code, p_device_id }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      const c = claimOf(e, p_device_id);
      if (!c) return { ok: true, player_id: null, relabeled: 0 };
      t.claims = t.claims.filter((x) => x !== c);
      const name = pname(e, c.player_id);
      let n = 0;
      for (const s of t.scores) {
        if (s.event_id === e.id && s.player_id === c.player_id && s.updated_by === name && (!c.claimed_at || s.updated_at >= c.claimed_at)) {
          s.updated_by = `${name} (picked by mistake)`;
          n++;
        }
      }
      log(e, name, `A phone picked ${name} by mistake and let go${n ? ` (${n} score${n === 1 ? '' : 's'} no longer locked as theirs)` : ''}`);
      return { ok: true, player_id: c.player_id, relabeled: n };
    },
    request_join({ p_code, p_player_id, p_device_id }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      if (!player(e, p_player_id)) return no('unknown_player');
      const mine = claimOf(e, p_device_id);
      if (mine?.player_id === p_player_id) return { ok: true, claimed: true, player_id: p_player_id };
      if (mine) return no('already_playing', { player_id: mine.player_id });
      if (!t.claims.some((c) => c.event_id === e.id && c.player_id === p_player_id)) {
        return { ...rpc.claim_player({ p_code, p_player_id, p_device_id }), claimed: true };
      }
      for (const j of t.joins) {
        if (j.event_id === e.id && j.status === 'pending' && t.jdev.get(j.id) === p_device_id) j.status = 'expired';
      }
      const id = randomUUID();
      t.joins.push({ id, event_id: e.id, player_id: p_player_id, status: 'pending', approved_by: null, created_at: now() });
      t.jdev.set(id, p_device_id);
      log(e, 'System', `A new phone asked to join as ${pname(e, p_player_id)}`);
      return { ok: true, request_id: id };
    },
    approve_join({ p_code, p_approver_device_id, p_request_id, p_admin_pin }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      const r = t.joins.find((j) => j.id === p_request_id && j.event_id === e.id);
      if (!r) return no('no_request');
      if (r.status !== 'pending') return no(`already_${r.status}`);
      const actor = approver(e, r.player_id, p_approver_device_id, p_admin_pin);
      if (!actor) return no('not_your_foursome');
      const dev = t.jdev.get(r.id);
      t.claims = t.claims.filter((c) => !(c.event_id === e.id && (c.player_id === r.player_id || c.device_id === dev)));
      t.claims.push({ event_id: e.id, player_id: r.player_id, device_id: dev, claimed_at: now(), in_app: false });
      r.status = 'approved';
      r.approved_by = actor;
      log(e, actor, `Let in ${pname(e, r.player_id)}'s new phone`);
      return { ok: true, player_id: r.player_id };
    },
    deny_join({ p_code, p_approver_device_id, p_request_id, p_admin_pin }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      const r = t.joins.find((j) => j.id === p_request_id && j.event_id === e.id);
      if (!r) return no('no_request');
      if (r.status !== 'pending') return no(`already_${r.status}`);
      const actor = approver(e, r.player_id, p_approver_device_id, p_admin_pin);
      if (!actor) return no('not_your_foursome');
      r.status = 'denied';
      r.approved_by = actor;
      return { ok: true };
    },
    upsert_score({ p_code, p_device_id, p_player_id, p_hole, p_strokes }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      const gate = lobbyGate(e); // 025
      if (gate) return gate;
      const c = claimOf(e, p_device_id);
      if (!c) return no('not_claimed');
      if (!sameFoursome(e.roster, e.settings, c.player_id, p_player_id, p_hole)) return no('not_your_foursome');
      if (e.finalized_at) return no('finalized');
      // A player's own entry wins (mirrors upsert_score in schema.sql).
      if (c.player_id !== p_player_id) {
        const cur = t.scores.find((s) => s.event_id === e.id && s.player_id === p_player_id && s.hole === p_hole);
        if (cur && cur.strokes != null && cur.updated_by === pname(e, p_player_id) && cur.strokes !== (p_strokes ?? null)) {
          return { ok: false, error: 'own_entry', strokes: cur.strokes, updated_by: cur.updated_by };
        }
      }
      return writeScore(e, p_player_id, p_hole, p_strokes, pname(e, c.player_id));
    },
    fill_score({ p_code, p_device_id, p_player_id, p_hole, p_strokes }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      const gate = lobbyGate(e); // 025: same gate as upsert_score
      if (gate) return gate;
      const c = claimOf(e, p_device_id);
      if (!c) return no('not_claimed');
      if (!sameFoursome(e.roster, e.settings, c.player_id, p_player_id, p_hole)) return no('not_your_foursome');
      if (e.finalized_at) return no('finalized');
      const cur = t.scores.find((s) => s.event_id === e.id && s.player_id === p_player_id && s.hole === p_hole);
      if (cur && cur.strokes != null) return { ok: true, filled: false, strokes: cur.strokes };
      const res = writeScore(e, p_player_id, p_hole, p_strokes, pname(e, c.player_id));
      return { ...res, filled: true, strokes: p_strokes };
    },
    admin_upsert_score({ p_code, p_admin_pin, p_player_id, p_hole, p_strokes }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      if (!adminOk(e, p_admin_pin)) return no('bad_pin');
      return writeScore(e, p_player_id, p_hole, p_strokes, 'Organizer');
    },
    update_event({ p_code, p_admin_pin, p_course, p_roster, p_settings, p_name }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      if (!adminOk(e, p_admin_pin)) return no('bad_pin');
      const oldRoster = e.roster;
      Object.assign(e, { course: p_course, roster: p_roster, settings: p_settings, name: p_name || e.name, updated_at: now() });
      syncCrew(e, oldRoster);
      log(e, 'Organizer', 'Settings saved');
      return { ok: true, changes: 1 };
    },
    release_player({ p_code, p_admin_pin, p_player_id }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      if (!adminOk(e, p_admin_pin)) return no('bad_pin');
      const before = t.claims.length;
      t.claims = t.claims.filter((c) => !(c.event_id === e.id && c.player_id === p_player_id));
      if (before !== t.claims.length) log(e, 'Organizer', `Freed up ${pname(e, p_player_id)}'s spot`);
      return { ok: true, released: before !== t.claims.length };
    },
    // 025: the home screen app opened this round on this device.
    mark_in_app({ p_code, p_device_id }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      const c = claimOf(e, p_device_id);
      const marked = !!c && !c.in_app;
      if (c) c.in_app = true;
      return { ok: true, marked, now: pgTs(nowMs()) };
    },
    // Nov 24: has this person opened a round in the home screen app (any in_app claim on a player with this personId)?
    person_has_app({ p_person_id }) {
      const has = !!p_person_id && t.claims.some((c) => c.in_app
        && (t.events.find((e) => e.id === c.event_id)?.roster?.players || []).some((p) => p.id === c.player_id && p.personId === p_person_id));
      return { ok: true, has_app: has };
    },
    // 025: organizer only; every roster player, claimed / in_app (no device ids).
    lobby_status({ p_code, p_admin_pin }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      if (!adminOk(e, p_admin_pin)) return no('bad_pin');
      return { ok: true, now: pgTs(nowMs()), players: (e.roster.players || []).map((p) => {
        const c = t.claims.find((x) => x.event_id === e.id && x.player_id === p.id);
        return { player_id: p.id, claimed: !!c, in_app: !!c?.in_app };
      }) };
    },
    // 025: counts only (no ids), for players' "3 haven't added Golf Board".
    lobby_counts({ p_code }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      const ids = new Set((e.roster.players || []).map((p) => p.id));
      const cs = t.claims.filter((c) => c.event_id === e.id && ids.has(c.player_id));
      return { ok: true, total: (e.roster.players || []).length, claimed: cs.length, in_app: cs.filter((c) => c.in_app).length };
    },
    // 025: organizer only; the date (and, for a lobby at 'ready', opensAt in the same write).
    set_round_date({ p_code, p_admin_pin, p_date, p_opens_at = null }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      if (!adminOk(e, p_admin_pin)) return no('bad_pin');
      const d = /^\d{4}-\d{2}-\d{2}$/.test(String(p_date || '')) ? Date.parse(`${p_date}T00:00:00Z`) : NaN;
      const today = Date.parse(`${now().slice(0, 10)}T00:00:00Z`);
      if (!Number.isFinite(d) || d < today - 86400000 || d > today + 400 * 86400000) return no('bad_date');
      const was = e.played_on;
      e.played_on = p_date;
      e.updated_at = now();
      const l = e.settings?.lobby;
      if (p_opens_at && l && typeof l === 'object' && !Array.isArray(l)) e.settings = { ...e.settings, lobby: { ...l, opensAt: p_opens_at } };
      if (was !== p_date) log(e, 'Organizer', `Date · ${was} → ${p_date}`);
      return { ok: true, played_on: p_date };
    },
    pick_team_name({ p_code, p_device_id, p_name }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      const name = String(p_name || '').trim().slice(0, 20);
      if (!name) return no('name_required');
      if (e.finalized_at) return no('finalized');
      const c = claimOf(e, p_device_id);
      if (!c) return no('not_claimed');
      const team = player(e, c.player_id)?.teamId;
      if (!team) return no('no_team');
      const other = (e.roster.teams || []).find((x) => x.id !== team && x.name.trim().toLowerCase() === name.toLowerCase());
      if (other) return no('taken', { team: other.id });
      const t = (e.roster.teams || []).find((x) => x.id === team);
      if (!t) return { ok: true, team, name }; // as the SQL: a cart that isn't in teams changes nothing
      if (t.name === name) return { ok: true, team, name, unchanged: true };
      const was = t.name;
      e.roster = { ...e.roster, teams: e.roster.teams.map((x) => (x.id === team ? { ...x, name } : x)) };
      e.updated_at = now();
      log(e, pname(e, c.player_id), `Named the cart ${name} (was ${was})`);
      return { ok: true, team, name };
    },
    finalize_round({ p_code, p_admin_pin, p_final = true }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      if (!adminOk(e, p_admin_pin)) return no('bad_pin');
      const want = p_final !== false;
      if (want === !!e.finalized_at) return { ok: true, unchanged: true, finalized_at: e.finalized_at };
      e.finalized_at = want ? now() : null;
      e.updated_at = now();
      log(e, 'Organizer', want ? 'Finalized the round · scores locked' : 'Reopened the round · scores unlocked');
      return { ok: true, finalized_at: e.finalized_at };
    },
    reset_round({ p_code, p_admin_pin }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      if (!adminOk(e, p_admin_pin)) return no('bad_pin');
      let n = 0;
      for (const sc of t.scores) {
        if (sc.event_id === e.id && sc.strokes != null) {
          Object.assign(sc, { strokes: null, updated_by: 'Organizer', updated_at: now() });
          n++;
        }
      }
      for (const j of t.joins) if (j.event_id === e.id && j.status === 'pending') j.status = 'expired';
      e.updated_at = now();
      e.finalized_at = null; // a reset round is open again
      log(e, 'Organizer', `Reset the round · cleared ${n} scores`);
      return { ok: true, cleared: n };
    },
    delete_round({ p_code, p_admin_pin }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      if (!adminOk(e, p_admin_pin)) return no('bad_pin');
      t.events = t.events.filter((x) => x !== e);
      t.scores = t.scores.filter((x) => x.event_id !== e.id);
      t.claims = t.claims.filter((x) => x.event_id !== e.id);
      t.joins = t.joins.filter((x) => x.event_id !== e.id);
      t.audit = t.audit.filter((x) => x.event_id !== e.id);
      t.card_opens = t.card_opens.filter((x) => x.event_id !== e.id); // 035: on delete cascade
      t.bet_acts = t.bet_acts.filter((x) => x.event_id !== e.id); // 040: on delete cascade
      t.secrets.delete(e.id);
      return { ok: true };
    },

    // ── 040 Bet Blitz, mirrors supabase/migrations/2026-12-05-bet-blitz.sql
    bb_act({ p_code, p_device_id, p_player_id, p_hole, p_kind, p_on = null }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      if (!e.settings?.betblitz) return no('not_betblitz');
      const gate = lobbyGate(e);
      if (gate) return gate;
      if (e.finalized_at) return no('finalized');
      const c = claimOf(e, p_device_id);
      if (!c) return no('not_claimed');
      if (c.player_id !== p_player_id) return no('not_you');
      const hole = Number(p_hole);
      if (!(hole >= 1 && hole <= 18)) return no('bad_hole');
      const slot = { bet: 'bet', pass: 'bet', callout: 'call', nocall: 'call', rebuy: 'rebuy' }[p_kind];
      if (!slot) return no('bad_kind');
      const pos = bbPos(e, hole);
      if (slot === 'rebuy') {
        if (t.bet_acts.some((a) => a.event_id === e.id && a.player_id === p_player_id && a.slot === 'rebuy' && a.hole !== hole)) return no('used');
      } else {
        if (pos < 2) return no('warmup');
        if (pos >= 3 && bbCount(e, bbHole(e, pos - 2)) < e.roster.players.length) return no('not_open');
        if (bbClosed(e, hole)) return no('closed', { now: now() });
      }
      if (p_kind === 'bet') {
        const ids = e.roster.players.map((p) => p.id), i = ids.indexOf(p_player_id), j = ids.indexOf(p_on);
        if (i < 0 || j < 0) return no('bad_player');
        const rot = (pos - 2) % 3, opp = rot === 0 ? i ^ 1 : rot === 1 ? i ^ 2 : 3 - i;
        if (j === i || j === opp) return no('own_matchup');
      }
      const at = now();
      const row = t.bet_acts.find((a) => a.event_id === e.id && a.player_id === p_player_id && a.hole === hole && a.slot === slot);
      const v = { kind: p_kind, on_player: p_kind === 'bet' ? p_on : null, updated_at: at };
      if (row) Object.assign(row, v);
      else t.bet_acts.push({ event_id: e.id, player_id: p_player_id, hole, slot, ...v });
      return { ok: true, now: at };
    },
    bb_acts_for({ p_code, p_device_id }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      const me = claimOf(e, p_device_id)?.player_id || null;
      const after = e.settings?.betblitz?.betsShown === 'after';
      const n = e.roster.players.length;
      const mine = t.bet_acts.filter((a) => a.event_id === e.id);
      const acts = mine.filter((a) => a.slot !== 'bet' || a.player_id === me || (!after && bbClosed(e, a.hole)) || (after && bbCount(e, a.hole) >= n))
        .sort((a, b) => (a.updated_at < b.updated_at ? -1 : 1))
        .map(({ player_id, hole, kind, on_player, updated_at }) => ({ player_id, hole, kind, on_player, updated_at }));
      const decided = mine.filter((a) => a.slot === 'bet').map(({ player_id, hole }) => ({ player_id, hole }));
      return { ok: true, acts, decided, now: now() };
    },

    // ── 035 scorecard locker, mirrors supabase/migrations/2026-11-21-card-opens.sql
    open_card({ p_code, p_person_id, p_device_id }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      if (String(e.settings?.practice ?? 'false') === 'true') return no('practice');
      const p = (e.roster?.players || []).find((x) => x.personId === p_person_id);
      if (!p) return no('not_on_roster');
      const n = t.scores.filter((s) => s.event_id === e.id && s.player_id === p.id && s.strokes != null).length;
      if (n < 18) return no('not_finished', { holes: n });
      const viaRound = t.claims.some((c) => c.device_id === p_device_id
        && player(t.events.find((x) => x.id === c.event_id) || { roster: {} }, c.player_id)?.personId === p_person_id);
      const viaCrew = t.crewClaims.some((c) => c.device_id === p_device_id && String(c.person_id) === p_person_id);
      if (!viaRound && !viaCrew) return no('not_you');
      const had = t.card_opens.find((x) => x.event_id === e.id && x.person_id === p_person_id);
      if (had) return { ok: true, opened_at: had.opened_at, unchanged: true };
      const row = { event_id: e.id, person_id: p_person_id, player_id: p.id, opened_at: now() };
      t.card_opens.push(row);
      return { ok: true, opened_at: row.opened_at };
    },
    locker_admin() {
      const today = now().slice(0, 10);
      const per = new Map();
      const evs = [...t.events].sort((a, b) => String(a.played_on).localeCompare(String(b.played_on)) || String(a.created_at).localeCompare(String(b.created_at)));
      for (const e of evs) {
        if (String(e.settings?.practice ?? 'false') === 'true') continue;
        if (!(e.finalized_at || String(e.played_on) < today)) continue;
        const seen = new Set();
        for (const p of e.roster?.players || []) {
          if (!p.personId || seen.has(p.personId)) continue;
          seen.add(p.personId);
          const n = t.scores.filter((s) => s.event_id === e.id && s.player_id === p.id && s.strokes != null).length;
          if (n < 18) continue;
          const name = [p.firstName ?? p.name, p.lastName].filter(Boolean).join(' ').trim() || p.personId;
          const r = per.get(p.personId) || { person_id: p.personId, name, rounds: 0, opened: 0, last_opened: null };
          r.name = name;
          r.rounds += 1;
          const o = t.card_opens.find((x) => x.event_id === e.id && x.person_id === p.personId);
          if (o) { r.opened += 1; if (!r.last_opened || o.opened_at > r.last_opened) r.last_opened = o.opened_at; }
          per.set(p.personId, r);
        }
      }
      return { ok: true, people: [...per.values()].sort((a, b) => b.rounds - a.rounds || a.name.localeCompare(b.name)) };
    },
    crew_people({ p_crew_id }) {
      const people = [...t.members.values()].filter((m) => m.crew_id === p_crew_id && !m.removed)
        .map((m) => ({ m, pe: t.people.get(m.person_id) })).filter((x) => x.pe)
        .sort((a, b) => String(b.m.last_played || '').localeCompare(String(a.m.last_played || '')) || b.m.rounds - a.m.rounds || a.pe.first_name.localeCompare(b.pe.first_name))
        .map(({ m, pe }) => ({ id: pe.id, firstName: pe.first_name, lastName: pe.last_name, nickname: pe.nickname, lastPlayed: m.last_played, rounds: m.rounds }));
      return { ok: true, people };
    },
    person_name_check({ p_first, p_last, p_nickname = null, p_crew_id = null, p_person_id = null }) {
      if (!String(p_first || '').trim() || !String(p_last || '').trim()) return no('name_required');
      const want = fullKey({ first_name: String(p_first).trim(), last_name: String(p_last).trim(), nickname: String(p_nickname || '').trim() });
      const hit = [...t.people.values()].find((x) => x.last_name && fullKey(x) === want && x.id !== p_person_id);
      if (!hit) return { ok: true, taken: false };
      const crewMate = !!p_crew_id && t.members.has(`${p_crew_id}|${hit.id}`);
      return { ok: true, taken: true, crewMate, ...(crewMate ? { id: hit.id } : {}) };
    },

    // ── crews step 2+ (features 006–009), mirrors schema.sql
    crew_info({ p_crew_id, p_device_id }) {
      const c = t.crews.get(p_crew_id);
      if (!c) return no('not_found');
      if (!c.invite_code) c.invite_code = inviteCode();
      return { ok: true, crew: crewCard(p_crew_id, p_device_id) };
    },
    crew_by_invite({ p_code }) {
      const c = [...t.crews.values()].find((x) => x.invite_code && x.invite_code === String(p_code || '').trim().toUpperCase());
      if (!c) return no('not_found');
      const rounds = crewRounds(c.id).sort((a, b) => String(b.played_on).localeCompare(String(a.played_on)));
      const mem = [...t.members.values()].filter((m) => m.crew_id === c.id && !m.removed);
      return { ok: true, crew: { id: c.id, name: c.name, owner: t.people.get(c.owner_person)?.first_name || null, players: mem.length,
        since: rounds.length ? rounds[rounds.length - 1].played_on : null,
        people: mem.map((m) => t.people.get(m.person_id)).filter(Boolean).map((pe) => ({ first: pe.first_name, last: pe.last_name })),
        recent: rounds.slice(0, 3).map((e) => ({ name: e.name, playedOn: e.played_on, course: e.course?.shortName || null })) } };
    },
    create_crew({ p_device_id, p_name, p_person_id = null }) {
      const name = String(p_name || '').trim().slice(0, 24);
      if (!name) return no('name_required');
      const id = crypto.randomUUID();
      const person = p_person_id && t.people.has(p_person_id) ? p_person_id : null;
      t.crews.set(id, { id, name, invite_code: inviteCode(), owner_device: p_device_id, owner_person: person });
      if (person) {
        t.members.set(`${id}|${person}`, { crew_id: id, person_id: person, last_played: null, rounds: 0, removed: false });
        t.crewClaims.push({ crew_id: id, person_id: person, device_id: p_device_id });
      }
      return { ok: true, crew: crewCard(id, p_device_id) };
    },
    rename_crew({ p_crew_id, p_device_id, p_name }) {
      const name = String(p_name || '').trim().slice(0, 24);
      if (!name) return no('name_required');
      if (!ownerOk(p_crew_id, p_device_id)) return no('not_owner');
      t.crews.get(p_crew_id).name = name;
      return { ok: true, crew: crewCard(p_crew_id, p_device_id) };
    },
    reset_invite({ p_crew_id, p_device_id }) {
      if (!ownerOk(p_crew_id, p_device_id)) return no('not_owner');
      t.crews.get(p_crew_id).invite_code = inviteCode();
      return { ok: true, crew: crewCard(p_crew_id, p_device_id) };
    },
    claim_crew_person({ p_crew_id, p_device_id, p_person_id }) {
      if (!t.members.has(`${p_crew_id}|${p_person_id}`) || t.members.get(`${p_crew_id}|${p_person_id}`).removed) return no('not_in_crew');
      if (t.crewClaims.some((x) => x.crew_id === p_crew_id && x.person_id === p_person_id && x.device_id !== p_device_id)) return no('claimed');
      t.crewClaims = t.crewClaims.filter((x) => !(x.crew_id === p_crew_id && x.device_id === p_device_id));
      t.crewClaims.push({ crew_id: p_crew_id, person_id: p_person_id, device_id: p_device_id });
      return { ok: true, crew: crewCard(p_crew_id, p_device_id) };
    },
    crew_new_person({ p_crew_id, p_device_id, p_first, p_last, p_nickname = null }) {
      const first = trimmed(p_first, 24), last = trimmed(p_last, 30), nick = trimmed(p_nickname, 24);
      if (!first || !last) return no('name_required');
      if (!t.crews.has(p_crew_id)) return no('not_found');
      const next = { id: crypto.randomUUID(), first_name: first, last_name: last, nickname: nick };
      if ([...t.people.values()].some((x) => x.last_name && fullKey(x) === fullKey(next))) return no('name_taken');
      t.people.set(next.id, next);
      t.members.set(`${p_crew_id}|${next.id}`, { crew_id: p_crew_id, person_id: next.id, last_played: null, rounds: 0, removed: false });
      t.crewClaims = t.crewClaims.filter((x) => !(x.crew_id === p_crew_id && x.device_id === p_device_id));
      t.crewClaims.push({ crew_id: p_crew_id, person_id: next.id, device_id: p_device_id });
      return { ok: true, personId: next.id, crew: crewCard(p_crew_id, p_device_id) };
    },
    remove_crew_person({ p_crew_id, p_device_id, p_person_id }) {
      if (!ownerOk(p_crew_id, p_device_id)) return no('not_owner');
      const m = t.members.get(`${p_crew_id}|${p_person_id}`);
      if (m) m.removed = true;
      return { ok: true, crew: crewCard(p_crew_id, p_device_id) };
    },
    start_season({ p_crew_id, p_device_id, p_name, p_starts_on = null }) {
      const name = String(p_name || '').trim().slice(0, 24);
      if (!name) return no('name_required');
      if (!ownerOk(p_crew_id, p_device_id)) return no('not_owner');
      t.seasons.push({ id: crypto.randomUUID(), crew_id: p_crew_id, name, starts_on: p_starts_on || null, created_at: now() });
      return { ok: true, crew: crewCard(p_crew_id, p_device_id) };
    },
    get_audit_log({ p_code, p_admin_pin }) {
      const e = ev(p_code);
      if (!e) return no('not_found');
      if (!adminOk(e, p_admin_pin)) return no('bad_pin');
      return { ok: true, rows: t.audit.filter((a) => a.event_id === e.id).sort((a, b) => b.id - a.id).map(({ at, actor, action }) => ({ at, actor, action })) };
    },
  };

  // PostgREST-style reads: ?col=eq.x, in.(a,b), gte.x, order=col
  function select(table, params) {
    const rows = { events: t.events, scores: t.scores, join_requests: t.joins, course_geo: t.course_geo, card_opens: t.card_opens }[table];
    if (!rows) return { status: 404, body: { message: 'no table' } };
    let out = rows.slice();
    for (const [k, v] of params) {
      if (['select', 'order', 'limit', 'offset'].includes(k)) continue;
      const [op, ...rest] = v.split('.');
      const val = rest.join('.');
      if (op === 'eq') out = out.filter((r) => String(r[k]) === val);
      else if (op === 'gte') out = out.filter((r) => String(r[k]) >= val);
      else if (op === 'cs') { // jsonb contains (e.g. roster cs {"players":[{"personId":"…"}]})
        const want = JSON.parse(val);
        const has = (x, w) => (Array.isArray(w) ? Array.isArray(x) && w.every((wi) => x.some((xi) => has(xi, wi)))
          : w && typeof w === 'object' ? !!x && typeof x === 'object' && Object.entries(w).every(([kk, vv]) => has(x[kk], vv)) : x === w);
        out = out.filter((r) => has(r[k], want));
      } else if (op === 'in') {
        const set = new Set(val.replace(/^\(|\)$/g, '').split(',').map((s) => s.replace(/^"|"$/g, '')));
        out = out.filter((r) => set.has(String(r[k])));
      }
    }
    const order = params.get('order');
    if (order) {
      const [col, dir] = order.split('.');
      out.sort((a, b) => String(a[col]).localeCompare(String(b[col])) * (dir === 'desc' ? -1 : 1));
    }
    return { status: 200, body: out.map((r) => ({ ...r })) };
  }

  async function handle(route) {
    const req = route.request();
    const url = new URL(req.url());
    const cors = {
      'access-control-allow-origin': '*', 'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS', 'content-type': 'application/json',
    };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (backend.offline) return route.abort('internetdisconnected');
    if (backend.stall) return; // never answers: like a phone on one bar
    const m = url.pathname.match(/^\/rest\/v1\/(rpc\/)?([a-z_]+)$/);
    if (!m) return route.fulfill({ status: 404, headers: cors, body: '{}' });
    if (m[1]) {
      const fn = rpc[m[2]];
      if (!fn) return route.fulfill({ status: 404, headers: cors, body: JSON.stringify({ message: 'no function' }) });
      const args = req.postData() ? JSON.parse(req.postData()) : {};
      backend.calls.push([m[2], args]);
      return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(fn(args)) });
    }
    const res = select(m[2], url.searchParams);
    return route.fulfill({ status: res.status, headers: cors, body: JSON.stringify(res.body) });
  }

  const backend = {
    tables: t, rpc, handle, select, calls: [], clock: null, offline: false, stall: false, oga: { blocked: false, down: false, calls: [] },
    // course-geo: be.geo.down = the function can't be reached; be.geo.osmDown / aiDown = it finds nothing (row 'failed').
    geo: { down: false, osmDown: false, aiDown: false, calls: [] },
  };
  return backend;
}

const fontCss = `
@font-face { font-family: "Geist"; src: url("/__fonts/Geist-Variable.woff2") format("woff2"); font-weight: 100 900; font-display: block; }
@font-face { font-family: "Geist Mono"; src: url("/__fonts/GeistMono-Variable.woff2") format("woff2"); font-weight: 100 900; font-display: block; }`;

/** Wire a browser context to the mock: Supabase API, the CDN script, Google Fonts (served from npm), no realtime. */
export async function attach(context, backend, origin) {
  await context.route(`${SUPABASE}/rest/v1/**`, (route) => backend.handle(route));
  await context.route(`${SUPABASE}/realtime/**`, (route) => route.abort());
  // Course search: OpenGolfAPI directly, or our Supabase function `course-search` as the backup.
  // backend.oga.blocked = the direct route fails (like CORS); backend.oga.down = both fail.
  await context.route(`${OGA}/**`, (route) => {
    backend.oga.calls.push({ via: 'direct', url: route.request().url() });
    if (backend.oga.blocked || backend.oga.down) return route.abort();
    return ogaAnswer(route, new URL(route.request().url()));
  });
  await context.route(`${SUPABASE}/functions/v1/course-search**`, (route) => {
    backend.oga.calls.push({ via: 'proxy', url: route.request().url() });
    if (backend.oga.down) return route.abort();
    const u = new URL(route.request().url());
    const id = u.searchParams.get('id');
    return ogaAnswer(route, id ? new URL(`${OGA}/api/v1/courses/${id}`) : new URL(`${OGA}/api/v1/courses/search${u.search}`));
  });
  // The course-geo Edge Function: builds (returns) the fixture row for a known course, else a 'failed' row.
  await context.route(`${SUPABASE}/functions/v1/course-geo**`, (route) => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST,OPTIONS', 'content-type': 'application/json' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (backend.geo.down) return route.abort();
    const body = req.postData() ? JSON.parse(req.postData()) : {};
    backend.geo.calls.push(body);
    const key = body.course_key;
    const have = backend.tables.course_geo.find((r) => r.course_key === key);
    if (have && (have.status === 'ready' || (have.status === 'partial' && !/^pending/.test(have.error || '')))) return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(have) });
    const fx = Object.values(GEO_FIXTURES).find((r) => r.course_key === key);
    const now = new Date().toISOString();
    const row = fx && !(backend.geo.osmDown && backend.geo.aiDown)
      ? { ...fx, updated_at: now, built_at: now, holes: backend.geo.osmDown ? fx.holes.map((h) => ({ ...h, source: 'ai', confidence: 0.7 })) : fx.holes, source: backend.geo.osmDown ? 'ai' : fx.source }
      : { course_key: key, name: body.name, lat: body.lat, lng: body.lng, holes: [], source: 'none', status: 'failed', built_at: now, updated_at: now, error: 'missing 1–18 [osm unreachable · no AI keys]' };
    const i = backend.tables.course_geo.findIndex((r) => r.course_key === key);
    if (i >= 0) backend.tables.course_geo[i] = row; else backend.tables.course_geo.push(row);
    return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(row) });
  });
  await context.routeWebSocket(/supabase\.co\/realtime/, (ws) => ws.close());
  await context.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@*/dist/umd/supabase.js', (route) =>
    route.fulfill({
      status: 200, contentType: 'application/javascript',
      body: readFileSync(path.join(ROOT, 'node_modules/@supabase/supabase-js/dist/umd/supabase.js')),
    })
  );
  await context.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: fontCss.replaceAll('/__fonts', `${origin}/__fonts`) }));
  await context.route('https://fonts.gstatic.com/**', (route) => route.abort());
}

function ogaAnswer(route, u) {
  const fx = OGA_FIXTURES;
  const send = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  if (u.pathname === '/api/v1/courses/search') {
    const q = (u.searchParams.get('q') || '').toLowerCase();
    let rows = fx.near.courses;
    if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q)).map(({ distance_mi, ...r }) => r);
    return send(200, { total: rows.length, courses: rows });
  }
  const m = u.pathname.match(/^\/api\/v1\/courses\/([0-9a-f-]{36})$/i);
  const course = m && [fx.twinCreeks, fx.mesquiteHollow, fx.pecanNine, fx.oakTwins].find((c) => c.id === m[1]);
  return course ? send(200, course) : send(404, { error: 'not_found' });
}

/** Tiny static server for the repo root (+ the Geist font files). */
export async function serve() {
  const http = await import('node:http');
  const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json' };
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file;
    if (p.startsWith('/__fonts/')) {
      const name = path.basename(p);
      file = path.join(ROOT, 'node_modules/geist/dist/fonts', name.startsWith('GeistMono') ? 'geist-mono' : 'geist-sans', name);
    } else {
      if (p === '/') p = '/index.html';
      file = path.join(ROOT, p);
      if (!file.startsWith(ROOT)) {
        res.writeHead(403).end();
        return;
      }
    }
    try {
      const body = readFileSync(file);
      res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404).end('not found');
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return { origin, close: () => server.close() };
}

/** Seed a Friday-style round: 8 players, 4 named carts, rotating 2v2 match play. */
export function seedRound(backend, { holesPlayed = 0, extra = {} } = {}) {
  const course = { ...COURSES[0], tee: COURSES[0].tees[1] };
  const names = [['Andrew', 'A'], ['Sean', 'A'], ['Mike', 'B'], ['Tyler', 'B'], ['Sam', 'C'], ['Jake', 'C'], ['Chris', 'D'], ['Matt', 'D']];
  const roster = {
    groups: [{ id: 'g1', name: 'Group 1' }, { id: 'g2', name: 'Group 2' }],
    teams: [
      { id: 'A', name: 'Hogan’s Heroes' }, { id: 'B', name: 'Shank Redemption' },
      { id: 'C', name: 'Fore Play' }, { id: 'D', name: 'Bogey Boys' },
    ],
    players: names.map(([name, teamId], i) => ({
      id: `p${i + 1}`, personId: `person-${name.toLowerCase()}`, name, teamId,
      groupId: teamId === 'A' || teamId === 'B' ? 'g1' : 'g2', strokes: name === 'Mike' ? 15 : null,
    })),
  };
  const settings = {
    handicapMode: 'full', allowancePct: 100, game: 'rotationMatch', teamScore: 'bestBallAggregate',
    halvedHolePoints: 0.5, plusMinusCap: null, maxHoleScore: 'doublePar', par3NoMax: false, rotationMode: 'swap',
    rotation: [
      { holes: [1, 6], matches: [['A', 'B'], ['C', 'D']] },
      { holes: [7, 12], matches: [['A', 'C'], ['B', 'D']] },
      { holes: [13, 18], matches: [['A', 'D'], ['B', 'C']] },
    ],
    ...extra,
  };
  const r = backend.rpc.create_event({ p_name: 'Twin Creeks · Fri Oct 16', p_course: course, p_roster: roster, p_settings: settings });
  const e = backend.tables.events.find((x) => x.code === r.code);
  const spread = [0, 1, 0, -1, 1, 2, 0, 1];
  for (let h = 1; h <= holesPlayed; h++) {
    roster.players.forEach((p, i) => {
      backend.tables.scores.push({
        event_id: e.id, player_id: p.id, hole: h, strokes: course.par[h - 1] + spread[(i + h) % spread.length],
        updated_by: p.name, updated_at: new Date(Date.now() - (holesPlayed - h + 1) * 600000 + i * 1000).toISOString(),
      });
    });
  }
  return { ...r, event: e };
}
