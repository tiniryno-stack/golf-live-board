// host.js — organizer only (round button beside the tab bar, or the private
// organizer link + admin PIN). Rules | Players | Activity: change game rules
// mid-round, rename teams, strokes, swap players, fix par / hole handicap,
// approve "let them in", free up a spot, and read the audit log.

import { FLAGS } from '../flags.js';
import { geoFor } from '../geo.js';
import { esc, icon, seg, clock, copyText, roundLink } from '../ui.js';
import * as db from '../db.js';
import { teeTimeName, ryderMatchupsAt, normalizeSettings, playOrder, sideOf } from '../scoring.js';
import { sideColor } from '../teams.js';
import { hostLobbyView, lobbyActions, openedLine, orderStepView, orderRow, matchupRow, mdraftView } from './hostlobby.js';
import { startLobbyEdit } from './setup.js';
import * as L from '../lobby.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const TEAM_IDS = ['A', 'B', 'C', 'D'];

function draft(app) {
  const e = app.event;
  const d = app.hostDraft;
  if (!d || d.code !== app.code || (!d.dirty && d.base !== e.updated_at)) {
    app.hostDraft = {
      code: app.code, base: e.updated_at, dirty: false,
      name: e.name, course: clone(e.course), roster: clone(e.roster), settings: clone(e.settings),
    };
  }
  return app.hostDraft;
}

function touch(app) {
  app.hostDraft.dirty = true;
  const btn = document.querySelector('[data-act="host-save"]');
  if (btn) btn.disabled = false;
}

function pinForm() {
  return `<div class="plain">
    <h1 class="title">Organizer</h1>
    <p class="soft">Enter the admin PIN from when the round was saved.</p>
    <div class="field"><label for="pin">Admin PIN</label>
      <input class="input pin-input" id="pin" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" data-enter="host-pin"></div>
    <button class="btn primary big block" data-act="host-pin">Unlock Host</button>
    <p class="meta" style="margin-top:12px">Players never need this. It’s only for changing rules, fixing any score, and freeing up a name.</p>
  </div>`;
}

/** Optional clock time for each tee time (settings.teeTimes); blank = "1st tee time" etc. */
function teeTimesField(d) {
  const groups = d.roster.groups?.length ? d.roster.groups : [{ id: 'g1' }];
  const times = Array.isArray(d.settings.teeTimes) ? d.settings.teeTimes : [];
  const who = (g) => (d.roster.players || []).filter((p) => (p.groupId || 'g1') === g.id).map((p) => p.name.split(' ')[0]).join(', ');
  return `<div class="field"><span class="label">Tee times</span>
    <p class="help" style="margin:0 0 8px">Optional. Shown on the Board and the rules; blank says “1st tee time”.</p>
    ${groups.map((g, i) => `<label class="tee-row"><span class="tee-k">${esc(teeTimeName({ teeTimes: [] }, i))}<small class="ellipsis">${esc(who(g))}</small></span>
      <span class="tee-t"><input class="ry-time mono tee-in${times[i] ? ' set' : ''}" type="time" value="${esc(times[i] || '')}" data-input="host-tee" data-i="${i}" aria-label="${esc(teeTimeName({ teeTimes: [] }, i))}"><span class="ry-time-ph"${times[i] ? ' hidden' : ''}>Add time</span></span></label>`).join('')}
  </div>`;
}

// ───────────────────────────────────────────── Team Ryder Cup: the lineup (§3 of the handoff)

const cartName = (d, id) => (d.roster.teams || []).find((t) => t.id === id)?.name || id;

/** Current lineups, and the editor: "New lineup from hole N" → tap carts into the foursomes → Add. */
function lineupField(app, d) {
  const st = d.settings;
  const ed = d.lineup; // { fromHole, foursomes, sel } while editing
  const chip = (id, k, side) => `<button class="mu-chip ry-chip${ed?.sel && ed.sel.k === k && ed.sel.side === side ? ' sel' : ''}" style="--jersey:${sideColor(sideOf(id))}" data-act="host-lineup-sel" data-k="${k}" data-side="${side}" aria-pressed="${!!(ed?.sel && ed.sel.k === k && ed.sel.side === side)}">${esc(cartName(d, id))}</button>`;
  const list = (st.lineups || []).map((l, i) => `<div class="mu-row"><span class="mono soft mu-h">${l.fromHole}→</span>
      <span class="mu-m" style="flex-wrap:wrap;gap:4px 10px">${l.foursomes.map((f) => `<span class="meta">${esc(cartName(d, f[0]))} + ${esc(cartName(d, f[1]))}</span>`).join('')}</span>
      <button class="btn small ghost" data-act="host-lineup-del" data-i="${i}">Remove</button></div>`).join('');
  const order = playOrder(st);
  const next = app.snapshot ? app.nextHole() : order[0];
  const editor = ed
    ? `<div class="mu-card" style="margin-top:10px;padding-top:12px">
      <div class="field" style="margin:0 0 10px"><label for="lineup-hole">From hole</label>
        <select class="input" id="lineup-hole" data-change="host-lineup-hole" style="width:120px">${order.map((h) => `<option value="${h}"${h === ed.fromHole ? ' selected' : ''}>Hole ${h}</option>`).join('')}</select></div>
      <p class="help" style="margin:0 0 8px">${ed.sel ? 'Now tap the cart to swap with (same side).' : 'Tap two carts on the same side to swap them. Each row is one foursome: these carts ride together and play each other.'}</p>
      ${ed.foursomes.map((f, k) => `<div class="mu-row"><span class="mono soft mu-h">${esc(teeTimeName({ teeTimes: [] }, k).replace(' tee time', ''))}</span><span class="mu-m">${chip(f[0], k, 0)}<small>+</small>${chip(f[1], k, 1)}</span></div>`).join('')}
      <div class="nr-two"><button class="btn primary" data-act="host-lineup-add">Use from hole ${ed.fromHole}</button><button class="btn" data-act="host-lineup-cancel">Cancel</button></div>
    </div>`
    : `<button class="btn block" data-act="host-lineup-new" data-v="${next}">New lineup from hole ${next}</button>`;
  return `<div class="divider"></div>
    <div class="micro" style="margin:0 0 6px">Lineup · who rides with whom</div>
    <p class="help" style="margin:0 0 10px">Carts ride by tee time and face other tee times hole by hole. If carts physically swap places (say, at the turn), set a new lineup from that hole: those carts ride together and <b>play each other</b> until the next lineup. Holes already played keep their results; a match in progress ends at the hole before and counts as a match. Everyone’s phone gets a note once you save.</p>
    ${list ? `<div class="mu-card" style="margin:0 0 10px">${list}</div>` : ''}
    ${editor}`;
}

/** 042 Skins (Dec 4): the game line + holes that don't count (a warm-up), in play order. Saving recounts the money. */
function skinsField(d) {
  const sk = d.settings.skins || {};
  const off = new Set((sk.off || []).map(Number));
  const chips = playOrder(d.settings).map((h) => `<button data-act="host-sk-off" data-v="${h}" aria-pressed="${off.has(h)}" aria-label="Hole ${h}${off.has(h) ? ' doesn’t count' : ''}">${h}</button>`).join('');
  return `<div class="field"><span class="label">Game</span><p class="soft" style="margin:0">Skins · $${Number(sk.stake) || 1} a hole each · ${sk.net === false ? 'gross' : 'net'}. Set when the round was made.</p></div>
    <div class="field"><span class="label">Holes that don’t count</span><div class="team-picks sk-off">${chips}</div></div>
    <p class="help">For a warm-up: tap the holes that are out of the game. Nothing is won or carried on them and the skins recount from the first hole that counts. ${off.size ? `Out now: ${[...off].join(', ')}.` : 'Every hole counts now.'} Scores stay on the card.</p>`;
}

function rules(app, d) {
  const st = d.settings;
  const pm = st.game === 'rotationPlusMinus';
  const par = d.course.par, si = d.course.strokeIndex;
  // A round without carts (2–4 players): Scorecard only, or split point (1 point a hole, ties
  // split it). Switching recounts from hole 1; scores never change.
  const noCarts = !(d.roster.teams || []).length;
  const n = (d.roster.players || []).length;
  if (st.ryder) {
    const sides = d.roster.sides || [];
    return `<div class="field"><span class="label">Game</span><p class="soft" style="margin:0">Team Ryder Cup · ${sides.map((s) => s.name).join(' vs ')} · ${(d.roster.teams || []).length / 2} carts a side, 1 point a match. Set when the round was made.</p></div>
      <div class="field"><span class="label">First tee</span>${seg('host-set', [['1', 'Hole 1'], ['10', 'Hole 10']], String(st.startHole || 1), 'data-k="startHole"')}</div>
      ${teeTimesField(d)}
      <div class="field"><span class="label">Max hole score</span>${seg('host-set', [['doublePar', 'Double par'], ['netDoubleBogey', 'Net dbl bogey'], ['none', 'None']], st.maxHoleScore, 'data-k="maxHoleScore"')}</div>
      <div class="chips" style="margin:0 0 16px"><button class="pill" data-act="host-toggle" data-k="par3NoMax" aria-pressed="${!!st.par3NoMax}"><span class="dot"></span>No max on par 3s</button></div>
      <div class="field"><span class="label">Halved points</span>${seg('host-set', [['0.5', '½ each'], ['0', 'Nothing']], String(st.halvedHolePoints), 'data-k="halvedHolePoints"')}</div>
      
      <details class="fold"${st.handicapMode !== 'full' ? ' open' : ''}><summary>Advanced handicaps</summary>
        <div class="chips" style="margin:4px 0 12px"><button class="pill" data-act="host-lowman" aria-pressed="${st.handicapMode === 'offLow'}"><span class="dot"></span>Play off the low man</button></div>
        <div class="field"><label for="h-allow">Allowance %</label><input class="input num" id="h-allow" inputmode="numeric" maxlength="3" value="${esc(st.allowancePct ?? 100)}" data-input="host-allow" style="width:96px"></div>
      </details>
      ${courseAndFinish(app, d)}`;
  }
  const gameField = st.skins ? skinsField(d)
    : st.pairs
    ? `<div class="field"><span class="label">Game</span><p class="soft" style="margin:0">2v2 · partners ${({ never: 'stay the same all 18', six: 'switch every 6 holes', turn: 'switch at the turn' })[st.pairSwitch] || 'stay the same all 18'}. Set when the round was made.</p></div>`
    : noCarts
    ? n >= 2 && n <= 6
      ? `<div class="field"><span class="label">Game</span>${seg('host-solo', [['off', 'Scorecard only'], ['on', 'Match play']], st.solo && st.game !== 'none' ? 'on' : 'off')}</div>
        <p class="help">Match play: everyone plays their own ball. Each hole is worth 1 point: low score takes it, a tie for low splits it (½, ⅓, ¼ …). Recounts from hole 1.</p>`
      : ''
    : `<div class="field"><span class="label">Game</span>${seg('host-set', [['none', 'None'], ['rotationMatch', 'Match Play'], ['rotationPlusMinus', 'Plus/Minus']], st.game, 'data-k="game"')}</div>`;
  if (noCarts) {
    return `${gameField}
      ${teeTimesField(d)}
      <div class="field"><span class="label">Max hole score</span>${seg('host-set', [['doublePar', 'Double par'], ['netDoubleBogey', 'Net dbl bogey'], ['none', 'None']], st.maxHoleScore, 'data-k="maxHoleScore"')}</div>
      ${courseAndFinish(app, d)}`;
  }
  return `${gameField}
    <div class="field"><span class="label">First tee</span>${seg('host-set', [['1', 'Hole 1'], ['10', 'Hole 10']], String(st.startHole || 1), 'data-k="startHole"')}</div>
    ${teeTimesField(d)}
    <div class="field"><span class="label">Team score</span>${seg('host-set', [['bestBallAggregate', 'Low Ball/Total'], ['bestBall', 'Best ball'], ['aggregate', 'Aggregate']], st.teamScore, 'data-k="teamScore"')}</div>
    <div class="field"><span class="label">Max hole score</span>${seg('host-set', [['doublePar', 'Double par'], ['netDoubleBogey', 'Net dbl bogey'], ['none', 'None']], st.maxHoleScore, 'data-k="maxHoleScore"')}</div>
    <div class="chips" style="margin:0 0 16px">
      <button class="pill" data-act="host-toggle" data-k="par3NoMax" aria-pressed="${!!st.par3NoMax}"><span class="dot"></span>No max on par 3s</button>
      ${(d.roster.teams || []).length === 4 ? `<button class="pill" data-act="host-swap" aria-pressed="${(st.rotationMode || 'swap') === 'swap'}"><span class="dot"></span>Carts swap every 6</button>` : ''}
    </div>
    ${st.game === 'rotationMatch' ? `<div class="field"><span class="label">Halved points</span>${seg('host-set', [['0.5', '½ each'], ['0', 'Nothing']], String(st.halvedHolePoints), 'data-k="halvedHolePoints"')}</div>` : ''}
    ${st.game === 'rotationMatch' ? `<div class="field"><span class="label">Matchup win bonus</span>${seg('host-set', [['1', '+1 point'], ['0', 'None']], String(st.matchBonus ?? 1), 'data-k="matchBonus"')}</div>` : ''}
    ${pm ? `<div class="field"><span class="label">Max swing per rotation</span>${seg('host-set', [['', 'Uncapped'], ['3', '3'], ['5', '5']], st.plusMinusCap == null ? '' : String(st.plusMinusCap), 'data-k="plusMinusCap"')}</div>` : ''}
    <details class="fold"${st.handicapMode !== 'full' ? ' open' : ''}><summary>Advanced handicaps</summary>
      <div class="chips" style="margin:4px 0 12px"><button class="pill" data-act="host-lowman" aria-pressed="${st.handicapMode === 'offLow'}"><span class="dot"></span>Play off the low man</button></div>
      <div class="field"><label for="h-allow">Allowance %</label><input class="input num" id="h-allow" inputmode="numeric" maxlength="3" value="${esc(st.allowancePct ?? 100)}" data-input="host-allow" style="width:96px"></div>
    </details>
    ${courseAndFinish(app, d)}`;
}

/** Course fixes + Finish the round + cleanup (shared by every round type). */
/** 011: GPS yardages on Enter — only offered when the course has green data (else nothing to switch). */
function gpsField(d) {
  if (!FLAGS.gps || !geoFor(d.course)) return '';
  return `<div class="chips" style="margin:0 0 16px"><button class="pill" data-act="host-gps" aria-pressed="${d.settings.gps !== false}"><span class="dot"></span>GPS yardages on Enter</button></div>`;
}

function courseAndFinish(app, d) {
  const par = d.course.par, si = d.course.strokeIndex;
  return `${gpsField(d)}<details class="fold"><summary>Course: par + hole handicap</summary>
      <p class="help" style="margin:0 0 10px">Fix a hole if the card at the course disagrees. Every score recomputes.</p>
      <div class="par-grid"><span class="micro">Hole</span><span class="micro">Par</span><span class="micro">Hcp</span>
      ${par.map((p, i) => `<span class="h">${i + 1}</span>
        <input class="input" inputmode="numeric" maxlength="1" value="${p}" aria-label="Par hole ${i + 1}" data-input="host-par" data-i="${i}">
        <input class="input" inputmode="numeric" maxlength="2" value="${si[i]}" aria-label="Handicap hole ${i + 1}" data-input="host-si" data-i="${i}">`).join('')}
      </div>
    </details>
    <div class="divider"></div>
    <div class="micro" style="margin:0 0 6px">Finish the round</div>
    ${app.isFinal()
      ? `<p class="help" style="margin:0 0 12px"><b>Finalized</b> \u2014 scores are locked for everyone, this phone too. To change one, Enter \u2192 Fix a score unlocks this phone. Reopen to let players change them again.</p>
      <div class="stack" style="gap:8px;margin:0 0 8px"><button class="btn ghost block" data-act="host-reopen">Reopen round</button></div>`
      : `<p class="help" style="margin:0 0 12px"><b>Finalize</b> locks every score so nobody can change them, and finished rounds open on the Board. Do it once everyone\u2019s checked their card. You can still fix one from Enter \u2192 Fix a score.</p>
      <div class="stack" style="gap:8px;margin:0 0 8px"><button class="btn primary block" data-act="host-finalize">${icon('lock', 16)} Finalize round</button></div>`}
    <div class="divider"></div>
    <div class="micro" style="margin:0 0 6px">Practice rounds &amp; cleanup</div>
    <p class="help" style="margin:0 0 12px"><b>Reset</b> clears every score (and reopens a finalized round) but keeps players, carts, settings and everyone\u2019s phones joined, so you can replay from hole 1. <b>Delete</b> removes the round for everyone.</p>
    <div class="stack" style="gap:8px;margin:0 0 8px">
      <button class="btn danger block" data-act="host-reset">Reset scores</button>
      <button class="btn danger block" data-act="host-delete">Delete round</button>
    </div>`;
}

function players(app, d) {
  const r = d.roster;
  const asks = app.relevantRequests();
  return `${asks.length ? `<div class="card" style="margin:0 0 14px"><div class="micro" style="margin:0 0 8px">Waiting to be let in</div>
      ${asks.map((q) => `<div class="spread" style="margin:6px 0"><span class="row-title">${esc(app.snapshot.playerById.get(q.player_id)?.name || q.player_id)}</span>
        <span><button class="btn small" data-act="join-deny" data-v="${esc(q.id)}">Not them</button> <button class="btn small primary" data-act="join-approve" data-v="${esc(q.id)}">Let them in</button></span></div>`).join('')}</div>` : ''}
    <div class="field"><label for="h-name">Round name</label><input class="input" id="h-name" maxlength="60" value="${esc(d.name)}" data-input="host-name"></div>
    ${(r.sides || []).length ? `<div class="micro" style="margin:4px 0 8px">Sides</div>
      ${r.sides.map((s) => `<div class="field" style="margin:0 0 8px"><input class="input" maxlength="20" value="${esc(s.name)}" placeholder="Team ${esc(s.id)}" aria-label="Side ${esc(s.id)} name" data-input="host-side" data-v="${esc(s.id)}" style="border-left:4px solid ${sideColor(s.id)}"></div>`).join('')}` : ''}
    ${(r.teams || []).length ? `<div class="micro" style="margin:4px 0 8px">${(r.sides || []).length ? 'Cart' : 'Team'} names</div>
      ${r.teams.map((t) => `<div class="field" style="margin:0 0 8px"><input class="input" maxlength="20" value="${esc(t.name)}" placeholder="Cart ${esc(t.id)}" aria-label="Team ${esc(t.id)} name" data-input="host-team" data-v="${esc(t.id)}"></div>`).join('')}` : ''}
    <div class="micro" style="margin:14px 0 4px">Players · name · strokes${(r.teams || []).length && !d.settings.ryder ? ' · cart' : ''}</div>
    ${r.players.map((p, i) => `<div class="player-row" style="flex-wrap:wrap">
        <input class="input" style="flex:1;min-width:120px" maxlength="24" value="${esc(p.name)}" aria-label="Player name" data-input="host-pname" data-i="${i}">
        <input class="input num" inputmode="numeric" maxlength="2" placeholder="even" value="${esc(p.strokes ?? '')}" aria-label="Strokes for ${esc(p.name)}" data-input="host-strokes" data-i="${i}">
        ${(r.teams || []).length && !d.settings.ryder ? `<div class="team-picks">${TEAM_IDS.filter((id) => r.teams.some((t) => t.id === id)).map((id) => `<button data-act="host-pteam" data-i="${i}" data-v="${id}" aria-pressed="${p.teamId === id}">${id}</button>`).join('')}</div>` : d.settings.ryder ? `<span class="meta mono" style="min-width:44px;text-align:center">${esc(p.teamId || '')}</span>` : ''}
        ${app.claimed.has(p.id) ? `<button class="btn small ghost" data-act="host-release" data-v="${esc(p.id)}">Free up</button>` : '<span class="meta" style="min-width:64px;text-align:center">open</span>'}
      </div>`).join('')}
    <p class="help" style="margin-top:10px">“Free up” releases a name if that phone is gone and nobody in the foursome can let the new phone in. To fix any foursome’s score, tap the cell on the Card.</p>
    <button class="btn ghost block" data-act="host-copy">${icon('copy', 16)} Copy organizer link</button>`;
}

function activity(app) {
  const log = app.hostLog;
  if (!log || log.code !== app.code) {
    loadLog(app);
    return '<p class="meta">Loading activity…</p>';
  }
  if (log.error) return `<p class="soft">Couldn’t load the log (${esc(log.error)}).</p><button class="btn block" data-act="host-log">Try again</button>`;
  return `<div class="spread" style="margin:0 0 6px"><span class="meta">${log.rows.length} ${log.rows.length === 1 ? 'entry' : 'entries'} · newest first</span><button class="btn small" data-act="host-log">Refresh</button></div>
    ${log.rows.map((x) => `<div class="log-row"><span class="t">${esc(clock(x.at))}</span><span class="who">${esc(x.actor)}</span><span>${esc(x.action)}</span></div>`).join('') || '<p class="meta">Nothing yet.</p>'}
    <p class="meta" style="margin-top:10px">Also in Supabase → Table Editor → audit_log.</p>`;
}

async function loadLog(app) {
  if (app.hostLogLoading) return;
  app.hostLogLoading = true;
  try {
    const res = await db.api.auditLog(app.code, app.adminPin);
    app.hostLog = res.ok ? { code: app.code, rows: res.rows } : { code: app.code, rows: [], error: res.error };
    if (res.error === 'bad_pin') app.setAdmin(null);
  } catch {
    app.hostLog = { code: app.code, rows: [], error: 'no signal' };
  }
  app.hostLogLoading = false;
  app.render();
}

function validate(d) {
  const names = d.roster.players.map((p) => p.name.trim().toLowerCase());
  if (names.some((n) => !n)) return 'Every player needs a name.';
  if (new Set(names).size !== names.length) return 'Two players have the same name.';
  if (d.course.par.some((p) => !(p >= 3 && p <= 6))) return 'Par must be 3–6 on every hole.';
  const si = d.course.strokeIndex;
  if (si.some((x) => !(x >= 1 && x <= 18)) || new Set(si).size !== 18) return 'Hole handicaps must be 1–18, each used once.';
  const st = d.settings;
  const teams = d.roster.teams || [];
  if (st.pairs) {
    if (d.roster.players.length !== 4) return '2v2 needs exactly 4 players.';
  } else if (st.ryder) {
    if (![4, 6, 8].includes(teams.length) || !teams.every((t) => d.roster.players.filter((p) => p.teamId === t.id).length === 2)) return 'Team Ryder Cup needs 2–4 carts of 2 on each side.';
    for (const l of st.lineups || []) {
      const ids = (l.foursomes || []).flat();
      if (ids.length !== teams.length || new Set(ids).size !== ids.length || !(l.foursomes || []).every((f) => sideOf(f[0]) === '1' && sideOf(f[1]) === '2')) return `The lineup from hole ${l.fromHole} needs every cart once, one from each side per foursome.`;
    }
  } else if (st.solo && st.game !== 'none') {
    const n = d.roster.players.length;
    if (teams.length || n < 2 || n > 6) return 'Match play (split point) is for 2–6 players with no carts.';
  } else if (st.game !== 'none' && !((teams.length === 4 || teams.length === 3) && teams.every((t) => d.roster.players.filter((p) => p.teamId === t.id).length === 2))) {
    return 'Partner “Rider” Cup needs 4 carts of 2 (or 3 carts with 6 players).';
  }
  return null;
}

export default {
  render(app) {
    if (!app.adminPin) return pinForm();
    // 025: a Team Ryder Cup lobby that isn't open yet (or is called off): the lobby view replaces the tabs.
    const lst = app.lobby();
    if (lst && !lst.open) return hostLobbyView(app);
    if (app.ui.orderStep?.code === app.code) return orderStepView(app); // opened, no score yet: Order and carts
    if (app.ui.mdraft?.code === app.code) return mdraftView(app); // opened, no score yet: the matchup draft
    const d = draft(app);
    const tab = app.ui.hostTab;
    const body = tab === 'players' ? players(app, d) : tab === 'activity' ? activity(app) : rules(app, d);
    // Only when something changed: a greyed Save bar sat on top of Finalize round for nothing.
    const save = tab === 'activity' || !d.dirty ? '' : `<div class="setup-foot host-foot"><button class="btn primary" data-act="host-save">Save changes</button>
      <button class="btn" data-act="host-discard">Discard</button></div>`;
    return `<div class="plain" style="padding-bottom:0">
      <h1 class="title">Host</h1>
      ${openedLine(app)}
      ${orderRow(app)}
      ${matchupRow(app)}
      <div class="segs">${seg('host-tab', [['rules', 'Rules'], ['players', 'Players'], ['activity', 'Activity']], tab)}</div>
      ${body}${save}
    </div>`;
  },

  mount(root, app) {
    // 025: right after "Invite now, draft later" creates the round, the invite share sheet opens once.
    // 025 rev: Who rides together? comes first (Skip allowed); the share sheet waits until that step is closed.
    if (app.ui.lobbyCarts === app.code && app.adminPin && app.lobby()?.stage === 'lobby' && !app.setup?.lobby) {
      app.ui.lobbyCarts = null;
      setTimeout(() => startLobbyEdit(app, 'carts', { fromSetup: true }), 0);
      return;
    }
    // Then everyone's handicap (required before the invite: each player sees theirs when they join).
    if (app.ui.lobbyHcp === app.code && app.adminPin && app.lobby() && !app.setup?.lobby) {
      app.ui.lobbyHcp = null;
      const r = app.event.roster;
      if (L.handicapCount(r) < (r.players || []).length) {
        setTimeout(() => { app.ui.hcpStep = { code: app.code, fromSetup: true, vals: {} }; app.render(); }, 0);
        return;
      }
    }
    if (app.ui.lobbyShareTeams === app.code && app.adminPin && app.lobby() && !app.sheet && !app.setup?.lobby) {
      app.ui.lobbyShareTeams = null;
      lobbyActions['lh-share-teams'](null, null, app);
      return;
    }
    if (app.ui.lobbyShare === app.code && app.adminPin && app.lobby() && !app.sheet && !app.setup?.lobby && app.ui.hcpStep?.code !== app.code && app.ui.lobbyHcp !== app.code) {
      app.ui.lobbyShare = null;
      lobbyActions['lh-invite'](null, null, app);
    }
  },

  actions: {
    ...lobbyActions,
    'host-pin': async (el, ev, app) => {
      const input = document.getElementById('pin');
      const pin = (input?.value || '').replace(/\D/g, '');
      if (!pin) return;
      const ok = await app.verifyAdmin(pin);
      if (!ok) app.toast({ title: 'That PIN didn’t work', error: true });
      else app.toast({ title: 'Host unlocked on this phone' });
    },
    'host-tab': (el, ev, app) => {
      app.ui.hostTab = el.dataset.v;
      if (el.dataset.v === 'activity') app.hostLog = null;
      app.render();
    },
    'host-solo': (el, ev, app) => {
      const st = draft(app).settings;
      const on = el.dataset.v === 'on';
      st.solo = on;
      st.game = on ? 'rotationMatch' : 'none';
      touch(app);
      app.render();
    },
    'host-set': (el, ev, app) => {
      const st = draft(app).settings;
      const k = el.dataset.k;
      let v = el.dataset.v;
      if (k === 'halvedHolePoints' || k === 'matchBonus') v = Number(v);
      if (k === 'plusMinusCap') v = v === '' ? null : Number(v);
      if (k === 'startHole') v = Number(v);
      st[k] = v;
      touch(app);
      app.render();
    },
    'host-toggle': (el, ev, app) => {
      const st = draft(app).settings;
      st[el.dataset.k] = !st[el.dataset.k];
      touch(app);
      app.render();
    },
    'host-gps': (el, ev, app) => {
      const st = draft(app).settings;
      st.gps = st.gps === false;
      touch(app);
      app.render();
    },
    'host-swap': (el, ev, app) => {
      const st = draft(app).settings;
      st.rotationMode = (st.rotationMode || 'swap') === 'swap' ? 'fixed' : 'swap';
      touch(app);
      app.render();
    },
    'host-sk-off': (el, ev, app) => { // 042: a hole in or out of the skins (Save changes recounts)
      const st = draft(app).settings;
      const sk = st.skins = { ...(st.skins || {}) };
      const h = Number(el.dataset.v);
      const off = new Set((sk.off || []).map(Number));
      if (off.has(h)) off.delete(h); else off.add(h);
      sk.off = [...off].sort((a, b) => a - b);
      touch(app);
      app.render();
    },
    'host-lowman': (el, ev, app) => {
      const st = draft(app).settings;
      st.handicapMode = st.handicapMode === 'offLow' ? 'full' : 'offLow';
      touch(app);
      app.render();
    },
    'host-tee': (el, ev, app) => {
      const st = draft(app).settings;
      const times = Array.isArray(st.teeTimes) ? [...st.teeTimes] : [];
      times[Number(el.dataset.i)] = /^\d{1,2}:\d{2}$/.test(el.value) ? el.value : '';
      while (times.length && !times[times.length - 1]) times.pop();
      st.teeTimes = Array.from(times, (t) => t || '');
      // the pill follows the pick right away (no redraw: the iPhone time wheel stays open on this input)
      const set = !!times[Number(el.dataset.i)];
      el.classList.toggle('set', set);
      el.nextElementSibling?.toggleAttribute('hidden', set);
      touch(app);
    },
    'host-allow': (el, ev, app) => {
      const v = el.value.replace(/\D/g, '').slice(0, 3);
      draft(app).settings.allowancePct = v === '' ? 100 : Math.min(100, Number(v));
      touch(app);
    },
    'host-par': (el, ev, app) => {
      draft(app).course.par[Number(el.dataset.i)] = Number(el.value.replace(/\D/g, '')) || 0;
      touch(app);
    },
    'host-si': (el, ev, app) => {
      draft(app).course.strokeIndex[Number(el.dataset.i)] = Number(el.value.replace(/\D/g, '')) || 0;
      touch(app);
    },
    'host-name': (el, ev, app) => {
      draft(app).name = el.value;
      touch(app);
    },
    'host-team': (el, ev, app) => {
      const t = draft(app).roster.teams.find((x) => x.id === el.dataset.v);
      t.name = el.value.slice(0, 20);
      touch(app);
    },
    'host-side': (el, ev, app) => {
      const s = (draft(app).roster.sides || []).find((x) => x.id === el.dataset.v);
      if (!s) return;
      s.name = el.value.slice(0, 20);
      touch(app);
    },
    // Team Ryder Cup lineup editor (prefilled with the matchups scheduled for that hole).
    'host-lineup-new': (el, ev, app) => {
      const d = draft(app);
      const fromHole = Number(el.dataset.v) || 1;
      d.lineup = { fromHole, foursomes: ryderMatchupsAt(d.roster, normalizeSettings(d.settings), fromHole), sel: null };
      app.render();
    },
    'host-lineup-hole': (el, ev, app) => {
      const d = draft(app);
      if (!d.lineup) return;
      d.lineup.fromHole = Number(el.value) || 1;
      d.lineup.foursomes = ryderMatchupsAt(d.roster, normalizeSettings(d.settings), d.lineup.fromHole);
      d.lineup.sel = null;
      app.render({ force: true });
    },
    'host-lineup-sel': (el, ev, app) => {
      const d = draft(app);
      const ed = d.lineup;
      if (!ed) return;
      const k = Number(el.dataset.k), side = Number(el.dataset.side);
      if (!ed.sel) ed.sel = { k, side };
      else if (ed.sel.k === k && ed.sel.side === side) ed.sel = null;
      else if (ed.sel.side !== side) { app.toast({ title: 'Swap carts on the same side', sub: 'A foursome is one cart from each side.', error: true }); return; }
      else {
        [ed.foursomes[k][side], ed.foursomes[ed.sel.k][side]] = [ed.foursomes[ed.sel.k][side], ed.foursomes[k][side]];
        ed.sel = null;
      }
      app.render();
    },
    'host-lineup-add': (el, ev, app) => {
      const d = draft(app);
      const ed = d.lineup;
      if (!ed) return;
      const st = d.settings;
      st.lineups = (Array.isArray(st.lineups) ? st.lineups : []).filter((l) => Number(l.fromHole) !== ed.fromHole);
      st.lineups.push({ fromHole: ed.fromHole, foursomes: ed.foursomes.map((f) => [...f]) });
      st.lineups.sort((a, b) => a.fromHole - b.fromHole);
      d.lineup = null;
      touch(app);
      app.render();
      app.toast({ title: `Lineup from hole ${ed.fromHole} added`, sub: 'Tap Save changes to send it to every phone.' });
    },
    'host-lineup-cancel': (el, ev, app) => {
      draft(app).lineup = null;
      app.render();
    },
    'host-lineup-del': (el, ev, app) => {
      const st = draft(app).settings;
      st.lineups = (st.lineups || []).filter((_, i) => i !== Number(el.dataset.i));
      touch(app);
      app.render();
    },
    'host-pname': (el, ev, app) => {
      draft(app).roster.players[Number(el.dataset.i)].name = el.value.slice(0, 24);
      touch(app);
    },
    'host-strokes': (el, ev, app) => {
      const v = el.value.replace(/\D/g, '').slice(0, 2);
      if (v !== el.value) el.value = v;
      draft(app).roster.players[Number(el.dataset.i)].strokes = v === '' ? null : Number(v);
      touch(app);
    },
    'host-pteam': (el, ev, app) => {
      const d = draft(app);
      d.roster.players[Number(el.dataset.i)].teamId = el.dataset.v;
      touch(app);
      app.render();
    },
    'host-release': (el, ev, app) => {
      const p = app.snapshot.playerById.get(el.dataset.v);
      app.openSheet('confirm', {
        title: `Free up ${p?.name || 'this name'}?`,
        body: 'The phone using this name drops to watch-only, and anyone can pick the name again.',
        ok: 'Free it up', danger: true, onOk: () => app.release(el.dataset.v),
      });
    },
    'host-copy': async (el, ev, app) => {
      const ok = await copyText(roundLink(app.code, '/host'));
      app.toast({ title: ok ? 'Organizer link copied' : roundLink(app.code, '/host'), sub: 'Keep it private. It still needs the PIN.' });
    },
    'host-finalize': (el, ev, app) => app.confirmFinalize(true),
    'host-reopen': (el, ev, app) => app.confirmFinalize(false),
    'host-reset': (el, ev, app) => {
      app.openSheet('confirm', {
        title: 'Reset all scores?',
        body: `Clears every score in ${app.event.name} for everyone. Players, carts, settings and joined phones stay. The activity log keeps a line.`,
        ok: 'Reset scores', danger: true, onOk: () => app.resetRound(),
      });
    },
    'host-delete': (el, ev, app) => {
      app.openSheet('confirm', {
        title: 'Delete this round?',
        body: `Deletes ${app.event.name} (${app.code}) with its scores and activity log, for everyone. This can\u2019t be undone.`,
        ok: 'Delete round', danger: true, onOk: () => app.deleteRound(),
      });
    },
    'host-discard': (el, ev, app) => {
      app.hostDraft = null;
      app.render();
    },
    'host-save': async (el, ev, app) => {
      const d = draft(app);
      const problem = validate(d);
      if (problem) {
        app.toast({ title: 'Not saved', sub: problem, error: true });
        return;
      }
      // 025: the lobby (opensAt, notice, stage) is never taken from a draft opened earlier: the latest copy wins.
      if (app.event.settings?.lobby !== undefined) d.settings.lobby = clone(app.event.settings.lobby);
      for (const t of d.roster.teams || []) t.name = t.name.trim() || `Cart ${t.id}`;
      for (const p of d.roster.players) p.name = p.name.trim();
      const ok = await app.saveEvent({ course: d.course, roster: d.roster, settings: d.settings, name: d.name.trim() });
      if (ok) {
        app.hostDraft = null;
        app.hostLog = null;
        app.render();
      }
    },
    'host-log': (el, ev, app) => {
      app.hostLog = null;
      app.render();
    },
  },
};
