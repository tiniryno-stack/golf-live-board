// smoke040.mjs — 040 Bet Blitz end to end against the mock, at iPhone 15/16 size, on two phones:
// Setup (the game, buy-in, the handicap gate, the saved settings) → Andrew + Sean in the round → the warm-up with
// hole 2's bet card → a bet hidden from the other phone until the lines close → last call → the turn (bets in,
// what it paid) → a late bet refused → the Board (money adds up to zero) → Matches.
// Run: npm run test:smoke040 (PW_CHROMIUM=/opt/pw-browsers/chromium here).

import { chromium } from 'playwright';
import { createBackend, attach, serve } from './mock-supabase.mjs';
import { fromSnap } from '../js/betblitz.js';

const srv = await serve();
const be = createBackend();
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
let failed = 0;
const results = [];
const ok = (c, m) => { results.push(`${c ? 'ok  ' : 'FAIL'}  ${m}`); if (!c) failed++; };
const COACH = ['tile5', 'prov2', 'oppcart3', 'pad1', 'pad3', 'quiet1', 'matches1', 'board1'];
let devN = 0;
const errors = [];

async function phone(label, { code = null, pid = null } = {}) {
  const dev = `00000000-0000-4000-8000-${String(++devN).padStart(12, '0')}`;
  const ctx = await browser.newContext({ viewport: { width: 393, height: 659 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await attach(ctx, be, srv.origin);
  await ctx.addInitScript(([dev, code, pid, coach]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('glb.device', JSON.stringify(dev));
    for (const k of coach) localStorage.setItem(`glb.coach.${k}`, 'true');
    if (code) { localStorage.setItem(`glb.brief.${code}`, 'true'); localStorage.setItem(`glb.who.${code}`, 'true'); }
    if (code && pid) { localStorage.setItem(`glb.me.${code}`, JSON.stringify(pid)); localStorage.setItem(`glb.seen.${code}.open`, 'true'); }
  }, [dev, code, pid, COACH]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
  return { page, dev, label };
}
const text = (ph) => ph.page.evaluate(() => document.getElementById('content').innerText.replace(/\s+/g, ' ').trim());
const g = (ph, fn, arg) => ph.page.evaluate(fn, arg);
const open = async (ph, hash) => { await ph.page.goto(`${srv.origin}/${hash}`); await ph.page.waitForSelector('#loader', { state: 'hidden', timeout: 8000 }).catch(() => {}); await ph.page.waitForTimeout(600); };
const refetch = async (ph) => { await g(ph, () => window.__glb.refetch()); await ph.page.waitForTimeout(900); };

// ───────────────────────────────────────────── 1 · Setup
const S = await phone('Organizer');
await S.page.goto(`${srv.origin}/#/setup`);
await S.page.waitForTimeout(800);
await S.page.tap('[data-act="setup-mine"][data-v="twin-creeks-allen-tx"]');
await S.page.waitForTimeout(200);
await S.page.tap('[data-act="setup-go"][data-v="players"]').catch(() => {});
for (const n of ['Andrew Duong', 'Sean Baker', 'Mike Ray', 'Chuck Wells']) {
  await S.page.fill('#new-player', n);
  await S.page.press('#new-player', 'Enter');
  await S.page.waitForTimeout(150);
}
// handicaps for three of them (the + stepper), Chuck left blank
for (const [i, n] of [[0, 2], [1, 4], [2, 6]]) {
  await S.page.tap(`[data-act="setup-hcp"][data-i="${i}"]`);
  await S.page.waitForTimeout(150);
  for (let k = 0; k < n; k++) await S.page.tap('#sheet [data-act="hcp-step"][data-d="1"]');
  await S.page.tap('#sheet [data-act="hcp-done"]');
  await S.page.waitForTimeout(150);
}
await S.page.tap('[data-act="setup-go"][data-v="game"]');
await S.page.waitForTimeout(200);
ok(!!(await S.page.$('[data-act="setup-game"][data-v="betblitz"]')), 'Setup with 4: Bet Blitz is a game choice');
await S.page.tap('[data-act="setup-game"][data-v="betblitz"]');
await S.page.waitForTimeout(250);
let t = await text(S);
ok(/Buy-in/i.test(t) && /\$1 matchups and \$1 bets/.test(t) && /Chuck has no handicap/i.test(t) && /Add Chuck’s handicap first/i.test(await S.page.textContent('.nr-cta')),
  `picked, it grows: buy-in, bets, the handicap warning, the button says what to fix (${t.slice(380, 520)})`);
await S.page.tap('[data-act="setup-bb"][data-k="buyIn"][data-v="50"]');
await S.page.waitForTimeout(150);
ok(/\$2\.50 matchups and \$2\.50 bets/.test(await text(S)), '$50 buy-in → $2.50 stakes');
await S.page.tap('[data-act="setup-bb"][data-k="buyIn"][data-v="20"]');
await S.page.tap('.nr-cta[data-v="players"]');
await S.page.waitForTimeout(200);
await S.page.tap('[data-act="setup-hcp"][data-i="3"]');
await S.page.waitForTimeout(150);
for (let k = 0; k < 9; k++) await S.page.tap('#sheet [data-act="hcp-step"][data-d="1"]');
await S.page.tap('#sheet [data-act="hcp-done"]');
await S.page.tap('[data-act="setup-go"][data-v="game"]');
await S.page.waitForTimeout(200);
await S.page.tap('.nr-cta[data-v="tee"]');
await S.page.waitForTimeout(200);
t = await text(S);
ok(/Bet Blitz/i.test(t), `Tee times step names the game (${t.slice(0, 120)})`);
await S.page.tap('[data-act="setup-save"]');
await S.page.waitForTimeout(1500);
const ev = be.tables.events[be.tables.events.length - 1];
ok(!!ev?.settings?.betblitz && ev.settings.betblitz.buyIn === 20 && ev.settings.betblitz.betsShown === 'before' && ev.settings.handicapMode === 'offLow' && ev.settings.game === 'none',
  `the round saves settings.betblitz ${JSON.stringify(ev?.settings?.betblitz)} (off the low man, no team game)`);
ok(ev?.roster.players.length === 4 && ev.roster.players.every((p) => p.groupId === 'g1' && p.strokes != null), 'four players, one group, every handicap set');
const code = ev.code;
if (ev.settings.lobby) { ev.settings.lobby.openedEarly = true; ev.settings.lobby.stage = 'ready'; ev.settings.lobby.opensAt = new Date(Date.now() - 60000).toISOString(); }

// ───────────────────────────────────────────── 2 · two phones in the round + two backend "phones"
const A = await phone('Andrew', { code, pid: 'p1' });
const B = await phone('Sean', { code, pid: 'p2' });
be.tables.claims.push({ event_id: ev.id, player_id: 'p1', device_id: A.dev }, { event_id: ev.id, player_id: 'p2', device_id: B.dev });
const DM = '00000000-0000-4000-8000-000000000903', DC = '00000000-0000-4000-8000-000000000904';
be.tables.claims.push({ event_id: ev.id, player_id: 'p3', device_id: DM }, { event_id: ev.id, player_id: 'p4', device_id: DC });
const post = (dev, pid, hole, v) => be.rpc.upsert_score({ p_code: code, p_device_id: dev, p_player_id: pid, p_hole: hole, p_strokes: v });
const act = (dev, pid, hole, kind, on = null) => be.rpc.bb_act({ p_code: code, p_device_id: dev, p_player_id: pid, p_hole: hole, p_kind: kind, p_on: on });
await open(A, `#/e/${code}/enter`);
await open(B, `#/e/${code}/enter`);
t = await text(A);
ok(/Warm-up · nothing counts/.test(t) && /hole 2: you v Sean/.test(t), `hole 1 is the warm-up (${t.match(/Warm-up[^|]*Sean/)?.[0]})`);
ok(!!(await A.page.$('.bb-next [data-act="bb-bet"][data-v="p3"]')) && !!(await A.page.$('.bb-next [data-act="bb-bet"][data-v="p4"]')) && !(await A.page.$('.ce-next')),
  'hole 2’s bet card takes Next hole’s spot: Mike or Chuck (the matchup you’re not in)');
ok(!(await A.page.$('.bb-next [data-v="p2"]')), 'you can’t bet on your own matchup');

// Sean bets on Mike from his phone; Andrew's phone can't see it yet
await B.page.tap('.bb-next [data-act="bb-bet"][data-v="p3"]');
await B.page.waitForTimeout(800);
ok(be.tables.bet_acts.some((a) => a.player_id === 'p2' && a.hole === 2 && a.on_player === 'p3'), 'Sean’s bet reached the server');
ok(/Hole 2 bet: \$1 on Mike to win/.test(await text(B)) && !!(await B.page.$('.ce-next')), 'Sean’s phone: the status line + Change, Next hole is back');
await refetch(A);
const seen = await g(A, () => window.__glb.bb().pos[2].bets.p2);
ok(!seen, 'Andrew’s phone can’t see Sean’s bet before the lines close');

// hole 1 scored: Andrew enters his own score on the calm Enter, the rest come from their phones
const par1 = await g(A, () => window.__glb.snapshot.holes[0].par);
await A.page.tap(`.ce-cards .ce-pad[data-act="ce-pick"][data-pid="p1"][data-v="${par1}"]`);
await A.page.waitForTimeout(900);
post(B.dev, 'p2', 1, par1 + 1); post(DM, 'p3', 1, par1 + 1); post(DC, 'p4', 1, par1 + 2);
await refetch(A);
t = await text(A);
ok(/last call 0:\d\d/.test(t), `the hole’s last score landed and Andrew hasn’t bet: last call (${t.match(/last call 0:\d\d/)?.[0]})`);
await A.page.tap('.bb-next [data-act="bb-bet"][data-v="p4"]');
await A.page.waitForTimeout(700);
act(DM, 'p3', 2, 'bet', 'p1'); act(DC, 'p4', 2, 'pass');
await refetch(A);
const P2 = await g(A, () => { const P = window.__glb.bb().pos[2]; return { bets: P.bets, line: P.line }; });
ok(P2.bets.p2?.on === 'p3' && P2.bets.p3?.on === 'p1' && P2.bets.p4 === 'pass' && P2.bets.p1?.on === 'p4', `all four decided → the lines close and every bet shows (${JSON.stringify(P2.bets)})`);
// Next hole → the turn: the warm-up paid nothing, so it opens on "the bets are in"
await A.page.tap('.ce-next');
await A.page.waitForTimeout(1200);
t = await g(A, () => document.getElementById('bb-turn')?.innerText.replace(/\s+/g, ' ') || '');
ok(/the bets are in/i.test(t) && /You play Sean\./.test(t), `the turn: ${t.slice(0, 60)}…`);
await A.page.mouse.click(200, 300);
await A.page.waitForTimeout(600);
t = await g(A, () => document.getElementById('bb-turn')?.innerText.replace(/\s+/g, ' ') || '');
ok(/what’s riding on it/i.test(t) && /Best case/i.test(t) && /Worst case/i.test(t), 'tap → page 3: what’s riding on it, best / worst case');
await A.page.tap('[data-bbt]');
await A.page.waitForTimeout(700);
ok(!(await A.page.$('#bb-turn')) && (await g(A, () => window.__glb.ui.hole)) === 2, 'Play hole 2 closes it, Enter is on hole 2');
t = await text(A);
ok(/[+−]\d+ vs Sean · win \S+ · risk \S+/.test(t), `the match line: line vs Sean · win · risk (${t.match(/[+−]\d+ vs Sean[^A-Z]*/)?.[0]})`);
ok(!!(await A.page.$('.pgrp-l .bb-mc')), 'a bettor chip on a card label (Mike backed Andrew)');

// hole 2: everyone scores; Andrew wins his matchup
const par2 = await g(A, () => window.__glb.snapshot.holes[1].par);
await A.page.tap(`.ce-cards .ce-pad[data-act="ce-pick"][data-pid="p1"][data-v="${par2 - 1}"]`);
await A.page.waitForTimeout(800);
post(B.dev, 'p2', 2, par2 + 2); post(DM, 'p3', 2, par2); post(DC, 'p4', 2, par2 + 1);
await refetch(A);
await A.page.tap('.bb-next [data-act="bb-pass"]').catch(() => {});
await A.page.waitForTimeout(500);
await A.page.tap('.ce-next');
await A.page.waitForTimeout(1500);
t = await g(A, () => document.getElementById('bb-turn')?.innerText.replace(/\s+/g, ' ') || '');
const mine2 = await g(A, () => window.__glb.bb().pos[2].delta.p1);
ok(/what it paid/i.test(t) && /You beat Sean\./.test(t), `what it paid: ${t.slice(0, 70)}…`);
await A.page.waitForTimeout(3800);
const big = await g(A, () => document.querySelector('#bb-turn .bb-big')?.textContent || '');
const fmt = (x) => { const a = Math.abs(x); return a < 0.005 ? '$0' : a < 1 ? `${Math.round(a * 100)}c` : `$${Math.abs(a - Math.round(a)) < 0.001 ? Math.round(a) : a.toFixed(2)}`; };
ok(big.endsWith(fmt(mine2)), `the total counts up to what moved (${big}, engine ${mine2})`);
await A.page.tap('[data-bbt]');
await A.page.waitForTimeout(500);

// a late bet: hole 3's lines closed 45 s after hole 2's last score
be.clock = Date.now() + 60000;
await refetch(B);
await g(B, () => { const a = window.__glb; a.bbAct(3, 'bet', 'p4'); });
await B.page.waitForTimeout(1500);
ok(!be.tables.bet_acts.some((a) => a.player_id === 'p2' && a.hole === 3), 'a bet after the lines closed is refused by the server');
ok(/no bet/i.test(await g(B, () => document.body.innerText)), 'and the phone says “no bet”');
be.clock = null;

// ───────────────────────────────────────────── 3 · Board + Matches
await open(B, `#/e/${code}/board`);
t = await text(B);
const R = await g(B, () => { const R = window.__glb.bb(); return { res: R.result, thru: R.thru }; });
const sum = Object.values(R.res).reduce((a, b) => a + b, 0);
ok(/Board · thru 2/i.test(t) && /Even/i.test(t) && /If it ended now/i.test(t), `Board: thru 2, rows from the Even line, if it ended now (${t.slice(0, 90)}…)`);
ok(Math.abs(sum) < 0.005, `the four results add up to zero (${JSON.stringify(R.res)})`);
ok((await B.page.$$('.bb-hb')).length === 4 && !!(await B.page.$('.bb-hb.me')), 'one row per player, Sean’s own row marked');
await open(A, `#/e/${code}/matches`);
t = await text(A);
ok(/Matches · your matchups/i.test(t) && (await A.page.$$('.bb-sc9')).length === 2 && !!(await A.page.$('.bb-scc.w')), 'Matches: front + back scorecard, hole 2 a W');

// the engine on the server's data agrees with the phone
const snapA = await g(A, () => window.__glb.bb().stack);
ok(Object.values(snapA).reduce((a, b) => a + b, 0).toFixed(2) === '80.00', `stacks still add to $80 (${JSON.stringify(snapA)})`);
ok(!errors.length, `no page errors${errors.length ? `: ${errors.join(' / ')}` : ''}`);
void fromSnap;

console.log(results.join('\n'));
console.log(`\n${results.length - failed} / ${results.length} passed`);
await browser.close();
srv.close?.();
process.exit(failed ? 1 : 0);
