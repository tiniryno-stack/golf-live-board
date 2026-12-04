# 042 · Skins: SPEC

Status: built in 0111268 (live on main Dec 4, 36937e9). Steps 1–7 built; step 8 (two tee times checked on sim.html) not yet; the engine handles it and is unit-tested. Originally: designed Dec 4, 2026. Not yet approved by Andrew (he was away; the picks below are listed in §7
so he can overrule any of them). Build target: one afternoon, by reusing Bet Blitz (040).

**What it is.** A normal skins game. Everyone puts up $1 on every hole. Low score alone takes the hole. A tie carries:
the money stays and the next hole is worth more. Money only ever moves player to player, and the app only keeps the
tab. No lines, no bets, no warm-up, no rebuys, **no new tables**: everything is computed from scores + settings.

Andrew: "a normal skins game where everyone puts up $1 or something and then it pushes to the next hole, using all the
UI elements and concepts of Bet Blitz."

## 1 · Where to look

| What | Where |
|---|---|
| The game this is built from (principles §2.1, every component) | `../040-house-money/SPEC.md`, its `prototype.html`, `screenshots/` |
| The screens that differ from Bet Blitz, true size | `prototype.html` in this folder (393 × 852, the home screen app). Reference only: rebuild in the app's components. |
| Screenshots | `screenshots/01`–`08` (named in §3; `node shoot.mjs` retakes them) |
| Shipped code to copy from | `js/betblitz.js`, `js/screens/bbenter.js`, `bbturn.js`, `bbboard.js`, `css/betblitz.css` |

Names in the pictures: Andrew (this phone), Sean, Mike, Chuck. $1 a hole. The example round (the unit test must
reproduce it to the dollar):

| Hole | Net scores A · S · M · C | What happens | Hole is worth | Money |
|---|---|---|---|---|
| 1 | 5 · 5 · 6 · 6 | tie, carries | $4 | nothing moves |
| 2 | 4 · 5 · 4 · 5 | tie, carries | $8 | nothing moves |
| 3 | **3** · 4 · 4 · 4 | Andrew wins 3 skins | $12 | Andrew +$9, the others −$3 each |
| 4 | 5 · **4** · 5 · 6 | Sean wins 1 skin | $4 | Sean +$3, the others −$1 each |
| 5 | 4 · 4 · 5 · 5 | tie, carries | $4 | nothing moves |
| 6 | live | | $8 · 1 carry | |

Thru 5: Andrew +$8, Sean $0, Mike −$4, Chuck −$4. If it ended now: Mike $4 → Andrew, Chuck $4 → Andrew.

## 2 · Rules (decided)

- **Players:** 2 to 8, everyone on the round is in the one game. One foursome is the day-one path. With two tee times
  a hole settles when every player has a score on it and every earlier hole (play order) has settled; until then a
  phone shows what it knows (§3.3).
- **Net by default.** The hole goes to the low net score: strokes off the low man at 100%, placed by stroke index,
  exactly as the app already does (`handicapMode: 'offLow'`, `p.net`). Setting **Gross** compares `p.gross`. Nobody
  needs a handicap: no handicaps = everyone plays even. (Unlike Bet Blitz there is no "add a handicap first" gate.)
- **Stake:** each player puts up $1 on every hole (Setup: `$1 · $2 · $5`, default $1). The most anyone can lose is
  18 × the stake.
- **A skin** = one hole's money. Low score alone wins the hole's skin plus every skin carried into it. Each other
  player pays the winner `stake × skins on the hole`. With 4 players at $1, a hole with one carry is worth $8: the
  winner collects $2 from each of the other three (+$6), each of them is down $2.
- **A tie for low carries.** Nothing moves; the next hole is worth one more skin. No limit on carries.
- **Last hole tied:** the players tied for low on the last hole split what's riding. Each player who is not in the tie
  pays `stake × skins ÷ (players tied)` to each tied player, rounded to the cent. Everyone tied = nothing moves.
- A round finalized before the last hole: skins still riding are void (nothing moves). Only settled skins count.
- No validation rule (no "birdie or better"), no half strokes, no buy-in, nobody can go broke (the tab can go below zero).
- **Final = who pays whom**, fewest payments, with Bet Blitz's `settleUp()`.

## 3 · Screens

All of 040 §2.1 applies: pictures over words, coins and pills with the player's real initial, money coming to you is
green (`cart-you`), money out plain `text`, never red or amber for money, no new colors, sizes or type styles.

### 3.1 The one number, said two ways
- **The skin** is the money on the hole the way golfers say it: `players × stake × skins` ("Skin $8"). It is shown in
  plain `text`, never green: it isn't yours yet.
- **Your money** is what lands on you or leaves you: `+$6` (green) or `−$2` (plain). Every coin, the turn's big
  number, the Board and Matches' Out / In show your money.
- The **pot stack** (`sk-pot`, the one new visual): one small coin per skin riding on the hole, overlapped like a
  stack, newest on the right. `●` = this hole only, `●●●` = two carries. More than 5: five coins then `×7`.

### 3.2 Setup → Pick a game
- New option **Skins**, for 2 to 8 players, one line: "$1 a hole each. Low score alone takes it. Ties carry."
  Listed after 2v2 / Bet Blitz, before Everyone alone.
- Picked, it grows in place (the `gs-set` block Bet Blitz uses):
  **Each hole** segmented `$1 · $2 · $5` (sub-labels `each`), hint "Four of you: every hole is worth $4. Most you can
  lose: $18." (numbers follow the player count and the stake);
  **Scores** segmented `Net · Gross` (sub-labels `off the low man` / `no strokes`), shown only when at least one player
  has a handicap; hidden otherwise (everyone plays even).
- The button says what every other game says (`gameNext`); no handicap gate.

### 3.3 Enter — 034's calm Enter, unchanged except three small things (`01`, `02`)
The layout is the "Everyone alone" Enter as it is today: your card, the rest of your tee time as the quiet row that
grows in place. No bet card, no last call. Next hole works as normal. Nothing changes height, so Enter still never
scrolls (app and Safari).
- **Match line** (under the hole title, where Bet Blitz shows the line): pot stack + `Skin $8 · 1 carry`
  (no carry: `Skin $4`; two: `· 2 carries`). When you arrive on a hole that a tie just fed, the newest coin drops into
  the stack once (Bet Blitz's avatar drop, 750 ms).
- **When the hole's last score lands** (before anyone taps Next hole) the match line changes to the result:
  you won → `Yours · +$6` in green; someone else → `Sean takes it · $8`; tie → `Tied · carries to hole 7`.
  When someone else took it, `· skin` also follows the winner's name in the quiet row (where Bet Blitz writes
  "· your $1"). Your own card gets nothing extra: the line above it already says it.
- **Other tee time still behind** (5–8 players): the stack shows what is known and the text says
  `Skin $4+ · waiting on hole 4`. It fills in when their scores arrive.
- Browsing back to a played hole: the locked line adds the result (`Played · locked · Sean · $8` / `· carried`).

### 3.4 The turn: full screen, one page (`03`–`06`)
Plays when you tap Next hole on a hole that has settled (034's slide still runs underneath). Bet Blitz's turn shell:
kicker + "Hold to pause" top right, one progress segment, **Play hole N** at the bottom ("See the Board" after the
last hole). 7 s or longer; **press and hold pauses**; the button closes it. If the hole has not settled yet (the other
tee time is behind) the turn does not play, and it is not replayed later: Board and Matches have it.
- **Won** (`03` coins in the air, `04` landed). Kicker `Hole 3 · skin` (`· 3 holes` when carries came with it). Title "You won the skin." or
  "Sean won the skin." Sub: "Your 3 beat everyone." (add ", net" when strokes decided it; for someone else
  "Sean’s 3 beat everyone."). The scene: the other players across the top, you bottom center (green), as in Bet Blitz.
  **A coin flies from every other player to the winner**, about 1 s apart (600 ms apart with more than 4 players),
  each marked with what that player pays (`$3`). Coins that land on you are green; coins that leave you or pass
  between others are plain. The big number is **your money**, counting up as coins land: `+$9` green, or `−$3` plain.
  Under it one row of coin pills for your money (`[S] +$3 [M] +$3 [C] +$3`, or `[S] −$3`), then
  "You’re up $8 · 3 skins".
- **Carries** (`05`, `06`). Kicker `Hole 5 · no skin`. Title "It carries." Sub names who tied: "You and Sean both made 4."
  Same scene; **every player's coin drops into the next hole's number** (plain coins, nobody is paid). The label
  above the big number reads `Hole 6 is worth`, with the pot stack gaining a coin; the number counts `$4 → $8`.
- **Both end with the next hole's stakes** as Bet Blitz's Best case / Worst case pills, relabelled:
  `Win it +$6` (green) · `Lose it −$2`.
- **Last hole.** Won: as above, button "See the Board". Tied: title "You and Sean split it." (or "Sean and Mike
  split it."), a coin from each player outside the tie to each player in it; everyone tied: "Nobody takes the last
  one." and no coins.

### 3.5 Board, Final, Watching (`08`)
Bet Blitz's Board, same rows (`bbRows`): kicker "Board · thru N", one row per player ranked by money, the bar from
the dashed **Even** line, the amount in the right column, yours green. Under the name, where Bet Blitz shows the
stack, show the skins won (`3 skins`, `1 skin`, `–`). Tap a row → the round card, as today.
- Between the rows and "If it ended now": one line for what is riding, kicker `Hole 6` + the pot stack + `$8`.
- **If it ended now:** who would pay whom as coin pills (`bbPays`). Riding skins are not in it.
- **Final:** kicker "Skins · final", "You won the day" (or "2nd of 4"), your money big (green when up), "3 skins"
  where Bet Blitz says what came back on the buy-in, the rows, **Who pays whom**, "The app keeps the tab; it never
  moves money."
- Watching (not a player): the same Board, nothing green.
- Home's round line and the recap line follow Bet Blitz: `2nd · +$4`; "Skins at Twin Creeks. Andrew +$8, Sean $0,
  Mike −$4, Chuck −$4."

### 3.6 Matches (`07`)
Bet Blitz's scorecard, front nine and back nine, three rows:
- `Hole`: the hole numbers.
- `Won`: the **initial of the player who won the skin**. Your wins are the green filled cell (`bb-scc w`); another
  player's is the grey filled cell (`l`); **a carry is a `›`** in a muted cell with no fill, so a run reads
  `› › A`; the live hole is ringed with the glow; holes to play are empty; a split last hole is `½`.
- `$`: what the hole was worth (`4 8 12 4 4 8`, mono 12, no dollar sign, muted). Empty for holes not reached.
- The Out / In column = your money on that nine (green when up), as in Bet Blitz.

Below, one row per hole, newest first (Bet Blitz's `bb-hrow`): hole number, the winner's avatar (a muted `›` when it
carried), `$12` and, when carries came with it, `· 3 holes` in muted; on the right your money (`+$9` green, `−$3`
plain, `–` for a carry). The live hole is first, with the green outline and the pot stack. Tap a played hole → it
grows (027 grow card): everyone's score on the hole as score marks, the winner first, then the coin pills for your
money.

### 3.7 Today's game
032's player, four slides in Bet Blitz's pace (1.6×, hold to pause), built from the scenes Bet Blitz already uses:
1. "Everyone’s in for $1 a hole." · "Four of you: every hole is worth $4." (each player with `$1`)
2. "Low score alone takes it." · "Beat everyone on the hole and each of them pays you $1." (you `+$3`, the others `−$1`;
   with strokes in play add "Net: strokes off the low man.")
3. "Tie for low? It carries." · "Nobody wins it. The next hole is worth more, until someone takes one alone."
   (`Hole 4 $4` → `Hole 5 $8` → `Hole 6 $12`)
4. "Who pays whom." · "After 18 the app adds it up. It keeps the tab; it never moves money."

## 4 · New patterns to flag
- **Pot stack** (`sk-pot`): 16px coins (`surface-3`, 2px `bg` ring), overlapped 6px; 24px coins on the turn. Built
  from the existing coin look; no new color or size token.
- **Carry cell**: `›` in `text-muted` in a scorecard cell with no fill and no outline.
- **Coins to the number**: on a carry the turn's coins fly to the big number instead of to an avatar (same 760 ms
  flight as 040's flying coin).
- "Pot" is not said in the UI; the word on screen is **skin**.
Exact values: `prototype.html` `<style>`, the `/* 042 */` block at the end.

## 5 · Build notes: what to reuse

| Piece | New | Reuses |
|---|---|---|
| Engine | `js/skins.js` (pure, ~90 lines): `skSettings`, `isSkins`, `run`, `fromSnap`, `standings` | `r2`, `money`, `dollars`, `settleUp` from `js/betblitz.js` |
| Test | `tests/skins042.test.mjs` | §1's table to the dollar, a last-hole split, an unsettled hole with two groups |
| Plumbing | `scoring.GAMES` entry `{ id: 'skins', name: 'Skins', count: '2–8 PLAYERS', min: 2, max: 8 }`; `playfor.playFor` → `'skins'` when `settings.skins`; `gameName`, `gameChoices` (2 ≤ n ≤ 8), the how-it-works line; `app.isSkins()`, `app.sk()` (memo per snapshot) in `app.js` | the `betblitz` lines beside each |
| Setup | `skOf(s)`, a `skins` branch in `gameSettings`, action `setup-sk`; save `{ ...base, game: 'none', solo: false, pairs: false, rotationMode: 'fixed', rotation, handicapMode: 'offLow', allowancePct: 100, skins: skOf(s) }`; restore `s.game = 'skins'` when `settings.skins`; the label map | `optSeg`, `gs-set`, `gs-hint`; strip `skins` from other games' settings the way `betblitz` is stripped |
| Enter | `js/screens/skenter.js` (~50 lines): `skMatchLine`, `skQuietTag`, `potStack` | `enter.js` hook sites beside `bbMatchLine` (l. 619) and `bbQuietTag` (550); `ceCarts` and the card labels need no hook (the individual layout already fits) |
| The turn | `js/screens/skturn.js`: copy `bbturn.js`'s shell (`open`, `close`, hold to pause, `tick`, `draw`) with one page builder; call it where `showTurn` is called (`enter.js` l. 1294, 1298) | `.bb-turn`, `.bb-tp`, `.bb-prog`, `.bb-kick`, `.bb-hold`, `.bb-scene`, `.bb-pl`, `.bb-fly`, `.bb-big`, `.bb-cn`, `.bb-pills`, `.bb-at`, `.bb-play` |
| Board / Final | `js/screens/skboard.js`: `skBoard`, `skFinal`; branch in `board.js` beside `bbBoard` (l. 342) | `bbRows(app, R, { sub })` (add the `sub` callback: default = today's stack text; skins passes the skin count), `bbPays`, `bbResultLine`; the `bb-board`, `bb-kicker`, `bb-final-*` styles |
| Matches | `skMatches` in `skboard.js`; branch in `matches.js` beside `bbMatches` (l. 457) | `.bb-sc9`, `.bb-sch`, `.bb-scn`, `.bb-scc`, `.bb-sct`, `.bb-hrow`, `.bb-hcell`, `.bb-hcard`, `.bb-coins`; action `bb-hole` (or a twin `sk-hole`) |
| Today's game | `skins(snap, Y)` in `js/todaysgame.js`, `SHORT.skins` | the `meet` scene with `list` / `pairs`, `BB_PACE` |
| Home | a `skins` branch beside the Bet Blitz one in `home.js` (l. 93) | `standings`, `money` |
| Styles | a `/* 042 Skins */` block at the end of `css/betblitz.css` (`.sk-pot`, the carry cell, the coin-to-number target) | no new file, no index.html change |

**Engine shape** (mirrors `betblitz.run`, so the screens port line for line):

```
run({ ids, holes, order, score, stake }) →               score = { id: [18 × strokes | null] }, already net or gross
  { ids, n, stake, pos: [null, P…], result: { id: $ }, skins: { id: count }, thru, next, carry }
P = { pos, hole, par, complete, settled,
      carryIn,            skins carried into this hole (null while an earlier hole is unsettled)
      worth,              carryIn + 1
      pot,                n × stake × worth          ("Skin $8")
      each,               stake × worth              (what each loser pays)
      tied: [ids at the low score], winner: id | null, carried: bool, split: [ids] | null,
      items: { id: [{ kind: 'skin', other, amount }] },   every dollar names the other player (the UI draws a coin from it)
      delta: { id }, resultAfter: { id } }
fromSnap(snap) → run() with score = settings.skins.net ? p.net : p.gross, order = snap.order
```

**Data.** `settings.skins = { stake: 1 | 2 | 5, net: true | false }`, normalized with those defaults; absent on every
other round. `skSettings()` is the only reader. **No table, no RPC, no migration, no mock change, nothing in the
offline queue**: money is derived from scores on every phone, so it is always in step with the scorecard, and editing
a score re-settles the whole round.

**Tests / smoke.** `npm test` with the new unit test. The change adds hooks to Enter's Next hole path (score entry):
worth a `npm run test:smoke031` before merging to `main`. No database work.

Also: a `RELEASES` entry in `js/whatsnew.js` ("Skins"), ARCHITECTURE.md 13a, a CLAUDE.md section, and set this file's
status to "built in <commit>".

## 6 · Build order (to play today, ship 1–5 and stop)
1. `js/skins.js` + the unit test.
2. Plumbing + Setup option and settings: a Skins round can be created and scored (Board falls back to stroke play).
3. Board + Final (rows, riding line, who pays whom).
4. Enter: match line, pot stack, result line, `· skin` in the quiet row.
5. The turn (won / carries / last hole).
6. Matches (scorecard + hole rows + grow card).
7. Today's game slides, Home line, What's new, docs.
8. Two tee times: the "waiting on hole N" states, checked with `sim.html` (8 phones).

## 7 · Assumptions made while Andrew was away (each is one small change to reverse)
1. **Net by default**, strokes off the low man; Gross is a setting. No handicap needed to start.
2. **"Skin $8" is the whole hole** (it includes your own $2), because that is how the game is talked about; every
   coin and total shows your own money instead (`+$6`). The other way round ("Skin $6" = what you'd win) is a
   one-line change in `skMatchLine` and the Matches `$` row.
3. **A tied last hole is split** by the players tied for low. Alternatives: money back (nobody wins it), or a
   setting. Money back = delete the split branch in `run`.
4. **2 to 8 players, one game across tee times.** If two tee times feel slow (the hole waits for both groups), limit
   Setup to one group with `max: 4` in `GAMES` / `gameChoices`.
5. **$1 · $2 · $5**, default $1; no cap on carries; no "birdie or better" rule.
6. A Skins round does not score Season standings points (same as Bet Blitz today).
7. The turn is one page, not three: there are no bets to reveal, so what's riding next sits at the bottom of the
   same page.

## 8 · Still open
- The 035 card and the recap image for a money game follow whatever 040 does (040's own card line is not wired yet).
- Today's game scene spacing: the polish pass 040 §6 already lists covers these slides too.
- The turn for a hole that settles late (two tee times) is skipped, not queued.
