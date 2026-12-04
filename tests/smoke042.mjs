// smoke042.mjs — 042 Skins end to end against the mock, at iPhone 15/16 size, on two phones: Setup (the game, the
// stake, the saved settings) → hole 1 tied (carries, the turn) → hole 2 won (the result line, the turn) → Board → Matches.
// Run: npm run test:smoke042 (PW_CHROMIUM=/opt/pw-browsers/chromium here).

import { chromium } from 'playwright';
import { createBackend, attach, serve } from './mock-supabase.mjs';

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
const shot = async (ph, name) => { if (process.env.SHOTS) await ph.page.screenshot({ path: `tests/screenshots/042-${name}.png` }); };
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
await S.page.tap('[data-act="setup-go"][data-v="game"]');
await S.page.waitForTimeout(200);
ok(!!(await S.page.$('[data-act="setup-game"][data-v="skins"]')), 'Setup with 4: Skins is a game choice');
await S.page.tap('[data-act="setup-game"][data-v="skins"]');
await S.page.waitForTimeout(250);
let t = await text(S);
ok(/Each hole/i.test(t) && /Four of you: every hole is worth \$4\. Most you can lose: \$18\./.test(t) && !/off the low man/.test(t),
  `picked, it grows: the stake + the hint; no Net / Gross without handicaps (${t.slice(300, 480)})`);
ok(/Next: tee times/i.test(await S.page.textContent('.nr-cta')), 'no handicap gate: the button goes to tee times');
await shot(S, 'setup');
await S.page.tap('[data-act="setup-sk"][data-k="stake"][data-v="2"]');
await S.page.waitForTimeout(150);
ok(/every hole is worth \$8\. Most you can lose: \$36\./.test(await text(S)), '$2 → $8 a hole, $36 at most');
await S.page.tap('[data-act="setup-sk"][data-k="stake"][data-v="1"]');
await S.page.waitForTimeout(150);
await S.page.tap('.nr-cta[data-v="tee"]');
await S.page.waitForTimeout(200);
t = await text(S);
ok(/Skins/i.test(t), `Tee times step names the game (${t.slice(0, 120)})`);
await S.page.tap('[data-act="setup-save"]');
await S.page.waitForTimeout(1500);
const ev = be.tables.events[be.tables.events.length - 1];
ok(ev?.settings?.skins?.stake === 1 && ev.settings.skins.net === true && ev.settings.game === 'none' && !ev.settings.betblitz && ev.settings.handicapMode === 'offLow',
  `the round saves settings.skins ${JSON.stringify(ev?.settings?.skins)} (no team game, no betblitz)`);
const code = ev.code;
if (ev.settings.lobby) { ev.settings.lobby.openedEarly = true; ev.settings.lobby.stage = 'ready'; ev.settings.lobby.opensAt = new Date(Date.now() - 60000).toISOString(); }

// ───────────────────────────────────────────── 2 · two phones in the round + two backend "phones"
const A = await phone('Andrew', { code, pid: 'p1' });
const B = await phone('Sean', { code, pid: 'p2' });
be.tables.claims.push({ event_id: ev.id, player_id: 'p1', device_id: A.dev }, { event_id: ev.id, player_id: 'p2', device_id: B.dev });
const DM = '00000000-0000-4000-8000-000000000903', DC = '00000000-0000-4000-8000-000000000904';
be.tables.claims.push({ event_id: ev.id, player_id: 'p3', device_id: DM }, { event_id: ev.id, player_id: 'p4', device_id: DC });
const post = (dev, pid, hole, v) => be.rpc.upsert_score({ p_code: code, p_device_id: dev, p_player_id: pid, p_hole: hole, p_strokes: v });
await open(A, `#/e/${code}/enter`);
await open(B, `#/e/${code}/enter`);
t = await text(A);
ok(/Skin \$4/.test(t) && !!(await A.page.$('.ce-match .sk-pot')), `hole 1's match line: the pot stack + Skin $4 (${t.match(/Skin \$\d+[^A-Z]*/)?.[0]})`);
ok(!(await A.page.$('.bb-next')), 'no bet card: Next hole is where it always is');

// hole 1: Andrew and Sean tie for low → carries
const par1 = await g(A, () => window.__glb.snapshot.holes[0].par);
await A.page.tap(`.ce-cards .ce-pad[data-act="ce-pick"][data-pid="p1"][data-v="${par1}"]`);
await A.page.waitForTimeout(900);
post(B.dev, 'p2', 1, par1); post(DM, 'p3', 1, par1 + 1); post(DC, 'p4', 1, par1 + 2);
await refetch(A);
t = await text(A);
await shot(A, 'enter-tied');
ok(/Tied · carries to hole 2/.test(t), `the last score lands: Tied · carries to hole 2 (${t.match(/Tied[^A-Z]*/)?.[0]})`);
await A.page.tap('.ce-next');
await A.page.waitForTimeout(1200);
t = await g(A, () => document.getElementById('sk-turn')?.innerText.replace(/\s+/g, ' ') || '');
ok(/no skin/i.test(t) && /It carries\./.test(t) && /You and Sean both made/.test(t) && /Hole 2 is worth/i.test(t), `the turn, carries: ${t.slice(0, 110)}…`);
await A.page.waitForTimeout(5200);
await shot(A, 'turn-carries');
const bigC = await g(A, () => document.querySelector('#sk-turn .bb-big')?.textContent || '');
ok(bigC === '$8', `the number counts $4 → $8 (${bigC})`);
ok(/Win it\s*\+\$6/i.test(await g(A, () => document.getElementById('sk-turn').innerText)), 'next hole’s stakes: Win it +$6 · Lose it −$2');
await A.page.tap('[data-skt]');
await A.page.waitForTimeout(700);
ok(!(await A.page.$('#sk-turn')) && (await g(A, () => window.__glb.ui.hole)) === 2, 'Play hole 2 closes it, Enter is on hole 2');
t = await text(A);
await shot(A, 'enter-skin');
ok(/Skin \$8 · 1 carry/.test(t) && (await A.page.$$('.ce-match .sk-pot i')).length === 2, 'hole 2: Skin $8 · 1 carry, two coins in the stack');

// hole 2: Andrew wins alone
const par2 = await g(A, () => window.__glb.snapshot.holes[1].par);
await A.page.tap(`.ce-cards .ce-pad[data-act="ce-pick"][data-pid="p1"][data-v="${par2 - 1}"]`);
await A.page.waitForTimeout(800);
post(B.dev, 'p2', 2, par2 + 1); post(DM, 'p3', 2, par2); post(DC, 'p4', 2, par2 + 1);
await refetch(A);
t = await text(A);
ok(/Yours · \+\$6/.test(t) && !!(await A.page.$('.ce-match .sk-y')), `Andrew's phone: Yours · +$6 in green (${t.match(/Yours[^A-Z]*/)?.[0]})`);
await refetch(B);
await B.page.tap('[data-act="hole-current"]').catch(() => {});
await B.page.waitForTimeout(300);
await B.page.tap('[data-act="hole-prev"]');
await B.page.waitForTimeout(500);
t = await text(B);
ok(/Andrew takes it · \$8/.test(t) && /· skin/.test(t), `Sean’s phone: Andrew takes it · $8, "· skin" after Andrew in the quiet row (${t.slice(0, 200)})`);
await A.page.tap('.ce-next');
await A.page.waitForTimeout(1200);
t = await g(A, () => document.getElementById('sk-turn')?.innerText.replace(/\s+/g, ' ') || '');
ok(/Hole 2 · skin · 2 holes/i.test(t) && /You won the skin\./.test(t) && /beat everyone/.test(t), `the turn, won: ${t.slice(0, 90)}…`);
await A.page.waitForTimeout(4800);
await shot(A, 'turn-won');
const big = await g(A, () => document.querySelector('#sk-turn .bb-big')?.textContent || '');
ok(big === '+$6', `your money counts up as the coins land (${big})`);
await A.page.tap('[data-skt]');
await A.page.waitForTimeout(500);

// ───────────────────────────────────────────── 3 · Board + Matches
await open(B, `#/e/${code}/board`);
t = await text(B);
await shot(B, 'board');
const R = await g(B, () => { const R = window.__glb.sk(); return { res: R.result, thru: R.thru, skins: R.skins }; });
const sum = Object.values(R.res).reduce((a, b) => a + b, 0);
ok(/Board · thru 2/i.test(t) && /Even/i.test(t) && /If it ended now/i.test(t) && /2 skins/.test(t) && /Hole 3/i.test(t), `Board: thru 2, rows, 2 skins, what's riding, if it ended now (${t.slice(0, 120)}…)`);
ok(Math.abs(sum) < 0.005 && R.res.p1 === 6 && R.res.p2 === -2, `the money adds up to zero, Andrew +$6, Sean −$2 (${JSON.stringify(R.res)})`);
ok((await B.page.$$('.bb-hb')).length === 4 && !!(await B.page.$('.bb-hb.me')), 'one row per player, Sean’s own row marked');
await open(A, `#/e/${code}/matches`);
t = await text(A);
ok(/Matches · skins/i.test(t) && (await A.page.$$('.bb-sc9')).length === 2 && !!(await A.page.$('.bb-scc.w')) && !!(await A.page.$('.bb-scc.sk-c')), 'Matches: front + back scorecard, a carry (›) then Andrew’s win');
await A.page.tap('[data-act="sk-hole"][data-v="2"]');
await A.page.waitForTimeout(400);
await shot(A, 'matches');
ok((await A.page.$$('.bb-hcard .bb-cn.in')).length === 3, 'a played hole grows: three coins in for Andrew');
// ───────────────────────────────────────────── 4 · holes that don't count (Dec 4: a warm-up, taken out afterwards)
await open(S, `#/e/${code}/host`);
await S.page.waitForTimeout(400);
ok(!!(await S.page.$('[data-act="host-sk-off"][data-v="1"]')) && /Holes that don’t count/.test(await text(S)), 'Host → Rules: Skins + the holes that don’t count');
await S.page.tap('[data-act="host-sk-off"][data-v="1"]');
await S.page.tap('[data-act="host-sk-off"][data-v="2"]');
await S.page.waitForTimeout(200);
await shot(S, 'host-off');
await S.page.tap('[data-act="host-save"]');
await S.page.waitForTimeout(1200);
ok(JSON.stringify(be.tables.events.find((e) => e.code === code).settings.skins.off) === '[1,2]', 'saved: settings.skins.off = [1, 2]');
await refetch(A);
const R2 = await g(A, () => { const R = window.__glb.sk(); return { res: R.result, p1: R.pos[1].off, p3: R.pos[3].worth }; });
ok(JSON.stringify(R2.res) === '{"p1":0,"p2":0,"p3":0,"p4":0}' && R2.p1 && R2.p3 === 1, `recounted: holes 1–2 out, nothing moved, hole 3 worth 1 skin (${JSON.stringify(R2)})`);
await open(A, `#/e/${code}/enter`);
t = await text(A);
ok(/Skin \$4/.test(t), `Enter on hole 3: Skin $4 (${t.match(/Skin[^A-Z]*/)?.[0]})`);
await A.page.tap('[data-act="hole-prev"]');
await A.page.waitForTimeout(400);
ok(/doesn’t count/.test(await text(A)), 'hole 2: this hole doesn’t count');
await open(B, `#/e/${code}/board`);
ok(/Board · thru 0/i.test(await text(B)) || /\$0/.test(await text(B)), 'Board: everyone even');
ok(!errors.length, `no page errors${errors.length ? `: ${errors.join(' / ')}` : ''}`);

console.log(results.join('\n'));
console.log(`\n${results.length - failed} / ${results.length} passed`);
await browser.close();
srv.close?.();
process.exit(failed ? 1 : 0);
