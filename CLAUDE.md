# Golf Live Board — handoff notes for Claude sessions

Read this first. It replaces re-reading the whole repo. `ARCHITECTURE.md` (≈735 lines) is the full
spec: **grep the section you need, don't read it end to end.** Section 13a lists every change made
after the first playtest; section 13 is the V2 backlog.

## Building the Nov 19 redesign? Read `docs/design/features/031-who-you-play-for/SPEC.md` first

New Boards and Matches by who you play for, the race, Setup's game step, season standings as a record, cart colors
and names off. That one brief has the decisions, the 22 target screens, what's built, the build order and what's
still open. **Built and merged to `main` Nov 19 (53bc4c8)**; ARCHITECTURE.md 13a has what each step did.

## Building Today's game (032)? Read `docs/design/features/032-todays-game/SPEC.md` first

The animated "Today's game" slides (one small scene + one headline per slide, a 3D hole for every game), approved by
Andrew Nov 20 with `prototype.html` and 31 screenshots in that folder. Also: "set" replaces "stretch" in UI copy.
**Built and merged to `main` Nov 20 (417f6e0)**, with the 6-player one-cart-at-a-time game.

## Building the Enter motion + layout (033 + 034)? Read `docs/design/features/034-enter-turn-sideways/SPEC.md` first

Approved by Andrew Nov 21, **built and merged Nov 21 (20116a5)**; ARCHITECTURE.md 13a has what it does. The top of 034's SPEC lists exactly what to build: the next-hole slide (only the
yardage + score cards move), one card per player with the name outside (`ANDREW (WITH SEAN)`), the match line above the
yardage card, the spacing, and entering for the rest of your tee time (names travel, `‹ Back`, no auto-close), louder par → ace celebrations, and result words that stay on screen. Score-pick
motion = 033 Part 1 (`docs/design/features/033-enter-motion/`); 033 Part 2 (the flip) is replaced by 034. Both folders have
`prototype.html` (034's loads 033's `motion.css` + its own), `motion.css` and `shoot.mjs`. Touches score entry: smoke run.

## Scorecard locker (035, Nov 21, live on `main`, f9b6809). Brief: `docs/design/features/035-scorecard-locker/SPEC.md`

Collectible scorecards: every finished 18 is a sealed pack you press and hold to rip; the card lands in your Locker (Home
packs card + Locker row, `#/locker`). Pure rules `js/locker.js` (`buildLocker`, launch ladder for rounds on or before
`LAUNCH_DATE` 2026-11-21, "your normal" after = last 20, worst fifth out; `LOCKER_ADMINS`), test `tests/locker035.test.mjs`
(checks §2's live table). Screen `js/screens/locker.js` (`loadLocker`, `homeLocker`, admin `#/locker/admin`, view-as
`#/locker/p/<personId>`), overlay `js/screens/pack.js` via `toasts.showPack` / `closePack`; **every style in
`css/locker.css`** (index.html's CSS list). Cards are derived, never stored: only `card_opens` + RPCs `open_card` /
`locker_admin` (live since Nov 21). Actions are `lk-*`. Home must stay exactly as it was if the locker can't load.
Whose locker: `lockerPerson()` = the owner, else the latest `glb.people`, else this phone's claims in Recent rounds.

## Cards, packs, Passport (036, Nov 24–25, live on `main` with the returning-player flow). Brief: `docs/design/features/036-card-designs/SPEC.md`

Landscape cards (whole scorecard on the front, "who you played with" back), horizontal chrome packs you swipe to tear,
and the Passport (course + milestone stamps; everyone's profile). No DB change. Pure rules: `js/stamps.js` +
`js/stamps-data.js` (68-course library, emblems `img/stamps/`), card `group` / `backRows` in `js/locker.js`; test
`tests/stamps036.test.mjs`. Screens: `js/screens/locker.js` (card markup, Cards | Passport tabs), `pack.js` (chrome pack,
`PACK_PATTERN`), `passport.js` (stamps, book, `ppName` links), `share036.js` (canvas share). Routes `#/passport`,
`#/passport/<personId>`. Every style in `css/locker.css`. Adding a course stamp: SPEC §7.3.
Tuned with Andrew on the preview after the SPEC (ARCHITECTURE.md 13a "036 · …" + the Nov 24–25 passes): one-piece curling
tear that scrubs both ways, 035's wait back per finish, pearl rings + wash for prismatic (a ladder for the rest), result
screen without Add to locker, StPageFlip booklet passport (`js/vendor/page-flip.js`, MIT), metal card edge, Prismatic
look from the card playground (pearly ink, water light 4.5%). Home: the avatar opens your passport, your name opens who
this phone is (returning-player flow). Preview copy only (`…/preview/`): acts as Andrew, ⓘ → reseal packs (nothing saved).

## Today's game (032, Nov 20, live on `main`)

Animated rules slides per game: pure model `js/todaysgame.js` (`todaysGame(snap, meId)`, test `tests/todaysgame032.test.mjs`),
player + scenes `js/screens/todaysgame.js` (`tg-*` CSS at the end of styles.css), opened by `toasts.showBrief`; old shapes
keep `brief.js`. Opens on its own once per phone on the first Enter of an open round (`autoBrief` in app.js). UI copy says
**set**, not stretch. 4-player 2v2 picks its team score again (`settings.pairTeamScore` in Setup only). ARCHITECTURE.md 13a.

## Building Home (037)? Read `docs/design/features/037-home/PLAN-v2.md` first (its §0 wins)

Second pass "the wallet", approved by Andrew Nov 26 (`prototype-v2.html`, 31 true-size frames). **Live on `main` since Nov 26
(c8afb61)**, with 038; replaces the first pass in `SPEC.md`. Home = nudge strip · headline (kicker +
one two-tone sentence) · the stack (one front object: a pass ≤ 48 h → pack → later pass → latest card → plain
`lkf-rookie` card; drawn 32 px edges behind it, 3 in the app / 1 in Safari) · crew row (or Start a crew / the join field)
· doors row · pinned foot (or the live bar). Pure model `js/homeview.js` (`homeModel`, `ladder`, `passOf`, `crewSlot`,
`topKey`, `fitWidth`); **every headline word is in its `COPY` table** (app + Safari form per rung; Andrew wants to try
other wordings: change them there, not in layout). Screen `js/screens/home.js` (`fitHome` in `mount` = the measured fit;
`#/rounds` = All rounds); pass data from `lobby.homeCard`; crew row from `crew.homeCrewData().standing`; Standings
(`season.js`) has the crew switcher / Invite / Name your crew (`seasons.standingsHeader`). 038: Full board chip on the
card back (`locker.boardChip`, action `lk-board`). Tests `tests/home037.test.mjs`, `npm run test:smoke037`. Styles: the
`/* 037 Home */` block at the end of styles.css + card / pack / edge bits in locker.css. ARCHITECTURE.md 13a "037 · Home,
second pass".

## Building Home as the wallet (039)? Read `docs/design/features/039-home-deck/SPEC.md` first

Approved by Andrew Nov 28 on `prototype-v7.html` (card A3). Replaces 037 v2's Home: Home = a scrollable wallet (next
round as the front card A3, then packs, then your cards), a 3-tab dock Home · Rounds · Crew with the + beside it,
Rounds = gallery ↔ list + Passport (the Locker renamed), ‹ Home in a round. `DECISIONS.md` has the nine picks;
`PLAN.md` is history (the SPEC wins). **Built and live on `main` Nov 28.** Pure: `js/homeview.js` (`walletItems`, `nextFields`,
`walletFit` / `poseOne`, set A `COPY` + `GAME_PHRASE` / `GAME_SHORT` / `GAME_HOW`), `js/hub.js` (`isHub`, `dockSet`), `lobby.teeSheet`;
screen `js/screens/home.js` (wallet physics in `mount`), dock + live strip + `hub-plus` in app.js `renderTabbar`, Rounds list
in `locker.listView`. Tests `tests/home039.test.mjs`, `npm run test:smoke037` (33). Round top bar now has ‹ Home
(the "No back button inside a round" line below is superseded). ARCHITECTURE.md 13a "039".

## Returning players (Nov 24, live on `main` since b047ea2 with 036)

Round links open in Safari; on a phone that has the app, Safari now says **Open Golf Board** (sheet `open-app`) instead
of claiming the spot (`identity.appHandoff`, RPC `person_has_app`). Home re-syncs your rounds on every return, your name
at the top fixes who this phone is (`home-me`), `npm run test:smoke037` (24 checks) drives it all, and `js/whatsnew.js` holds the one-time **What's new** nudge: **add a
`RELEASES` entry when a release is worth telling friends about** (036 + the new Home = `2026-11-26`). ARCHITECTURE.md 13a has the details.

## Bet Blitz (040, Dec 5, live on `main`). Brief: `docs/design/features/040-house-money/SPEC.md` (+ BRIEF.md §1 / §7)

A betting game for exactly 4 (game id `betblitz`, `settings.betblitz = { buyIn, betsShown }`, `playFor` = `'betblitz'`):
every hole after the warm-up a matchup at a Vegas line + one flat bet on the other matchup, against the player in it.
Pure engine `js/betblitz.js` (`run`, `fromSnap`, `settleUp`; money is derived, never stored), test
`tests/betblitz040.test.mjs` (= `model/mock.mjs` to the cent). Data: table `bet_acts` + RPCs `bb_act` / `bb_acts_for`
(live since Dec 4, migration `2026-12-05-bet-blitz.sql`); client sync `js/bbsync.js` (`app.bb()`, `app.bbAct`).
Screens: `js/screens/bbenter.js` (Enter: matchup cards, match line, next-hole bet card, last call), `bbturn.js` (the
3-page turn), `bbboard.js` (Board / Final / Matches / watching); every style in `css/betblitz.css`. Every hook in shared
screens is behind `app.isBB()`. Smoke: `npm run test:smoke040`. ARCHITECTURE.md 13a "040" lists what's not built yet.

## Skins (042, Dec 4, live on `main`). Brief: `docs/design/features/042-skins/SPEC.md`

Normal skins for 2–8 (game id `skins`, `settings.skins = { stake: 1|2|5, net }`, `playFor` = `'skins'`): low score
alone takes the hole + every carry; ties carry; a tied last hole is split. **No DB:** money is derived from scores on
every phone. Pure engine `js/skins.js` (`run`, `fromSnap`, `standings`; `settleUp` / `money` from betblitz.js), test
`tests/skins042.test.mjs`. `app.isSkins()` / `app.sk()`. Screens reuse Bet Blitz's styles: `js/screens/skenter.js`
(match line + pot stack), `skturn.js` (one-page turn, `#sk-turn`), `skboard.js` (Board / Final / Matches); every hook
in shared screens is behind `app.isSkins()`; styles in the `/* 042 Skins */` block of `css/betblitz.css`. Smoke:
`npm run test:smoke042`. ARCHITECTURE.md 13a "042".

## Auto handicap (041, Dec 4, live on `main`). Brief: `docs/design/features/041-auto-handicap/SPEC.md`

An **Auto** button where the organizer types a handicap (Setup's handicap sheet + the Hcp header, the Ryder lobby's
Everyone's handicap, Host's player sheet): a WHS-style estimate from the person's finished rounds, converted to strokes
for today's tee. Pure `js/handicap.js` (`handicapOf`, `strokesFor`, `teeOf`; test `tests/handicap041.test.mjs` = Andrew's
real 15.2), loader + cache `js/hcpload.js` (`loadAuto`, `autoFor`, key `glb.hcpx`), reads `db.fetchHandicapRounds`.
No DB change. Never saves by itself; the header link fills blanks only. Browser check `node tests/check041.mjs`.

## What it is / where things stand

- Mobile web app for Andrew's friend group: each foursome enters hole-by-hole scores on their
  phones; everyone sees one live board across tee times, plus the rotating 2v2 cart game
  **Partner “Rider” Cup** (Rotation Match Play or Plus/Minus; 8 players in 4 carts, or 6 in 3). Night Round design (docs/design/design-system), dark by default.
- Live: https://tiniryno-stack.github.io/golf-live-board/ (GitHub Pages, `main`, root).
  **Preview of a work branch:** `npm run preview` copies the branch's app files to `main` under
  `/preview/` → https://tiniryno-stack.github.io/golf-live-board/preview/ (live app untouched; same
  database and same phone storage as the live site, so make practice rounds and delete them). Repo:
  `tiniryno-stack/golf-live-board`.
- **Played for real on Oct 16, 2026** ("Chucks Bday", code `V4T3M`, Twin Creeks, 8 phones). It
  went well. All BUILD.md stages are done; everything since is playtest-driven iteration.
- Andrew's style: voice-note messages, wants plain-English results, short summaries. When he's
  **mid-round**, replay the live round's data through the new code before pushing (see Testing),
  and never make destructive DB changes.

## Night Round redesign (Oct 21, live on `main`)

- Design handoff in `docs/design/` (`HANDOFF.md`, `designspec.md` = product rules, `screens/` = mockups,
  `design-system/` = the look, `BUILD-PLAN.md` = the current build plan + open items). First pass built
  on `design/night-round`, merged to `main` Oct 21 (both real rounds replayed through the new engine
  first: identical results). The second handoff (design system, Home, sheets, empty states) is being
  built on `design/design-system`.
- **012 (Oct 22, live):** the dock is the only thing that glows in dark mode (`--shadow-dock`, from the design
  system's tokens.css → `npm run tokens`); Matches = score card (`.m-card`: kicker `standingLine()` "THRU 4 · YOU'RE
  UP 2", score, bar, points-left line) with the hole table on the background. **011 + 013 (green card on Enter,
  rotation strip gone)** built Oct 22, card behind `FLAGS.gps` — see Open items.
- Tokens in `css/styles.css` `:root` (dark + light): `--bg/--surface/--surface-2/--surface-3`,
  `--good` (me) + `--good-ink` (green text), `--warn` amber (warnings only), `--bad` + `--dbl-bg`
  (double bogey only), jerseys `--t-A…F`. Score marks everywhere: `ui.mark(score, par, size)`.
  `ui.seg2` (2-line segments), `ui.foldIn(app.ui)` (fold animation only right after a tap — the
  render loop redraws constantly), `.mine-bar` / `.watch-box` = expand-in-place.

## Design
- All UI follows docs/design/design-system/ (README.md rules, tokens.css variables, components/*/README.md).
- Product rules live in docs/design/designspec.md; mockups are in docs/design/screens/ (reference only, rebuild in our components).
- New features: reuse existing components and tokens; no new colors, sizes or type styles. Flag anything that needs a new pattern.
- In this repo: CSS uses the design system's token names (`--surface-1`, `--text-muted`, `--cart-you`,
  `--radius-xl`, `--space-4`…; older names are aliases until `BUILD-PLAN.md` retires them). Check a UI
  change with `npm run design:compare` → `tests/screenshots/design/vs-*.png` (mockup left, app right).
  Light/dark toggle: Home + round ⋯ menu only.

## Design handoffs
- New features arrive as docs/design/features/NNN-name/. SPEC.md is the source of truth; screenshots show the target; mockups are reference only.
- A feature folder is never edited after it's handed off. Changes come as a new numbered folder that says what it changes.
- When I attach NNN-name.zip, unzip it into docs/design/features/ and build it: plan first, then build on a branch, then commit.
- Follow docs/design/design-system/. No new colors, sizes or type styles; flag anything that needs a new token or pattern.
- When a feature is done, set its SPEC.md status to "Status: built in <commit>".
- Don't run the full test suite or take screenshots after small changes; run only the tests for what changed. I test on my phone.
  (Oct 22: no smoke suite and no screenshots at all unless I ask — see Testing.)

## Home screen app (Oct 21)

- iPhone gives a home screen app (standalone, no Safari bars) **its own storage**, so it starts as
  a new phone. Home (iPhone Safari only) has **Add to Home Screen** → `db.moveLink()` puts this
  phone's keys in the link (`#move=<base64 JSON>`: `glb.device`, `me.*`, `admin.*`, `recent`,
  `theme`, `brief.*`, `who.*`, `coach.*`, `seen.*`, `owner`, `hasApp` — not the queue, setup draft or `glb.hcpx` (041); since 024 the
  link can also carry a round code, so the home screen app opens straight into it), iPhone saves
  that link with the icon, and `db.moved` (runs in db.js before `deviceId`) copies them in on the
  home screen app's first open, then clears the link. Safari ignores `#move=` (a mis-sent link does
  nothing for a friend); a home screen app that already has a `glb.me.*` ignores it too. Closing the
  sheet clears the hash. **No web manifest**: a manifest `start_url` would replace the saved link.
- **Your rounds on a new phone (Nov 5):** opening a round as yourself stores your personId (`glb.people`, also moved by
  Add to Home Screen); Home runs `db.syncMyRounds()` once per open: events whose roster contains you (`roster cs …`) that
  this phone never saw are added to Recent rounds. Claims are per device, so to *be* you in old rounds on a new device the
  claims move server-side (done for Andrew Nov 5: device 39818980… → f7a34c68…, incl. Founders Crew ownership).
- `db.STANDALONE` → `html.standalone` → the tab bar / setup footers / sheets sit inside the home
  line's safe area instead of leaving it blank. Tests force it with `window.__GLB_STANDALONE` /
  `window.__GLB_IOS`. Icon: `icon-180.png` (apple-touch-icon, the ring + ball mark since 020), name "Golf Board".
- **Updates reach a resumed app (Nov 22):** iPhone usually resumes a home screen app's old page instead of loading it,
  so it kept old code after an update. index.html's loader sets `window.__glbVersion`; app.js `checkVersion()` (on
  `visibilitychange` → visible / `pageshow`) fetches `version.json` and reloads when it moved on and nothing is at risk:
  no unsent scores, no sheet / full-screen card, not typing; in a round or Setup only after 5 minutes away.
- **Startup images (020):** `img/startup/*.png`, seven `apple-touch-startup-image` links in index.html (portrait,
  per device size). Standalone only reads these — one more reason the Add-to-Home-Screen move link must keep working
  and there must be **no manifest**. They draw the mark 300pt from the top, exactly where `#loader` draws it.
- **Loading screen (020):** `#loader` (inline styles in index.html + `js/loader.js`) is the only launch / opening / No
  signal screen; there is no `#splash` and no in-page spinner. Tests wait for `#loader` to be hidden, and look for
  "Opening…" / "No signal" / Try again inside `#loader`, not `#content`.
- iPhone bug: the home screen app's page is ~one status bar shorter than the screen (blank strip at
  the bottom, under sheets too). app.js sets `--app-h` = real screen height; `.standalone .app` and
  the fixed overlay roots use it. Host's Save bar only shows when something changed.

## Stack and file map

Static site, no build step: plain HTML/CSS + ES modules. supabase-js 2.118.0 (UMD from jsdelivr).

| File | What it does |
|---|---|
| `index.html` | shell, fonts (Geist / Geist Mono from Google Fonts), loads `js/app.js` |
| `js/config.js` | Supabase URL + **publishable** key (browser-safe). Never commit the secret/service_role key or DB password. |
| `js/courses.js` | built-in courses (Twin Creeks: par, stroke index, tees, `ogaId`) |
| `js/coursedata.js` | course search + scorecards from **OpenGolfAPI** (free, keyless, ODbL — show `ATTRIBUTION`): direct from the phone, falling back to the `course-search` Edge Function; pure shaping (`fromOpenGolf`, `scorecardProblems`, `shortCourseName`, distances) |
| `js/scoring.js` | **pure** engine: `compute(event, scores)` → snapshot; play order (start on 1 or 10), rotations, Low Ball/Low Total, halves, clinch, official line, matchup win bonus, standings + tiebreakers, season |
| `js/headlines.js` | **pure**: replays scores by `updated_at` → headlines (each has a `hero` team for color); `latestMoment`; Lock in / Close it out alerts |
| `js/names.js` | **pure**: `splitName`, `fullName`, `nameKey`, `displayNames` (first names; "Andrew D." on a clash) |
| `js/teams.js` | jersey colors (`teamColor`), `headlineColor`, Pokémon quick names |
| `js/db.js` | localStorage helpers, device ID, RPC wrappers (`api.*`), reads, offline queue (latest wins; `fill` flag), realtime subscribe |
| `js/app.js` | router/state, render loop (wrapped in an error boundary → "Something went wrong"), round loading (12 s timeout → "No signal / Try again" on the loading screen, `js/loader.js`), join flow (name → cart-name picker → Today's game), realtime handlers, actions |
| `js/ui.js` | `esc`, `icon` (SVG set), `seg`, formatting helpers |
| `js/screens/*.js` | `enter` (score entry), `matches`, `board` (+ final card), `card`, `host` (organizer), `home`, `setup`, `season`, `sheets` (all bottom sheets incl. hole grid, team breakdown, menu), `toasts` (toasts, banners, full-screen cards, picker, Today's game pager, recap pager, coach tips), `brief` (Today's game content), `recap` (canvas-drawn keepsake PNGs) |
| `sim.html` + `js/sim.js` | **Test with 8 phones** (laptop: 8 side by side; phone ≤700px: one full-size phone + 1–8 switcher, extras under More): makes a practice round (own crew → never in Season standings), 8 iframes `index.html?sim=N`, each its own device signed in as player N (phone 1 = organizer), **Play a hole** (random realistic score per phone, then taps Next hole), one-group-only buttons, reset/delete. `?sim=N` prefixes every storage key with `simN.` (`db.local`, `local.keys()`) |
| `supabase/schema.sql` | **source of truth for the DB**; keep it in sync with what's live |
| `supabase/functions/course-search/index.ts` | Edge Function (deployed, `verify_jwt` off): GET-only backup route to OpenGolfAPI search + one course, our origins only. Redeploy with `deploy_edge_function` after edits |
| `supabase/functions/course-geo/index.ts` | Edge Function (deployed, `verify_jwt` off): builds a course's green outlines into `course_geo` (OSM → Mapbox + Claude), our origins only; secrets `MAPBOX_TOKEN`, `ANTHROPIC_API_KEY` |
| `js/geo.js`, `js/geobuild.js`, `js/geoload.js`, `js/geodata.js`, `js/gps.js`, `js/screens/greencard.js` | GPS yardages: math + loaded-geo map, pure build helpers (shared with the function), loading/caching, built-in Twin Creeks, the watcher, the card |
| `js/locker.js`, `js/screens/locker.js`, `js/screens/pack.js`, `css/locker.css` | 035 Scorecard locker: pure card rules; Locker / packs / admin screens + Home entries; the pack overlay; all its styles |
| `tests/` | unit tests (`*.test.mjs`), `fit-the-screen.mjs`, `smoke.mjs`, `mock-supabase.mjs` (in-memory stand-in mirroring every RPC, plus OpenGolfAPI + the backup route from `fixtures/opengolf.json`: Twin Creeks' real record and fictional test courses; `be.oga.blocked` / `be.oga.down`), `helpers.mjs` |

## Database (Supabase project `yxreupqzwgjzhfosnjbj`, via the Supabase connector)

- Tables: `events`, `event_secrets`, `claims`, `join_requests`, `join_request_devices`, `audit_log`,
  `scores`, (Oct 21) `crews`, `people`, `crew_members`, and (Oct 22) `course_geo` (anon select; service-role writes from the `course-geo` function) — no anon access at all; kept in sync with
  every roster by trigger `events_sync_crew` → `_sync_crew()` (skips `settings.practice`; a clashing
  full name never blocks a round). RLS: anon may only `select` events / scores / join_requests. **All writes go through
  SECURITY DEFINER RPCs** returning `{ ok, error }`.
- RPCs: `create_event, verify_admin, claimed_players, whoami, claim_player, leave_round,
  request_join, approve_join, deny_join, upsert_score, admin_upsert_score, fill_score,
  update_event, release_player, get_audit_log, reset_round, finalize_round, delete_round, pick_team_name,
  crew_people, person_name_check`, (025) `mark_in_app, lobby_status, lobby_counts, set_round_date`, (035)
  `open_card, locker_admin` (table `card_opens`: anon select; written only by `open_card`).
  Helpers `_same_foursome`, `_play_pos`, `_hole_at`, `_join_approver`, `_write_score`, … are not
  executable by anon.
- **Finalize:** `events.finalized_at` (set/cleared by `finalize_round` with the organizer PIN). While
  set, `upsert_score` / `fill_score` / `pick_team_name` return `finalized`; `admin_upsert_score` still
  works, and the app routes organizer writes through it when final. `reset_round` clears it.
- `fill_score` (legacy: the app no longer calls it, kept for older phones' queued fills): one atomic
  insert-or-update-**where strokes is null**, so it never overwrites another phone's score.
- **A player's own entry wins (Oct 21, branch `design/design-system`):** `upsert_score` refuses to change
  or clear a score the player entered on their own phone (`updated_by` = their name) when someone else
  sends a different number → `{ ok: false, error: 'own_entry', strokes, updated_by }`; the app takes their
  number and toasts why. The player can always change it; `admin_upsert_score` still overrides.
  **Live since Oct 22** (migration `own_entry_wins_and_setting_labels`, with the `_setting_label` additions).
- **Applying changes:** additive SQL (`create or replace function`, `grant`) works with
  `apply_migration`. Anything with drop / delete / revoke tends to stall on an approval prompt —
  give Andrew a snippet to run in Supabase → SQL Editor → New snippet instead. Always mirror the
  change in `schema.sql` **and** `tests/mock-supabase.mjs`.
- **Testing against live data safely:** a `do $$ … $$` block that ends with
  `raise exception '…'` (rolls everything back), optionally `set local role anon` to exercise
  RPCs as the browser would. Never read server files or run OS commands via SQL.

## Rules of the game (what the engine does)

- Play order: `settings.startHole` 1 or 10; rotations are **play-order positions** (1–6, 7–12,
  13–18); screens always show real hole numbers ("Holes 16–18, 1–3").
- Match Play: each hole Low Ball 1 pt + Low Total 1 pt (or 1 pt best ball / total); push =
  `halvedHolePoints` (½ default). **Matchup win bonus** `matchBonus` (default 1; halved splits like a
  push; official once both foursomes finish that matchup). Plus/Minus: stroke margins, optional cap.
- Official line = holes every foursome has finished (play order); beyond it is provisional.
- **Games (Oct 21):** Scorecard only (any count, `autoGroups`), Match play 2–6 (`solo`, jerseys A–F),
  **2v2** (`settings.pairs` + `pairSwitch` never/six/turn: `pairView` makes one team per pairing with
  `members`; `game.people` = each player's summed points; `sideOn()` = your pair on a hole),
  **Partner “Rider” Cup** (game id `carts`; 8 = 4 carts, `cartRotation('six'|'turn', opps)`,
  `rotationMode` fixed = keep tee times = new default; **6 = 3 carts**, since Nov 20 `sixCartRotation('six'|'turn')`:
  one opponent at a time like 8 (every 6: A v B 1–6, A v C 7–12, B v C 13–18, each cart sits out a set; at the turn:
  A v B front, A v C back), groups A + B / C, always fixed; Enter says "Sitting out · back on 13 vs …". Old rounds keep
  `threeCartRotation()` (A v B, A v C, B v C at once, `allAtOnce(settings)` = true: a cart has two matches per hole,
  so use `matchesFor()`; `matchFor()` returns the first).
- **Team Ryder Cup (Nov 3, game id `ryder`, built for the Nov 9 birthday round; ARCHITECTURE.md 13a):** 8/12/16
  players = 2–4 carts a side, `roster.sides`, cart ids `1A`…`2D` (side + letter), `settings.ryder`, `settings.lineups`
  (Host → Rules → New lineup from hole N: carts ride together and play each other from then on; `sameFoursome` and
  SQL `_same_foursome` read it — migration `supabase/migrations/2026-11-03-team-ryder-cup.sql` **applied to the live
  DB Nov 3** by Andrew in the SQL Editor and verified). Each match = 1 side
  point (`game.sides[]`, `toWin` = matches/2 + ½, 6–6 = shared). Headlines rank sides. `sim.html` → **Team Ryder Cup · 16 phones**.
  Colors (since 015): your cart green, every other cart and both sides neutral grey (`--text-muted`). `ryderSetup()` in scoring.js builds the roster from players in order.
- **Team Ryder Cup v2 (handoff 015, branch `design/015-team-ryder-cup`):** 16 players only. `scoring.ryderState(snap, myTeam)`
  (pure, `tests/ryder015.test.mjs`) = every match / rotation / side from the viewer's side: a hole counts only with all four
  scores, hole points freeze at the 6½ clinch, nothing provisional, two rotations can be live. Screens in `js/screens/ryder.js`
  (Board cup card + flags, read-only `ryder-match` sheet, Matches). Setup: Carts → Draft (snake J,A,A,J,J,A) → Tee times.
  Host → New lineup removed from the UI (engine still reads old `settings.lineups`).
- **Team Ryder Cup Enter (handoff 016):** `ryderEnterView` in `js/screens/enter.js` (only for `settings.ryder` with a cart):
  flag = counted holes only (015 engine), a button to Matches (`ry-flag`); one-row ScorePad `ry-pads` (pure `ui.padWindow` /
  `ui.padLabel`, `tests/enter016.test.mjs`), window in `app.ui.ryWin['pid:hole']`; other cart = `.ry-slim`, Edit flips with
  `app.ui.enterFocus` (picking their 2nd score flips home). Other games keep the 013 Enter + ScoreStepper.
- **Calm team Enter (handoffs 021 + 022, Nov 5):** `ryderEnterView` now draws the calm screen (`.ce`): match line, flat rows +
  green rail, 4 bare pads + ⋯ (`ce-more` sheet), other cart = quiet row → `ce-theirs` sheet, reward motion from
  022/motion.css with rules in pure `js/reward.js` (`tests/enter021.test.mjs`). Motion survives redraws via `data-t0` +
  `ui.syncMotion`; hole points come from the engine's hole entry (`points.us`), played once per hole (`glb.seen.CODE.pts`).
  ARCHITECTURE.md §8.3 has the details. The 016 window arrows / flag / progress strip are gone from this screen.
- **Partner “Rider” Cup on the Ryder screens (handoff 018, Nov 4):** `js/riderview.js` (`isRider`, `riderState`) feeds the
  same `ryderEnterView`, Matches (`ryder.js`) and Board strips with cart colors kept; Setup Carts → Tee times (matchups optional).
  2v2, Match play and Scorecard only still use the old Enter (ScoreStepper) and Matches.
- **Team Ryder Cup final card (handoff 019, Nov 4):** `finalCard` / `recordList` in `js/screens/ryder.js` replace the cup card
  when `ryderState(...).final` or the round is finalized; `ry-share` = share sheet (recap leaderboard image + result line).
- **2v2 headlines (fixed Nov 3):** board-level headlines (lead change, comeback, final) rank `game.people`, not the
  six pairings; `h.unit` = 'people' | 'sides' marks it, `headlineColor(mine, h, me)`.
- **Who you are (handoff 024, Nov 6):** a device has an **owner** (`db.owner`, `glb.owner`): set by the first real pick
  after the "You're Sean Smith?" confirm (or a crew "Which one are you?"), never from a practice round, never by playing as
  someone else; only "I'm not X" clears it. Opening a round = pure `joinPlan()` in `js/identity.js` (open / **auto** = claim the
  owner when on the roster and free / ask = taken → one-tap Ask to join / pick = Who are you?, grouped by tee time → cart).
  Crew `me` and `glb.people` follow the owner only. RPC `not_me` frees this device's claim and relabels the scores it
  entered as that player (`updated_by` → `'<name> (picked by mistake)'`, so the own-entry rule no longer locks them).
  App-only gate = `app.mustUseApp()` behind `FLAGS.appOnly` (off; screens in 025). Tests: `tests/identity024.test.mjs`.
- **025 revision (Nov 6, branch `claude/new-session-a0hcnv`, no SQL):** stage `carts` (C1…C8 before the draft,
  `pairedRoster` / `isPaired` / `undraft`), the handicap invite `#/e/CODE/hcp` → guide → reveal (`revealFrame`, `hcpOf`,
  `rankLine`), lobby Handicap editor, `settings.lobby.hostId`. ARCHITECTURE.md 13a; BUILD-PLAN.md Part 2.
- **Team Ryder Cup lobby (handoff 025, Nov 6, branch `claude/vigilant-hopper-wlls0o`):** `settings.lobby` (absent / null on
  every other round) = invite now, draft later. Read it only through pure `js/lobby.js` (`lobbyState`, never the raw
  settings). Server gate `_lobby_gate` in `upsert_score` / `fill_score` (`not_open`), plus `mark_in_app`, `lobby_status`,
  `lobby_counts`, `set_round_date`, `claims.in_app`, `whoami.now` (migration `supabase/migrations/2026-11-06-ryder-lobby.sql`,
  rollback next to it). Screens: `js/screens/lobby.js` (players), `js/screens/hostlobby.js` (organizer). ARCHITECTURE.md 13a.
- **Every round has a lobby (029, Nov 19, branch `claude/magical-turing-pueufg`):** Setup makes every round with
  `settings.lobby`; `_lobby_gate` gates any round with one (migration `supabase/migrations/2026-11-19-lobby-every-round.sql`,
  rollback beside it). Player screens `plan` / `follow` / `gamedayPlan` in `js/screens/lobby.js`, organizer `planHostView`.
- **Small groups:** any roster that isn't 4 carts of 2 is a scorecard round (no teams).
  With 2–6 players, `settings.solo` = **split point** (`game.type 'splitPoint'`): 1 point a hole to the
  low net score, ties for low split it 1/k; level after 18 → **most outright wins** (`rankStandings`), still level = shared. Teams A–D are made in `soloView`, so Host can switch it on
  mid-round and it recounts from hole 1. Matches tab = **The race** (feature 002-matches-race, 2–6 players): math + headline copy in pure
  `js/race.js` (lock line = 2nd + holes left, locked when the lead beats it, OUT, reach tails), tests in
  `tests/race.test.mjs`; explainer shows for the first 6 holes. Bottom card (feature 003-race-bottom):
  **Points by hole** (`holeShares`) or **What this hole does** (`holeOutcomes`, shown per `showStakes`: hole 16+,
  13+ within 1, or this hole could lock it); no tap action.
- **Crews + people (Oct 21):** a crew = a friend group (`events.crew_id`; Andrew wants the word
  "crew", not "league"). A person = `personId`, with first + last name (+ nickname when that full
  name is taken; unique app-wide). Roster players carry `firstName`/`lastName`/`nickname`; `name` is
  the display name (`names.displayNames`: first name, "Andrew D." when two share it). Season shows
  full names; a nickname shows only when two people share the exact full name (placeholder "e.g.
  Tini Ryno", Andrew's gamer tag — keep it). **Live since Oct 21** (1 crew, 9 people, last names
  backfilled into `people` and both rounds' rosters). Old rounds
  only have `name` — everything must still work with that.
- Settings are normalized from `DEFAULT_SETTINGS`, so new settings must default sensibly for old
  rounds. **Tee times (Oct 21):** `settings.teeTimes` (`"HH:MM"` per group, default `[]`), set in
  Host → Rules; say them with `teeTimeName()` ("8:40 tee time" / "1st tee time"), never "Group 1".

## UI conventions (don't regress these)

- **031 / 028 (Nov 19, branch `claude/magical-turing-pueufg`):** every game uses the calm Enter; the rest of your tee time
  grows in place (no `ce-theirs` sheet). Board / Matches per `playfor.playFor` (`js/screens/play031.js`). The Enter notes
  below describe the old Enter, now a fallback only.

- **Enter (team game):** your cart's players as stacked rows (− · score mark · +, 88px / 112px on tall
  screens, shrinking by height tiers; ≥48px on an SE); the other cart = one slim row + Edit (then
  theirs is the card and yours the slim row with Back). **Individual (no carts):** "you first" hero
  card + compact rows with where each score came from + one-tap pad (`pad-toggle` / `pad-pick`,
  jumps to the next player waiting). Empty box shows a **dashed ghost par**; the
  **first tap on any button (−, number, +) = par**, then − / + step. **Next hole** waits until every
  box in the foursome has a score ("Next hole · 2 scores left", greyed); a tap then shakes the
  empty boxes, names who's missing, and opens the other cart if only theirs are blank. Nothing is
  ever auto-saved as par. Name pinned at the top of
  a tile, score dead center level with − / +.
- **Holes:** ◀ ▶ browse **all 18** (Oct 22): holes ahead of your group open as a read-only preview ("Up next" chip,
  Back to hole N); only score entry is locked. Tap the hole number → grid of 18 (one row per matchup). **No swiping between holes**
  (design system, Oct 21): ◀ ▶ and the grid only. Swipe right = back in Setup; swipe down closes a sheet. The current hole and the one
  just finished are editable; **2+ holes back open locked** ("Tap to edit"). Switch it up shows
  once per swap.
- **Jerseys:** your cart is always green on your phone; others fixed away colors A orange, B blue,
  C pink, D violet (no red — red = double bogey). On rounded cards use a tint + full ring, never
  an edge stripe (it clips at the corners).
- **Tab bar (Oct 21, feature 001-tab-bar):** full-width glass bar, icons only, 4 equal tabs, one
  `surface-3` highlight that slides (`.tab-hl`), built once in `renderTabbar` and updated in place; the
  screen title says where you are (Hole N · MATCHES · Board · Scorecard); Enter dot = your group's hole still
  missing scores. Host is no longer a button beside it: ⋯ → **Host settings · organizer**.
- (039: ‹ Home now sits before the name pill in a round.) Name pill / avatar → short **You** sheet (Go to Home, Switch to
  watching); ⋯ → round actions (Recap when final, Rules, How today's game works, Share, Theme, Run it back). Your cart is always first (Card, Matches).
- Headlines: colored by `hero`; one at a time, two for ~10 s when they land together.
- Board → Teams: ranked on **all points won so far** (`g.liveStandings`); big number includes the
  provisional part, shown as a "1½ prov." chip and, on the bar, striped past a divider line (`.cut`).
  Match Play bar = points ÷ max `available` across teams (same scale → longest bar = 1st).
  Headlines still use the official line (holes all 8 finished); the recap uses final standings.
- Board: tap a team → breakdown sheet. When final: big trophy card → **Round recap** (4 canvas
  PNGs: leaderboard, your scorecard, your cart, full report; Save or share via share sheet).
  Organizer gets **Finalize round** under it (also Host → Rules); then the card says `Final · locked`.
- **Setup (designspec §6):** screens `course → which? → players → (check) → game → teams → matchups`,
  `s.screen`, back button in the app top bar (`screen.topBack`). Games by count: `scoring.GAMES` /
  `gameFix`; `s.game` scorecard | match | 2v2 | carts. Start (`setup-save`) with a broken card opens
  the Scorecard check. Multi-course club: `coursedata.splitCourses` → "Which course?" → saved as
  `oga:<id>#N`, name "Club · Label".
- **Setup → Course:** search box, **Your courses** (built-ins + courses from your group's past rounds,
  latest copy wins so fixes stick), **Near you** (looked up as soon as Setup opens; the phone asks once).
  A course ≤1 mi away goes on top as **Looks like you're at** (`hereCourses`, max 3, your copy wins). Picking loads the scorecard in the background (`s.courseStatus`). **Save** has a
  scorecard check (front/back 9 grid) and won't save gaps (`scorecardProblems`). "Enter the
  scorecard yourself" for missing courses. Search results/location are never saved to the draft.
- **Finalized round:** every phone locks, **the organizer's too**. Enter shows a locked "Final" view
  (See the final Board · Recap · Fix a score). Fix a score → `app.unlockFinal()`: one tap on the
  organizer's phone, the `pin` sheet elsewhere; then Enter says "Fixing a finalized round · Done"
  (Done re-locks). The unlock (`app.ui.finalUnlock`) is in memory only. `app.isFinal()`,
  `app.finalUnlocked()`, `app.roundOver()` (final or every score in), `app.homeTab()`. A round that's over opens on the **Board**, also from an old `/enter` link.
- Never a blank screen; never a coach tip over a sheet / full-screen card.
- All storage goes through `db.local` (never `localStorage` directly) so `?sim=N` test phones stay
  separate. localStorage keys: `glb.device`, `glb.me.CODE`, `glb.admin.CODE`, `glb.recent`,
  `glb.queue.CODE`, `glb.seen.CODE`, `glb.alert.CODE.H`, `glb.switch.CODE.H`, `glb.brief.CODE`,
  `glb.who.CODE`, `glb.cardOpen.CODE`, `glb.coach.{tile5,oppcart3,prov2,pad1}` (031: `pad3`, `quiet1`, `matches1`, `board1`), `glb.setupDraft`,
  `glb.theme`, `glb.people`, `glb.crews`, `glb.crew`, (035) `glb.lockerPending` (packs ripped offline), `glb.lockerTilt`
  (iPhone granted phone tilt; neither moves with Add to Home Screen), (037 v2) `glb.seen.homeNudge.add` (the Add to Home
  Screen nudge was dismissed: it is a door after that), `glb.seen.homeCards` (the locker once loaded with cards: offline
  Home shows "Your cards load with signal." instead of the plain card), `glb.seen.homeTop` (the last front object:
  `card:` / `pack:` / `pass:CODE`, `member`, `blank`), (024) `glb.owner` (`{ personId, name }` = the one person this
  device belongs to; `{ personId: null }` = cleared by "I'm not X"), `glb.hasApp` (Add to Home Screen was tapped).
  (025) `glb.seen.CODE.open` (Scoring is open shown once), `glb.seen.CODE.hcp` (= the player id the handicap reveal was shown to; `.welcome` is no longer read), `glb.seen.CODE.here` (chose to stay in Safari: Can't add it / Join in Safari for now), `glb.inapp.CODE` (= the player id
  `mark_in_app` was sent for; not moved), `glb.lobbyhost.CODE` (`{ teamsShared, told }`, the organizer's one-time
  primaries; moved). `glb.recent` entries can carry `lobby` (Home's Coming up card) and `lobbyPid`.
  Bump a coach key's suffix when its text changes so people see the new tip.
  `glb.recent` entries also carry Home's summary for each round (`recent.note`, from
  `home.roundSummary`: game, your name, live hole / place / points, or how it went).

## Testing (all headless, no network needed)

**Phone sizes (Andrew, Nov 4):** fit and smoke test iPhone 15 / 16 / 17 sizes only (393 × 659, 402 × 681). **How much to run (Andrew, Oct 22 — this overrides earlier guidance):** `npm test` (seconds) after every
change — that's the only suite that runs by default. **Do not run `npm run test:smoke` (the 20-phone browser
rehearsal, ~6 min) or `npm run test:fit` / screenshots unless Andrew explicitly asks for them in that session.**
He tests on his phone and reports back. **When a change touches score sync, joining, the offline queue, the
engine or the database — the things the smoke suite exists for — say so and recommend a smoke run in one line
("this touches score sync; worth a smoke run before pushing?"); Andrew decides.** One unit test per feature, not three. Debug by reading the code, not
by re-running; deploy an Edge Function once at the end of a change, not iteratively (each deploy re-sends every
file). Token cost matters more than coverage here.

```bash
npm install
npm test               # 116 unit tests (incl. race.test.mjs, seasons.test.mjs, ryder.test.mjs): scoring + headlines + course data + names/crews + games (2v2, at the turn, 6-player match play, Partner “Rider” Cup for 6, Team Ryder Cup, tee times) + score marks + design tokens (drift, retired colors, type scale)
npm run test:fit       # 160 checks: every screen at SE / 13 mini / 15-16 / Pro Max, no scroll on Enter
npm run test:smoke031  # 43 checks, the Nov 19 redesign on two phones: lobby gate + join + Open now, calm Enter per game
                       # (grown card, own entry, offline queue, Switch it up), 031 Board / Matches. PW_CHROMIUM=/opt/pw-browsers/chromium here.
npm run test:smoke     # STALE since Nov 5: still drives the 016 Enter and stops at its first hole. 283 checks (incl. crews): multi-phone flows against the mock (join, swap, offline, rejoin,
                       # reset/delete, back nine, Next waits for every score, grid/locks, recap,
                       # finalize + PIN unlock, add a course, which course?, names/nicknames/crew-mates, you-first pad,
                       # matches expand in place, 2v2, 3 carts for 6, own entry wins, Add to Home Screen move, test phones, blank-screen guards)
```

- Playwright 1.56 with Chromium at `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers` (don't run
  `playwright install`; WebKit isn't available). Screenshots land in `tests/screenshots/`
  (git-ignored) — look at them after UI changes.
- The sandbox can't reach supabase.co, OpenGolfAPI or the CDNs (WebFetch can read
  `api.opengolfapi.org` with Andrew's OK); realtime isn't exercised (the mock aborts it;
  the app falls back to refetch-on-return and 20 s polling).
- To check a change against a real round: pull its event + scores with `execute_sql` (read-only),
  seed them into the mock (`be.rpc.create_event` + push rows into `be.tables.scores`), and render.
- When behavior changes, update the affected test expectations and add a test for the new rule.

## Workflow

- Small commits straight to `main`, push after each change (Pages redeploys in ~1 min). **Run `npm run stamp`
  before every push to `main`** (on Windows: `node tools/stamp.mjs .`) (commit `version.json`): index.html's loader fetches `version.json` uncached and
  loads that version's JS/CSS via an import map + `?v=`, so phones (home screen apps too) get the update on
  the next open instead of running cached files. `npm run preview` stamps its own copy. End commit messages with the
  attribution lines your session provides.
- Update `ARCHITECTURE.md` (section 3 for Enter, 13a for changes) and `README.md` when behavior
  changes.

## Open items / ideas

- **Crews (features 006–009, Oct 22, branch `design/crews`):** crew card on Home (`screens/crew.js`: start / rename /
  join `#/crew/<INVITE>` / Which one are you? / settings sheet), owner = the phone that started it (rename, reset
  link, new season, remove player); `db.crews` keeps this phone's crews (`glb.crews`, `glb.crew`); Quick players in
  Setup (chips, regulars, search, guests); Standings by season (`js/seasons.js`, pure + tested; first season is
  implicit from the first round; points = Partner Rider Cup until the standings rework); usual cart names per pair
  + 151 Pokémon. Handicap numbers on crew screens behind `FLAGS.crewHandicaps` (off). **Merged to `main` and live
  Oct 22** (DB migration applied in parts, verified with a rollback test; `supabase/migrations/2026-10-22-crews-step2.sql`).
- **Crews roadmap (agreed Oct 21, step 1 built):** 2) crew name + invite link + "Start a crew",
  3) seasons = date ranges per crew (standings default to the current one), 4) Players step: recent
  groups as one-tap chips + ~8 frequent players + search within the crew, 5) team names reserved per
  pair **within a crew** + the first 151 Pokémon (`TEAM_NAME_PICKS`). Keep UI changes small until the
  Claude Design setup redesign lands.
- **Design open items, decided Oct 21** (docs/design/BUILD-PLAN.md §8–9): the cart game is
  **Partner “Rider” Cup** (built, quotes on purpose) with a **3-carts-for-6** version (built);
  **a player's own entry wins** over one entered for them (DB rule); scorecard-check cells keep the
  keypad; optional **tee times** per round (`settings.teeTimes`, else "1st tee time"); the Rules sheet
  shows the round's real settings. Naming a course in "Which course?" is remembered per group (shared
  courses table = V2). "Start now, finish the card during the round" not built.
- **Split point played for real Oct 20** (Bridlewood, 3 players, switched on mid-round). Worked;
  Andrew may want some optimization later but asked for no changes for now.
- The recap images use the viewer's perspective (their cart green); a neutral "everyone's jersey"
  variant could be nicer for group-chat sharing.
- **OpenGolfAPI coverage (checked Oct 19):** 25 of 29 courses in Flower Mound / Plano / Richardson /
  Garland / Dallas have full cards (pars + hole handicaps + tee ratings); no green coordinates
  anywhere. Multi-course clubs (Bear Creek, Dallas Athletic Club, Firewheel, Tenison, Sherrill Park,
  Indian Creek) are one listing with extra holes mixed in (`fromOpenGolf` takes the first row per hole
  number) — idea: warn "this club has more than one course, check the card". Search rows use
  `course_name`, `lat`/`lng`, `distance_mi` under `courses`; `completeness` is 0 everywhere (useless).
- **Near me on iPhone:** "blocking location" = Safari Websites location off in iOS Settings, or the
  site's aA → Website Settings → Location. The app now lists those steps + Try again.
- **Add a course, next steps** (Andrew's ideas): scan the scorecard from a photo and AI lookup when
  OpenGolfAPI lacks a course — kicked off at the start of Setup so it's ready by Save; needs an AI
  key in a Supabase function secret (never in the site, never pasted in chat). Not yet confirmed
  whether phones can call OpenGolfAPI directly (CORS) or always use the backup route.
- V2 backlog (ARCHITECTURE.md §13): carryovers, shared courses table, more teams/games,
  round history, deeper season stats, add-to-home-screen (PWA) + lock-screen notifications,
  stronger security (PIN attempt limits).
- **GPS yardages (Oct 22): built behind `FLAGS.gps` (off).** Andrew's priority: "if it's not a good golf app,
  people won't use it." Decisions + source plan in `docs/design/yardages/NOTES.md` (OSM greens first, AI-traced
  satellite for the rest, long-press / organizer fixes; shared `course_geo` table + Edge Function = next).
  What's built (features 011 + 013): `js/geo.js` (pure: front/middle/back along the line of play from a green
  outline, `greenSvg` with the three bands), `js/geodata.js` (Twin Creeks' 18 greens from OpenStreetMap, keyed by
  course id + `oga:` id; OSM numbers the nines the other way round, renumbered), `js/gps.js` (one `watchPosition`,
  only while Enter is open + visible; states off/finding/ok/weak(>±15 yd)/denied; `app._gps._fake()` for tests),
  `js/screens/greencard.js` (card + badge; hidden when no green data, `settings.gps` off, or > 600 yd away; "finding you" only shows once a fix has been near the course, so nothing flashes at home),
  Enter: card under the hole header, name row hidden (`screen.hideTop`), course name in the subtitle (team) /
  GPS badge (individual, and team when finding/weak), **Regular/Compact picked by measuring** the pads in
  `enter.mount` (compact when they'd shrink under 88px; never under 80px), Host → Rules "GPS yardages" pill,
  `_setting_label('gps')` in schema.sql (applied to the live DB Oct 22 with the course_geo migration). Fit
  test has "Enter (GPS card)" scenes with Playwright geolocation at the tee. To turn on: `FLAGS.gps = true`, stamp,
  push. **Flag ON since Oct 22.** **Stage 3 built Oct 22 evening** (NOTES.md §7 has the as-built notes): `course_geo` table
  (anon select only; the function writes with the service role), Edge Function `supabase/functions/course-geo/index.ts`
  (POST `{ course_key, name, lat, lng, holes:[{hole,par}] }` → the row; OSM via Overpass → match to our pars (+9 shift) →
  Mapbox satellite + `claude-sonnet-4-5` trace + number the rest → per-hole zoomed refine while the 48 s budget lasts →
  `ready` / `partial` (+ `pending…` = continue on the next request) / `failed`; `?diag=1` shows secret presence + Overpass health),
  `js/geobuild.js` (pure, tested), `js/geoload.js` (`loadGeo(course, onReady)`: built-in → `glb.geo.<key>` → table → function;
  called from Setup `pickCourse`/`loadCourse` and `loadRound`), `geo.js` `setGeo`/`geoKey`/`pixelToLatLng`, Rules sheet credit
  (`GEO_ATTRIBUTION`). Mock: `be.tables.course_geo`, route for the function (`be.geo.{down,osmDown,aiDown,calls}`),
  `tests/fixtures/geo.json` (fake Mesquite Hollow 18 greens, partial Cedar Bend). **Open:** the function saw no
  `MAPBOX_TOKEN`/`ANTHROPIC_API_KEY` secrets and Overpass was down — real Bridlewood / Indian Creek builds not yet verified.
  To redeploy the function: `deploy_edge_function` with index.ts + geobuild.js + geo.js (the app's files) + the stub geodata.js.
  **Stage 3b built Oct 22 night (NOTES.md §7b):** the model only marks greens + tee boxes; code numbers them by matching
  measured tee→green lengths to the card's per-tee yardages (`course.yards[i]`, now kept by `fromOpenGolf` and on the
  Twin Creeks built-in; `geobuild.fingerprint`/`fitFingerprint`/`numberHoles`, fit → `confidence`, > 25 yd off → hole
  left off). Function v5 deployed. Still unverified on a real course (secrets).
  Dev check page: `docs/design/yardages/geo-check.html` (also published as an artifact).
  **013 also removed the rotation strip from team Enter (live).**
  **Adding a course's greens (Nov 7, the way that works): `docs/design/yardages/NOTES.md` §9** — scorecard from the
  printed card into `js/courses.js`, then `NODE_USE_ENV_PROXY=1 node tools/osm-greens.mjs <course id>` (main
  OpenStreetMap API, hole-numbered greens + tees, checked against the card) → paste into `js/geodata.js`. Firewheel Lakes
  built in this way. The AI build is a fallback draft only. Mapbox + Anthropic secrets are set on the functions.
  **Coyote Ridge (Dec 4):** not in OpenGolfAPI and no OSM greens → built-in card + greens traced from Esri satellite
  tiles; holes 10–12 left out (routing ambiguous). NOTES.md §10 says how to finish them.
- Other open items (Oct 22): standings rework (ELO-style across games, needs design), `FLAGS.crewHandicaps`
  off until Andrew asks, practice rounds HXPY4 / B5PGH to delete in-app, neutral recap images,
  "hasn't entered" chip (awaiting handoff), multi-course club warning, merged branches
  `design/race-tabbar` + `design/crews` can be deleted.
