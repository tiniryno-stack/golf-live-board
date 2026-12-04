// board.js — today's leaderboard (designspec §4, Night Round). Hero: the leader + official line
// + "up 4½ on you". Headline card,
// Teams | Players, Gross | Net (only once someone has strokes).
// Teams: ranked by ALL points won so far (live standings), the big number included; the part
// won on holes the other foursome hasn't played yet is provisional: "2 prov." chip (already in the number),
// striped on the bar past a divider. Match Play bar = points ÷ the most points anyone could
// have won so far (same for every team, so the longest bar is always first). Plus/Minus bars
// grow left/right from even. Headlines still fire on the official line (confirmed moments).
// Players: one compact line each.

import { esc, icon, seg, clock } from '../ui.js';
import { fmtPts, fmtToPar, fmtSigned, playerLeaderboard, teamLeaderboard, holeAt, recordLabel, teeClock, teeTimeName, groupIndex, sideOf, matchSidePoints } from '../scoring.js';
import { teamColor, headlineColor, sideColor } from '../teams.js';
import { latestMoment } from '../headlines.js';
import { ryderBoard, ryderPlayers, ryderActions, rotationStrips } from './ryder.js';
import { riderState, isRider } from '../riderview.js';
import { playFor } from '../playfor.js';
import { board031 } from './play031.js';
import { bbBoard } from './bbboard.js';
import { skBoard } from './skboard.js';
import { ppName, personOf } from './passport.js';

const ordinal = (n) => `${n}${['th', 'st', 'nd', 'rd'][(n % 100 >= 11 && n % 100 <= 13) || n % 10 > 3 ? 0 : n % 10]}`;

function teamBar(isPM, s, scale) {
  if (isPM) {
    const off = s.officialPm, prov = s.provisionalPm;
    const w = (v) => `${Math.min(50, (Math.abs(v) / scale) * 50)}%`;
    const side = (v) => (v >= 0 ? 'left:50%' : 'right:50%');
    return `<div class="tbar pm"><span class="mid"></span>
      ${off ? `<span class="fill" style="${side(off)};width:${w(off)}"></span>` : ''}
      ${prov ? `<span class="fill prov" style="${side(off + prov)};width:${w(off + prov)}"></span>` : ''}</div>`;
  }
  // scale = the most points any team could have won so far (same for every team), so bar
  // length follows the points and the ranking. Solid = confirmed (holes all 8 have finished),
  // hatched after it = provisional (holes only this foursome has played).
  const pct = (v) => `${(Math.max(0, Math.min(1, v / scale)) * 100).toFixed(1)}%`;
  const label = `${fmtPts(s.points)} of ${s.available} points${s.provisionalPoints ? `, ${fmtPts(s.provisionalPoints)} provisional` : ''}`;
  const provW = Math.max(0, Math.min(1, s.points / scale) - Math.min(1, s.officialPoints / scale));
  return `<div class="tbar" role="img" aria-label="${label}"><span class="fill" style="width:${pct(s.officialPoints)}"></span>${s.provisionalPoints ? `<span class="fill prov hatch" style="width:${(provW * 100).toFixed(1)}%"></span><span class="cut" style="left:${pct(s.officialPoints)}"></span>` : ''}</div>`;
}

/** 2v2: players ranked on the points of every pairing they were in. */
function peopleRows(app) {
  const snap = app.snapshot;
  const g = snap.game;
  const scale = Math.max(1, ...g.people.map((r) => r.available));
  return g.people.map((r) => {
    const p = snap.playerById.get(r.playerId);
    const isMe = r.playerId === app.me;
    const chip = r.provisionalPoints ? `<span class="prov" data-prov>+${fmtPts(r.provisionalPoints)} prov</span>` : '';
    const s = { points: r.points, officialPoints: r.officialPoints, provisionalPoints: r.provisionalPoints, available: r.available };
    return `<button class="row team-row${isMe ? ' me' : ''}" data-act="board-player" data-v="${esc(r.playerId)}" style="--jersey:${isMe ? 'var(--cart-you)' : 'var(--t-B)'}">
      <span class="rank">${r.rank}</span>
      <div class="body"><div class="row-title ellipsis">${ppName(personOf(app, r.playerId), esc(p.name))}${isMe ? ' <span class="you-tag">YOU</span>' : ''}</div>
        <div class="detail ellipsis">thru ${p.thru} · ${fmtToPar(snap.hasStrokes ? p.netToPar : p.grossToPar)}${snap.hasStrokes ? ' net' : ''}</div>
        ${teamBar(false, s, scale)}</div>
      <div class="tval"><div class="n" style="color:${isMe ? 'var(--cart-you-text)' : 'var(--ink)'}">${fmtPts(r.points)}</div>${chip}</div></button>`;
  }).join('');
}

/** Team Ryder Cup: the two sides as rows (points of the matches), then every match in one list. */
function sideRows(app) {
  const snap = app.snapshot;
  const g = snap.game;
  const mine = sideOf(app.myTeam());
  const rows = g.sides.map((s) => {
    const isMe = s.sideId === mine;
    const chip = s.provisionalPoints ? `<span class="prov" data-prov>+${fmtPts(s.provisionalPoints)} prov</span>` : '';
    const bar = { points: s.points, officialPoints: s.officialPoints, provisionalPoints: s.provisionalPoints, available: s.total };
    const carts = s.teamIds.map((t) => snap.teamById.get(t)?.name).filter(Boolean).join(' · ');
    return `<div class="row team-row${isMe ? ' me' : ''}" style="--jersey:${sideColor(s.sideId)}">
      <span class="rank">${s.shared ? `T${s.rank}` : s.rank}</span>
      <div class="body"><div class="row-title ellipsis">${esc(s.name)}${isMe ? ' <span class="you-tag">YOUR SIDE</span>' : ''}</div>
        <div class="detail ellipsis">${s.matchesWon}-${s.matchesLost}-${s.matchesHalved} · ${esc(carts)}</div>
        ${teamBar(false, bar, s.total)}</div>
      <div class="tval"><div class="n" style="color:${sideColor(s.sideId)}">${fmtPts(s.points)}</div>${chip}</div></div>`;
  }).join('');
  const myCart = app.myTeam();
  const name = (t) => snap.teamById.get(t)?.name || t;
  const matches = g.matches.map((m) => {
    const [x, y] = m.teams;
    const sp = matchSidePoints(m);
    const winner = sp ? Object.keys(sp).find((k) => sp[k] === 1) : null;
    const me = m.teams.includes(myCart);
    const right = sp
      ? `<span class="ry-side" style="color:${winner ? sideColor(winner) : 'var(--ink-soft)'}"><i class="jdot" style="--jersey:${winner ? sideColor(winner) : 'var(--ink-soft)'}"></i>${winner ? esc(g.sides.find((s) => s.sideId === winner)?.name || '') : '½ each'}</span>`
      : `<span class="meta">${m.played ? `thru ${m.played}` : 'up next'}</span>`;
    return `<button class="row bd-row ry-brow${me ? ' me' : ''}" data-act="board-match" data-v="${esc(m.id)}">
      <span class="mono meta ry-h">${m.firstHole}–${m.lastHole}</span>
      <span class="ry-names"><b style="color:${teamColor(myCart, x)}">${esc(name(x))}</b><b class="mono ry-score">${fmtPts(m.points[x])}–${fmtPts(m.points[y])}</b><b style="color:${teamColor(myCart, y)}">${esc(name(y))}</b></span>
      ${right}</button>`;
  }).join('');
  return `${rows}<div class="ts-label wait-k" style="margin-top:18px">Matches</div>${matches}`;
}

function teamRowsGame(app) {
  const snap = app.snapshot;
  const g = snap.game;
  if (snap.settings.pairs && g.people) return peopleRows(app);
  if (g.sides) return sideRows(app);
  const isPM = g.type === 'rotationPlusMinus';
  const mine = app.myTeam();
  const scale = isPM
    ? Math.max(1, ...g.liveStandings.map((s) => Math.max(Math.abs(s.officialPm), Math.abs(s.officialPm + s.provisionalPm))))
    : Math.max(1, ...g.liveStandings.map((s) => s.available));
  return g.liveStandings
    .map((s) => {
      const team = snap.teamById.get(s.teamId);
      const names = snap.settings.solo ? '' : team.playerIds.map((id) => snap.playerById.get(id).name).join(' + ');
      const prov = isPM ? s.provisionalPm : s.provisionalPoints;
      const val = isPM ? fmtSigned(s.pm, 'E') : fmtPts(s.points);
      // "+1½ prov" = how much of the number is provisional (already counted in it).
      const chip = prov ? `<span class="prov" data-prov aria-label="${isPM ? fmtSigned(prov, '') : fmtPts(prov)} of this is provisional">${isPM ? fmtSigned(prov, '') : `+${fmtPts(prov)}`} prov</span>` : '';
      const thru = Math.min(...team.playerIds.map((id) => snap.playerById.get(id).thru));
      const isMe = s.teamId === mine;
      return `<div class="row team-row tap${isMe ? ' me' : ''}" role="button" tabindex="0" data-act="board-team" data-enter="board-team" data-v="${esc(s.teamId)}" aria-label="${esc(team.name)}: breakdown" style="--jersey:${teamColor(mine, s.teamId)}">
        <span class="rank">${s.shared ? `T${s.rank}` : s.rank}</span>
        <div class="body">
          <div class="row-title ellipsis">${esc(team.name)}${isMe ? ' <span class="you-tag">YOU</span>' : ''}</div>
          <div class="detail ellipsis">${names ? `${esc(names)} · ` : ''}${recordLabel(g, s)} · thru ${thru}</div>
          ${teamBar(isPM, s, scale)}
        </div>
        <div class="tval"><div class="n" style="color:${isMe ? 'var(--cart-you-text)' : 'var(--jersey)'}">${esc(val)}</div>${chip}</div></div>`;
    })
    .join('');
}

function teamRowsStroke(app, mode) {
  const snap = app.snapshot;
  const mine = app.myTeam();
  return teamLeaderboard(snap, mode)
    .map((t, i) => {
      const names = t.playerIds.map((id) => snap.playerById.get(id).name).join(' + ');
      const v = mode === 'gross' ? t.grossToPar : t.toPar;
      return `<div class="row team-row" style="--jersey:${teamColor(mine, t.id)}"><span class="rank">${i + 1}</span>
        <div class="numcol"><div class="n">${t.thru ? fmtToPar(v) : '–'}</div><span class="micro">${mode === 'gross' ? 'Gross' : 'Net'}</span></div>
        <div class="body"><div class="meta ellipsis">${esc(names)} · thru ${t.thru}</div>
        <div class="row-title ellipsis">${esc(t.name)}${t.id === mine ? '<span class="me-dot"></span>' : ''}</div></div></div>`;
    })
    .join('');
}

function playerRows(app, mode) {
  const snap = app.snapshot;
  const mine = app.myTeam();
  const rows = playerLeaderboard(snap, mode)
    .map((p, i) => {
      const v = mode === 'gross' ? p.grossToPar : p.netToPar;
      const jersey = p.teamId ? `style="--jersey:${teamColor(mine, p.teamId)}"` : '';
      return `<button class="prow" data-act="board-player" data-v="${esc(p.id)}" ${jersey}>
        <span class="rank">${p.thru ? i + 1 : ''}</span>
        <span class="ptp">${p.thru ? fmtToPar(v) : '–'}</span>
        <span class="pwho">${p.teamId ? '<i class="jdot"></i>' : ''}<span class="pname">${ppName(personOf(app, p.id), esc(p.name))}</span>${p.id === app.me ? '<span class="me-dot"></span>' : ''}<span class="pteam">${esc(p.teamName || '')}${p.strokes ? ` · gets ${p.strokes}` : ''}</span></span>
        <span class="pnum r">${p.thru || '–'}</span>
        <span class="pnum r">${p.thru ? p.grossTotal : '–'}</span>
      </button>`;
    })
    .join('');
  return `<div class="prow-head"><span></span><span>${mode === 'gross' ? 'Gross' : 'Net'}</span><span>Player</span><span class="r">Thru</span><span class="r">Tot</span></div>${rows}`;
}

function hero(app, mode) {
  const snap = app.snapshot;
  const g = snap.game;
  if (g && g.sides) {
    const [a, b] = ['1', '2'].map((id) => g.sides.find((s) => s.sideId === id));
    const started = snap.anyPosted;
    const mine = sideOf(app.myTeam());
    const leader = a.points > b.points ? a : b.points > a.points ? b : null;
    const you = snap.roundComplete
      ? leader ? `${leader.name} win the cup${mine ? mine === leader.sideId ? ' · that’s you' : '' : ''}` : 'Shared · 6–6 is a tie'
      : `${a.left} match${a.left === 1 ? '' : 'es'} left · ${fmtPts(a.toWin)} wins${leader && mine ? leader.sideId === mine ? ' · your side leads' : ` · ${fmtPts(leader.points - (mine === '1' ? a : b).points)} back` : ''}`;
    return `<div class="hero board-hero ryder-hero">
      <div class="lbl">Board · ${snap.roundComplete ? 'Final' : snap.officialThrough ? `Official thru ${snap.officialHole}` : 'Team Ryder Cup'}${started && !leader && !snap.roundComplete ? ' · all square' : ''}</div>
      <div class="ry-top">
        <div class="ry-s"><div class="ry-sn" style="color:${sideColor('1')}">${esc(a.name)}</div><div class="ry-sp">${fmtPts(a.points)}</div></div>
        <div class="ry-dash">–</div>
        <div class="ry-s r"><div class="ry-sn" style="color:${sideColor('2')}">${esc(b.name)}</div><div class="ry-sp">${fmtPts(b.points)}</div></div>
      </div>
      <div class="you">${esc(you)}</div>
    </div>`;
  }
  if (g && snap.settings.pairs && g.people) {
    const top = g.people.filter((r) => r.rank === 1);
    const started = g.people.some((r) => r.available > 0);
    const lead = started ? top.map((r) => snap.playerById.get(r.playerId).name).join(' & ') : 'Nobody yet';
    const me = g.people.find((r) => r.playerId === app.me);
    const you = me && started ? (top.some((r) => r.playerId === app.me) ? 'that’s you' : `up ${fmtPts(top[0].points - me.points)} on you`) : '';
    return `<div class="hero board-hero">
      <div class="lbl">Board · ${snap.roundComplete ? 'Final' : snap.officialThrough ? `Leader · official thru ${snap.officialHole}` : 'Leader'} · 2v2</div>
      <div class="spread" style="align-items:flex-end"><div style="flex:1;min-width:0"><div class="leader-name">${esc(lead)}</div>${you ? `<div class="you">${esc(you)}</div>` : ''}</div>
      ${started ? `<div class="leader-pts">${fmtPts(top[0].points)}</div>` : ''}</div></div>`;
  }
  if (g) {
    const isPM = g.type === 'rotationPlusMinus';
    // Live standings: every point won so far counts (the provisional part is marked on the rows).
    const st = snap.roundComplete ? g.standings : g.liveStandings;
    const top = st.filter((s) => s.rank === 1);
    const started = st.some((s) => s.holesPlayed > 0);
    const val = (s) => (isPM ? fmtSigned(s.pm, 'E') : fmtPts(s.points));
    const lead = started
      ? top.length === 1 ? snap.teamById.get(top[0].teamId).name : `${top.map((s) => snap.teamById.get(s.teamId).name).join(' & ')}`
      : 'Nobody yet';
    const leadColor = started && top.length === 1 ? teamColor(app.myTeam(), top[0].teamId) : 'var(--hero-ink)';
    const mine = app.myTeam() ? st.find((s) => s.teamId === app.myTeam()) : null;
    const leadNames = started && top.length === 1 && !snap.settings.solo ? snap.teamById.get(top[0].teamId).playerIds.map((id) => snap.playerById.get(id).name).join(' + ') : '';
    const gap = mine && started && top.length === 1 && top[0].teamId !== mine.teamId
      ? `up ${isPM ? fmtSigned(top[0].pm - mine.pm, '') : fmtPts(top[0].points - mine.points)} on you`
      : mine && started && top.some((t) => t.teamId === mine.teamId) ? 'that’s you' : '';
    const you = [leadNames, gap].filter(Boolean).join(' · ')
      || (mine && started ? `You: ${mine.shared ? 'T-' : ''}${ordinal(mine.rank)} · ${val(mine)}${isPM ? '' : ' pts'}` : '');
    const anyProv = st.some((s) => (isPM ? s.provisionalPm : s.provisionalPoints));
    return `<div class="hero board-hero">
      <div class="lbl">Board · ${snap.roundComplete ? 'Final' : snap.officialThrough ? `Leader · official thru ${snap.officialHole}` : 'Leader'}${top.length > 1 && started ? ' · tied' : ''}</div>
      <div class="spread" style="align-items:flex-end">
        <div style="flex:1;min-width:0"><div class="leader-name" style="color:${leadColor}">${esc(lead)}</div>
        ${you ? `<div class="you">${esc(you)}</div>` : ''}</div>
        ${started ? `<div class="leader-pts">${esc(val(top[0]))}</div>` : ''}
      </div>
    </div>`;
  }
  const board = playerLeaderboard(snap, mode);
  const lead = board[0];
  return `<div class="hero board-hero">
    <div class="lbl">Board · Leader${lead?.thru ? ` · thru ${lead.thru}` : ''}</div>
    <div class="spread" style="align-items:flex-end"><div style="flex:1;min-width:0"><div class="leader-name">${lead?.thru ? esc(lead.name) : 'Nobody yet'}</div>
    ${app.myPlayer()?.thru ? `<div class="you">You: ${fmtToPar(mode === 'gross' ? app.myPlayer().grossToPar : app.myPlayer().netToPar)} thru ${app.myPlayer().thru}</div>` : ''}</div>
    ${lead?.thru ? `<div class="leader-pts">${fmtToPar(mode === 'gross' ? lead.grossToPar : lead.netToPar)}</div>` : ''}</div>
  </div>`;
}

/** The round is over: a big tappable card that opens the recap (keepsake images). */
function finalCard(app) {
  const snap = app.snapshot;
  const g = snap.game;
  let who, sub, jersey = '';
  if (g && g.sides) {
    const [a, b] = ['1', '2'].map((id) => g.sides.find((s) => s.sideId === id));
    const w = a.points > b.points ? a : b.points > a.points ? b : null;
    who = w ? w.name : `${a.name} & ${b.name}`;
    sub = `${w ? 'win the cup' : 'share the cup'} · ${fmtPts(a.points)}–${fmtPts(b.points)}`;
    if (w) jersey = sideColor(w.sideId);
  } else if (g && snap.settings.pairs && g.people) {
    // 2v2: people, not pairings (partners switch: most stretches won, 031 step 3).
    const top = g.people.filter((r) => r.rank === 1);
    if (top.some((r) => r.playerId === app.me)) jersey = 'var(--cart-you)';
    who = top.map((r) => snap.playerById.get(r.playerId).name).join(' & ');
    const by = snap.settings.dayBy === 'stretches' ? `${fmtPts(top[0].won)} set${top[0].won === 1 ? '' : 's'} · ${fmtPts(top[0].points)} pts` : `${fmtPts(top[0].points)} pts`;
    sub = `${top.length > 1 ? 'share the day' : 'win the day'} · ${by}`;
  } else if (g) {
    const isPM = g.type === 'rotationPlusMinus';
    const top = g.standings.filter((s) => s.rank === 1);
    if (top.length === 1) jersey = teamColor(app.myTeam(), top[0].teamId); // the winner's colors (green if it's you)
    who = top.map((s) => snap.teamById.get(s.teamId).name).join(' & ');
    const v = isPM ? fmtSigned(top[0].officialPm, 'E') : `${fmtPts(top[0].officialPoints)} pts`;
    const names = top.length === 1 && !snap.settings.solo ? snap.teamById.get(top[0].teamId).playerIds.map((id) => snap.playerById.get(id).name).join(' + ') : '';
    sub = [top.length > 1 ? 'share the day' : 'win the day', v, names].filter(Boolean).join(' · ');
  } else {
    const lead = playerLeaderboard(snap, snap.hasStrokes ? 'net' : 'gross')[0];
    who = lead?.name || 'Final';
    sub = lead ? `wins at ${fmtToPar(snap.hasStrokes ? lead.netToPar : lead.grossToPar)}` : '';
  }
  const locked = app.isFinal();
  // Organizer: finalize once everyone's checked their card. Everyone else: a note until then.
  const lock = locked
    ? ''
    : app.isOrganizer()
      ? `<button class="btn primary block" style="margin:0 0 14px" data-act="board-finalize">${icon('lock', 16)} Finalize round</button>`
      : '<p class="meta final-note">Scores can still be fixed until the organizer finalizes the round.</p>';
  return `<button class="final-card" data-act="recap-open"${jersey ? ` style="--jersey:${jersey}"` : ''}>
      <span class="fc-k">${icon('trophy', 15)} Final${locked ? ` · ${icon('lock', 13)} locked` : ''}</span>
      <span class="fc-w">${esc(who)}</span>
      <span class="fc-s">${esc(sub)}</span>
      <span class="fc-cta">Round recap &amp; scorecards ${icon('fwd', 15)}</span>
    </button>
    ${lock}
    ${app.event.crew_id ? `<button class="btn ghost block" style="margin:0 0 14px" data-act="go" data-v="#/season/${esc(app.event.crew_id)}">See season standings</button>` : ''}`;
}

/** "tees off 8:40", or "1st tee time" when the organizer didn't set clock times. */
function teeLine(snap, groupId) {
  const i = groupIndex(groupId);
  const c = teeClock(snap.settings, i);
  return c ? `tees off ${c}` : teeTimeName(snap.settings, i);
}

/** Who's joined: "7 of 8 joined" / "Waiting on Tyler" (or "Tyler, Sam and 2 more"). */
export function joinedLine(app) {
  const snap = app.snapshot;
  const missing = snap.players.filter((p) => !app.claimed.has(p.id));
  const n = snap.players.length;
  const head = missing.length ? `${n - missing.length} of ${n} joined` : `All ${n} joined`;
  const names = missing.map((p) => p.name);
  const sub = !missing.length ? 'Everyone has the round on their phone'
    : names.length <= 2 ? `Waiting on ${names.join(' and ')}` : `Waiting on ${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
  return { head, sub, all: !missing.length };
}

/** Board before anyone has a score (designspec §6b): the real structure with "–", not zeros. */
function waitingView(app) {
  const snap = app.snapshot;
  const mine = app.myTeam();
  const teams = (snap.roster.teams || []).length && !snap.settings.solo && !snap.settings.pairs ? snap.teams : null;
  const j = joinedLine(app);
  const rows = teams
    ? teams.map((t) => {
      const ps = t.playerIds.map((id) => snap.playerById.get(id));
      const me = t.id === mine;
      return `<div class="wait-row${me ? ' me' : ''}"><i class="jdot" style="--jersey:${teamColor(mine, t.id)}"></i>
        <span class="wr-main"><span class="wr-name">${esc(t.name)}${me ? ' <span class="you-tag">YOU</span>' : ''}</span>
        <span class="wr-sub">${esc(ps.map((p) => p.name).join(' + '))} · ${esc(teeLine(snap, ps[0]?.groupId))}</span></span>
        <span class="wr-v mono" aria-label="no points yet">–</span></div>`;
    }).join('')
    : snap.players.map((p) => `<div class="wait-row${p.id === app.me ? ' me' : ''}"><span class="wr-main"><span class="wr-name">${esc(p.name)}${p.id === app.me ? ' <span class="you-tag">YOU</span>' : ''}</span>
        <span class="wr-sub">${esc(teeLine(snap, p.groupId))}</span></span><span class="wr-v mono" aria-label="no score yet">–</span></div>`).join('');
  return `<div class="plain wait">
      <div class="ts-label wait-k">Before the first tee</div>
      <h1 class="ts-title wait-t">Waiting for the first scores</h1>
      <p class="wait-p">${teams ? 'Points show up here as soon as anyone enters hole 1. Every team starts at 0.' : 'Scores show up here as soon as anyone enters hole 1.'}</p>
      <div class="joined"><span class="j-text"><b>${esc(j.head)}</b><span>${esc(j.sub)}</span></span>
        <button class="btn" data-act="board-share">${icon('share', 18)} Send code</button></div>
      <div class="ts-label wait-k">${teams ? 'Teams' : 'Players'}</div>
      <div class="wait-list">${rows}</div>
    </div>`;
}

export default {
  hero: true,

  render(app) {
    const snap = app.snapshot;
    const g = snap.game;
    if (snap.game?.sides) {
      // Team Ryder Cup (015 §2): cup card, then rotations; Players stays the normal leaderboard.
      const view = app.ui.boardView === 'players' ? 'players' : 'teams';
      const segs = `<div class="segs board-segs">${seg('board-view', [['teams', 'Cup'], ['players', 'Players']], view)}</div>`;
      return ryderBoard(app, { segs, players: view === 'players' ? `<div class="list">${ryderPlayers(app)}</div>` : '' });
    }
    if (!snap.anyPosted && !app.isFinal()) return waitingView(app);
    // 031 §2.1: the Board follows who you play for (playFor, pure). Old shapes fall through to today's Board.
    const view031 = playFor(snap);
    if (view031 === 'betblitz') { const bb = bbBoard(app); if (bb) return bb; } // 040: money rows from the Even line
    if (view031 === 'skins') { const sk = skBoard(app); if (sk) return sk; } // 042: Bet Blitz's rows, skins under the name
    if (view031 !== 'legacy') {
      const final031 = snap.roundComplete ? finalCard(app)
        : app.isFinal() ? `<div class="final-note locked">${icon('lock', 14)} The organizer finalized the round · scores locked</div>` : '';
      const html = board031(app, view031, { final: final031 });
      if (html) return html;
    }
    const hasTeams = (snap.roster.teams || []).length > 0;
    const view = hasTeams ? app.ui.boardView : 'players';
    const mode = snap.hasStrokes ? app.ui.boardMode : 'gross';
    // Headlines are about the team race: they live on the Teams view so Players fits all 8 rows.
    // One at a time: the newest moment's headline. Two that landed on the same score
    // show together for a few seconds (app.ui.headlinePair), then it's back to one.
    const moment = view === 'teams' && !snap.roundComplete ? latestMoment(app.headlines) : []; // the final card says it once it's over
    const pair = app.ui.headlinePair;
    const two = pair && pair.until > Date.now() && moment.length > 1 && pair.id === moment[0].id;
    const recent = moment.slice(0, two ? 2 : 1);
    const headlines = recent.length
      ? `<div class="headlines compact">${recent.map((h) => `<button class="headline" data-act="board-headlines" style="--jersey:${headlineColor(app.myTeam(), h, app.me)}"><span class="spark">${icon('spark', 18)}</span><span class="h-text">${esc(h.text)}</span><span class="meta mono">${clock(h.at)}</span></button>`).join('')}</div>`
      : '';
    const segs = `<div class="segs board-segs">
      ${hasTeams ? seg('board-view', snap.settings.pairs ? [['teams', 'Points'], ['players', 'Strokes']] : g?.sides ? [['teams', 'Cup'], ['players', 'Players']] : [['teams', 'Teams'], ['players', 'Players']], view) : ''}
      ${snap.hasStrokes ? seg('board-mode', [['gross', 'Gross'], ['net', 'Net']], mode) : ''}</div>`;
    const rows = view === 'teams' ? (g ? teamRowsGame(app) : teamRowsStroke(app, mode)) : playerRows(app, mode);
    let foot = '';
    if (g && view === 'teams') {
      const prov = g.provisionalHoles;
      const isPMfoot = g.type === 'rotationPlusMinus';
      foot = snap.roundComplete
        ? 'Final'
        : g.type === 'splitPoint'
          ? '1 point a hole · a tie for low splits it'
          : g.sides
            ? `1 point a match, ½ each when halved${snap.officialThrough ? ` · official through hole ${snap.officialHole}` : ''}${prov.length ? ' · matches decided on holes only one foursome has played are provisional' : ''}`
          : snap.officialThrough
          ? `Official through hole ${snap.officialHole}${prov.length ? ` · ${prov.length > 1 ? 'holes' : 'hole'} ${prov.join(', ')} provisional (${isPMfoot ? 'lighter bar' : 'striped, past the line'})` : ''}`
          : `Points count now and go official once both foursomes finish hole ${holeAt(snap.settings, 1)}`;
    }
    // Finalized before every score was in: still say it's locked.
    const final = snap.roundComplete
      ? finalCard(app)
      : app.isFinal() ? `<div class="final-note locked">${icon('lock', 14)} The organizer finalized the round · scores locked</div>` : '';
    if (isRider(snap)) {
      // 018 §5: the ranked carts in one card (official solid / provisional hatched bars kept), headlines,
      // Teams / Players, then the 015 rotation strips with match rows (tap → the read-only match sheet).
      const prov = g.provisionalHoles;
      const head = `<div class="ry-rank-k"><span class="lbl">${snap.roundComplete ? 'FINAL' : snap.officialThrough ? `OFFICIAL THRU ${snap.officialHole}` : 'NOTHING OFFICIAL YET'}</span>${!snap.roundComplete && prov.length ? `<span class="lbl">${prov.length > 1 ? 'HOLES' : 'HOLE'} ${prov.join(', ')} PROVISIONAL</span>` : ''}</div>`;
      const v = app.ui.boardView === 'players' ? 'players' : 'teams';
      const rsegs = `<div class="segs board-segs">${seg('board-view', [['teams', 'Teams'], ['players', 'Players']], v)}</div>`;
      return `<div class="plain ry-board rider-board">
          ${v === 'teams' ? `<div class="ry-cup rider-rank board-hero">${head}<div class="list">${teamRowsGame(app)}</div></div>` : ''}
          ${final}${headlines}${rsegs}
          ${v === 'players' ? `<div class="list">${ryderPlayers(app)}</div>` : rotationStrips(app, riderState(snap, app.myTeam()))}
        </div>`;
    }
    return `${hero(app, mode)}
      <div class="sheet">
        ${final}${headlines}${segs}
        <div class="list">${rows}</div>
        ${g && view === 'teams' && g.type !== 'splitPoint' && !g.sides && !snap.roundComplete && g.provisionalHoles.length && g.type !== 'rotationPlusMinus'
          ? '<div class="board-legend"><span class="lg solid"></span>Official<span class="lg hatch"></span>Provisional: rotation still in play</div>' : ''}
        ${foot ? `<div class="board-foot">${esc(foot)}</div>` : ''}
      </div>`;
  },

  mount(root, app) {
    const chip = root.querySelector('[data-prov]');
    if (chip) app.coach('prov2', chip, 'These points already count. They’re provisional until the other foursome plays these holes.');
    // 031 §2.5: the first visit, one tip on a name (the round card opens from it).
    const name = root.querySelector('.p31 [data-act="board-player"], .ry-prow[data-act="board-player"]');
    if (!chip && name && !document.querySelector('.coach')) app.coach('board1', name, 'Tap a name to see their round.');
  },

  actions: {
    'board-view': (el, ev, app) => {
      app.ui.boardView = el.dataset.v;
      app.render();
    },
    'board-mode': (el, ev, app) => {
      app.ui.boardMode = el.dataset.v;
      app.render();
    },
    'board-player': (el, ev, app) => app.openSheet('player', { pid: el.dataset.v }),
    'board-team': (el, ev, app) => app.openSheet('team', { teamId: el.dataset.v }),
    'board-match': (el, ev, app) => {
      app.ui.ryderOpen = el.dataset.v;
      app.go(app.tabHash('matches'));
    },
    ...ryderActions,
    'recap-open': (el, ev, app) => app.openRecap(),
    'board-finalize': (el, ev, app) => app.confirmFinalize(true),
    'board-headlines': (el, ev, app) => app.openSheet('headlines', {}),
    'board-share': (el, ev, app) => app.copyLink(),
  },
};
