// check041.mjs — 041 Auto handicap in the browser against the mock: one person with two finished rounds at Twin
// Creeks → Setup's handicap sheet shows "Auto · N" + "Rough: only 2 rounds so far", a tap fills the box, the Hcp
// header's Auto fills the blanks. Run: node tests/check041.mjs (PW_CHROMIUM=/opt/pw-browsers/chromium here).

import { chromium } from 'playwright';
import { createBackend, attach, serve } from './mock-supabase.mjs';
import { COURSES } from '../js/courses.js';

const srv = await serve();
const be = createBackend();
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
let failed = 0;
const results = [];
const ok = (c, m) => { results.push(`${c ? 'ok  ' : 'FAIL'}  ${m}`); if (!c) failed++; };
const errors = [];

// two finished rounds for person P (Twin Creeks, gross 90 and 95)
const P = '11111111-2222-4333-8444-555555555555';
const tc = COURSES.find((c) => c.id === 'twin-creeks-allen-tx');
const blue = (tc.tees || []).find((t) => t.name === 'Blue') || tc.tees?.[0] || null;
for (const [k, day, extra] of [[1, '2026-10-01', [1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]], [2, '2026-10-08', [2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0]]]) {
  const id = `00000000-0000-4000-8000-00000000010${k}`;
  be.tables.events.push({ id, code: `PAST${k}`, name: 'Past', played_on: day, created_at: `${day}T15:00:00Z`, finalized_at: `${day}T20:00:00Z`,
    course: { ...tc, tee: blue }, roster: { players: [{ id: 'p1', personId: P, name: 'Sam', firstName: 'Sam', lastName: 'Hill' }], teams: [], groups: [{ id: 'g1' }] }, settings: {}, crew_id: null });
  tc.par.forEach((par, i) => be.tables.scores.push({ event_id: id, player_id: 'p1', hole: i + 1, strokes: par + 1 + extra[i], updated_by: 'Sam', updated_at: `${day}T16:00:00Z` }));
}

const ctx = await browser.newContext({ viewport: { width: 393, height: 659 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await attach(ctx, be, srv.origin);
await ctx.addInitScript(() => { localStorage.setItem('glb.device', JSON.stringify('00000000-0000-4000-8000-000000000777')); for (const k of ['tile5', 'prov2', 'oppcart3', 'pad1', 'pad3', 'quiet1', 'matches1', 'board1']) localStorage.setItem(`glb.coach.${k}`, 'true'); });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message));
page.setDefaultTimeout(8000);
await page.goto(`${srv.origin}/#/setup`);
await page.waitForTimeout(800);
await page.tap('[data-act="setup-mine"][data-v="twin-creeks-allen-tx"]');
await page.waitForTimeout(200);
await page.tap('[data-act="setup-go"][data-v="players"]').catch(() => {});
for (const n of ['Jo Fox', 'Pat Jones']) { await page.fill('#new-player', n); await page.press('#new-player', 'Enter'); await page.waitForTimeout(300); if (process.env.DBG) console.log('AFTER', n, (await page.evaluate(() => document.getElementById('content').innerText)).slice(0, 400)); }
await page.evaluate((P) => { document.activeElement?.blur(); const a = window.__glb; a.setup.players[0].personId = P; a.render(); }, P);
await page.waitForTimeout(1200);
ok(!!(await page.waitForSelector('[data-act="setup-hcp-auto-all"]', { timeout: 4000 }).catch(() => null)), 'the Hcp header shows Auto (Sam is blank and has a number ready)');
await page.tap('[data-act="setup-hcp"][data-i="0"]');
await page.waitForTimeout(500);
let t = await page.evaluate(() => document.getElementById('sheet')?.innerText.replace(/\s+/g, ' ') || '');
const exp = await page.evaluate(async () => {
  const { strokesFor } = await import('./js/handicap.js');
  const a = window.__glb.ui.autoHcp; return Object.values(a).map((x) => x.index);
});
ok(/Auto · \d+/.test(t) && /Rough: only 2 rounds so far/.test(t), `the sheet: ${t.match(/Auto[^R]*Rough[^.]*far/)?.[0]} (index ${exp})`);
if (process.env.SHOTS) await page.screenshot({ path: 'tests/screenshots/041-sheet.png' });
await page.tap('#sheet [data-act="hcp-auto"]');
await page.waitForTimeout(300);
const s0 = await page.evaluate(() => window.__glb.setup.players[0].strokes);
ok(/^\d+$/.test(String(s0)) && t.includes(`Auto · ${s0}`), `a tap fills the box (${s0})`);
ok(!!(await page.$('#sheet [data-act="hcp-auto"] svg')), 'the button shows a check while the number matches');
const pat = await page.evaluate(() => window.__glb.setup.players[1].strokes);
ok(pat === '' || pat == null, 'Pat (a guest, no personId) is untouched');
await page.tap('#sheet [data-act="hcp-done"]');
await page.waitForTimeout(300);
await page.tap('[data-act="setup-hcp"][data-i="1"]');
await page.waitForTimeout(300);
ok(/No finished rounds yet/.test(await page.evaluate(() => document.getElementById('sheet').innerText)) && !!(await page.$('#sheet [data-act="hcp-auto"][disabled]')), 'Pat (no finished round): Auto is off and says so');
await page.tap('#sheet [data-act="hcp-done"]');
// header Auto: blank Sam again, then fill
await page.evaluate(() => { const a = window.__glb; a.setup.players[0].strokes = ''; a.render(); });
await page.waitForTimeout(300);
await page.tap('[data-act="setup-hcp-auto-all"]');
await page.waitForTimeout(400);
ok(String(await page.evaluate(() => window.__glb.setup.players[0].strokes)) === String(s0), 'Auto in the Hcp header fills Sam’s blank');
ok(await page.evaluate(() => !!JSON.parse(localStorage.getItem('glb.hcpx') || '{}')['11111111-2222-4333-8444-555555555555']), 'cached in glb.hcpx');
// Host → Handicaps on the saved round: Jo blank → "Auto 22" + Fill the blanks; the player sheet's Auto button
await page.evaluate(() => { const a = window.__glb; a.setup.players[0].strokes = ''; a.render(); });
await page.tap('[data-act="setup-go"][data-v="game"]');
await page.waitForTimeout(250);
await page.tap('[data-act="setup-game"][data-v="scorecard"]').catch(() => {});
await page.tap('.nr-cta[data-v="tee"]').catch(() => {});
await page.waitForTimeout(250);
await page.tap('[data-act="setup-save"]');
await page.waitForTimeout(1800);
const ev = be.tables.events[be.tables.events.length - 1];
ok(ev.roster.players[0].personId === P && ev.roster.players[0].strokes == null, `saved a round with Jo blank (${ev.code})`);
if (ev.settings.lobby) { ev.settings.lobby.openedEarly = false; ev.settings.lobby.opensAt = new Date(Date.now() + 86400000).toISOString(); } // not open yet: Host shows the lobby editor
await page.goto(`${srv.origin}/#/e/${ev.code}/host`);
await page.waitForTimeout(1500);
await page.evaluate(() => window.__glb.openSheet('lobby-hcp', { pid: 'p1' })); // Host → a player → Handicap (the Ryder lobby's sheet)
await page.waitForTimeout(1200);
let h = await page.evaluate(() => document.getElementById('sheet')?.innerText.replace(/\s+/g, ' ') || '');
if (process.env.SHOTS) await page.screenshot({ path: 'tests/screenshots/041-host.png' });
ok(h.includes(`Auto · ${s0}`) && /Rough: only 2 rounds so far/.test(h), `Host's player sheet: Auto · ${s0} under the input (${h.slice(0, 120)})`);
await page.tap('#sheet [data-act="lh-hcp-auto"]');
ok(String(await page.inputValue('#lh-hcp-n')) === String(s0), 'a tap types it into the input (Save as today)');
ok(!errors.length, `no page errors${errors.length ? `: ${errors.join(' / ')}` : ''}`);
console.log(results.join('\n'));
console.log(`\n${results.length - failed} / ${results.length} passed`);
await browser.close();
srv.close?.();
process.exit(failed ? 1 : 0);
