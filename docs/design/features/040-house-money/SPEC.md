# 040 · Bet Blitz: SPEC

Status: built in 8eb5268 (Dec 5, 2026; approved by Andrew Dec 4, "I like this a lot"). Folder name stays `040-house-money`. What's not built yet: ARCHITECTURE.md 13a "040".

**What it is.** A betting game for one foursome. Every hole after the warm-up you play one of the other three in a
matchup priced like a Vegas line, and you bet $1 on the other matchup, against a player. Money only ever moves
player to player. The rules are `BRIEF.md` §1 (current, "no house"); the line model is `BRIEF.md` §7 and `model/`.
This file is the screens. Where this file and the BRIEF disagree on a rule, the BRIEF wins; on a screen, this file wins.

## 1 · Where to look

| What | Where |
|---|---|
| Rules (stakes, timing, bets against a player, call-out, broke, end) | `BRIEF.md` §1 |
| Line formula (rating, hole difficulty, form), engine notes, data | `BRIEF.md` §7, `model/lines.mjs`, `model/line-sim.mjs` |
| Worked numbers the engine's unit test must reproduce to the cent | `node model/mock.mjs` |
| Every screen, tappable | `prototype.html` (published: https://claude.ai/artifact/Lj4Vp1ZvGZtT1R4A4T1hib). Frames are the home screen app on an iPhone 16, 393 × 852. Reference only: rebuild in the app's components. |
| Screenshots | `screenshots/00`–`21` (named below) |

Names in the prototype: Andrew (this phone), Sean, Mike, Chuck. Holes 2–3 = `mock.mjs` exactly; later holes are examples.

## 2 · What Andrew approved

### 2.1 Principles (apply to every screen of this game)
- **Pictures over words.** Andrew: "UI should be explanation always and not a bunch of words." Money is shown as
  coins/pills with the other player's initial, bars and marks; sentences only where nothing else works. No
  explanatory copy, no headlines that interpret ("Split decision" etc. were cut).
- **Money in is green.** Anything coming into *your* stack (a coin landing on you, a positive amount of yours, your
  bar when up) uses `cart-you` / `cart-you-text`. Money out is plain `text`. Never red (double bogey only), never
  amber for money. Other players' amounts are `text`.
- **The line is mono, signed, exact** (`+190`, `−110`, never rounded), always with the money beside it.
- Initials in avatars/pills are the player's real initial (never "Y" for you).
- Players see dollars only. No "chips", "pot", "house".

### 2.2 Setup → Pick a game (`01`, `02`)
- New option **Bet Blitz**, `EXACTLY 4`, one line: "Every hole, a matchup at a line. Bet on the other one."
- Picked, it grows in place: **Buy-in** segmented `$10 · $20 · $50 · $100` (default $20) with a hint
  ("$1 matchups and $1 bets, at the line. One rebuy."), **Bets** segmented `Shown before · After the hole` with a hint.
- A player without a handicap: an inline `warn` row "Chuck has no handicap. The lines need one." + Add; the button
  says "Add Chuck's handicap first" (`02`).

### 2.3 Today's game (`03`)
032's player, six slides, each a small scene where **coins move between players** (not text): buy-in · your matchup
at a line (Sean's coin flies to you) · your bet on the other matchup (your $1 goes on Mike, Chuck's $1.85 comes to
you) · everyone sees the bets (Chuck's losing $1 lands on you) · back-nine call-out · who pays whom. Slides run
1.6× 032's length; **press and hold pauses**, tap skips. (Andrew: spacing in the scenes needs a polish pass; fine.)

### 2.4 Enter (`04`–`08`) — 034's calm Enter, unchanged except:
- **Your card group = your matchup:** your card + your opponent's card (name outside, 034). Green rail on yours only.
  The quiet row = the other matchup (their scores, "· your $1" after the player you bet on). Warm-up: no matchup.
- **Match line** (under the title): `+190 vs Sean · win $2.90 · risk $1.53` = your matchup plus the bets against you
  (each is $1 you collect if you win, his line you pay if you lose). Line in `cart-you-text`.
- **Card labels:** right side = who bet on that player, as small avatar chips `[M] $1`. Opponent label shows his
  line. Bets hidden (setting): your label shows `[?] hidden`.
- **The next hole's bet takes Next hole's spot** until you bet or pass (`05`): a small card "**Hole 3** Par 4 ·
  your bet" with **Pass** on the right, then the two sides as 60px buttons lit green (tint-you + cart-you outline +
  glow-you, the screen's one lit thing): `Sean +120 / $1 wins $1.20`. One tap bets $1. A line that moved since that
  pairing last played adds "· was +185" (`06`). No amount control: bets are a flat $1.
- **Bet placed** (`07`): the card goes, Next hole comes back with one status line above it
  ("Hole 3 bet: $1 on Sean to win $1.20 · Change"; a lock icon once lines close).
- **Last call** (`08`): the hole's last score landed (maybe from another phone) and you haven't bet or passed →
  30 s countdown in the card header ("last call 0:29"); ends early when all four have bet/passed; then "no bet" and
  Next hole returns. Next hole tapped while undecided = the card stays (you must bet or pass, or wait it out).
- Home screen app (852 tall) fits with the regular yardage card. **Safari (659)**: yardage card compact (68px) and
  the next-hole card drops its header to one line above the sides. Enter never scrolls; pads unchanged.

### 2.5 The turn: full screen, three pages (`10`–`12`)
Plays when you tap Next hole after the hole's scores are in (034's slide still happens underneath). Like Switch it
up: kicker + "Hold to pause" top right, progress segments, **Play hole N** button. Each page ~7–12 s; **press and
hold pauses** (label reads "Paused"), tap skips to the next page.
1. **What it paid** (`10`): "You beat Sean." + "Your 3 to Sean's 4, net." Four avatars (you bottom center, green);
   **a coin flies for every dollar that moved** (green when it lands on you), ~1 s apart; the big total counts up
   as they land (green when positive); the item rows appear with each coin; "You're at $21.90 · up $1.90".
2. **The bets are in** (`11`): "You play Mike." Big tiles `You +110` v `Mike −110` (32px mono). Each bettor's
   initial **drops into the corner of the tile he backed**, one per second, bounce + a ring pulse (your own bet's
   initial in green). "The other match" below: `Sean +120 [A]` v `Chuck −120 [M]`. No column labels, no headline.
3. **What's riding on it** (`12`): the big tiles again, then two equal cards of coin pills:
   *Your matchup* — `You win: [M] +$1.10 [C] +$1 = +$2.10` / `Mike wins: [M] −$1 [C] −91c = −$1.91`;
   *Your bet · $1 on Sean +120* — `Sean wins: [C] +$1.20` / `Chuck wins: [C] −$1`; then **Best case +$3.30 /
   Worst case −$2.91** pills (best green).
Bets hidden: page 2 shows `?` in the tiles; page 3's matchup card has no bettor coins.

### 2.6 Back nine: the call-out (`13`, `14`)
- Eligible player (alone last, $5+ behind the leader, back nine): the next-hole card first asks
  "Hole 12 Par 4 · call out the leader" with `Call out Andrew / $1 wins $3.58` (green) and `Not this hole`; then the
  normal bet. A choice each hole (not automatic).
- The leader's phone, that hole: his own card label shows `Chuck called you out · $3.58` in `warn` (a
  what's-at-stake warning; the only amber in this game).

### 2.7 Broke (`15`, `16`)
- Out of money: one sheet "You're out of money" · `Buy back in · $20` (primary) · `Not now` (secondary).
- No rebuy left (Andrew approved the proposal): he keeps posting scores; his matchups don't count (opponent's money
  back), no bets. Enter: match line "No matchup this hole", no lines/chips on the labels, and where the bet card
  goes: a quiet row `$0  Scores only from here`, then Next hole.

### 2.8 Matches (`17`)
- **Top = a scorecard**, front and back nine: rows `Hole` (numbers), `Vs` (opponent initial), `Won` (cell: green
  `W`, grey `L`, `½` tie, ringed + glow = live hole, empty = to play, `–` warm-up); the Out / In column = your money
  on that nine (green when up).
- **Below = one row per hole**, newest first: hole number, opponent avatar, line, what it paid (green when +). The live
  hole row has a green outline and the bet chips on you. The next hole with its line already open shows movement:
  `+190 → +198`. Tap a played hole → it grows (027 grow card): your score v his as score marks, **coin pills for
  every dollar that moved** (`[M] −$1 [C] −91c`), and the other matchup's scores small.
- (Frame 8b = the earlier "by opponent" top, kept for reference only; not approved.)

### 2.9 Board (`18`) — and the same rows on Final and Watching
- No box. Kicker "Board · thru N". **One row per player, ranked**: avatar, name, money now (mono 12) on the left; a
  **horizontal bar from a dashed "Even" line** in the middle (right = up, left = down, length ∝ amount); the amount in
  its own right column. Yours green + glow. Tap a row → the existing round card (031 `sheets.player()`).
- **If it ended now:** who would pay whom, as `[S] $5.80 → (M)` coin pills (fewest payments).
- (Frame 9b = upright columns, kept for reference only.)

### 2.10 Final (`20`), card + recap (`21`), watching (`19`)
- Final: "You won the day", the result big (`number-xl`, green when up), "$32.40 back on your $20", the Board rows
  (measured from what each put in), **Who pays whom** as coin pills, "The app keeps the tab; it never moves money."
- 035 card: the money takes the match result's place (`+$12.40 · 1st of 4`). Recap line:
  "Bet Blitz at Twin Creeks. Andrew +$12.40, Sean +$2.60, Mike −60c, Chuck −$14.40."
- Watching: the live hole's two matchups (lines, bettor chips, scores), then the Board rows. No bet card.

## 3 · New patterns to flag (no new colors, sizes or type styles)
- **Coin pill** (`cn`): a pill with the other player's initial in a circle + a signed amount; green fill when the
  money comes to you. 44px (turn page 1 flying coin), 32px (cards, lists). The game's main visual unit.
- **Flying coin**: 44px coin animated from one avatar to another (760 ms, `cubic-bezier(.4,0,.2,1)`), fades on landing.
- **Avatar drop**: 28px initial dropping into a tile corner (750 ms overshoot) + a 2px ring pulse (900 ms).
- **Hold to pause** on full-screen sequences (turn, Today's game): pointer down > 180 ms pauses timers and CSS
  animations; release resumes; a tap advances.
- **Next-hole card** in Enter's foot: `surface-1`, `radius-xl`, header in the hole title's style at 22px is the one
  liberty (between `row` and `title`; use `title` 32 if that's preferred, it fits in the app height).
- **Diverging horizontal bar rows** around a dashed "Even" axis (Board, Final, Watching).
- Green for money in = `cart-you` because it is yours (README: green means you). Flag only.
Exact values for all of these are in `prototype.html`'s `<style>` (search `.cn`, `.fly`, `.av2.drop`, `.nextc`, `.hb`).

## 4 · Build notes
- **Engine:** pure `js/betblitz.js` (BRIEF §7): rotation `ROT` (pairings cycle every 3 holes after the warm-up, in
  play order), `line(a, b, hole, scoresSoFar)` with hole difficulty and form, `settle(hole)` → per-player items
  `{kind: matchup|bet|against, other, amount}` (the prototype's `settle()` is the shape the screens need: every
  item names the other player so the UI can draw a coin), stacks, call-out eligibility, short stacks, `settleUp()`
  (fewest payments). One unit test reproducing `model/mock.mjs` to the cent.
- **Game plumbing:** game id `betblitz`, `scoring.GAMES` entry (exactly 4), `playfor` row, Today's game model,
  `settings.betblitz = { buyIn, betsShown: 'before'|'after' }` with sensible defaults; old rounds unaffected.
- **Data:** bets, passes, call-outs, rebuys need storage: table(s) + SECURITY DEFINER RPCs (`place_bet`, `pass_bet`,
  `call_out`, `rebuy`), mirrored in `schema.sql` and `tests/mock-supabase.mjs`. The server decides when lines close
  (hole N's last score), refuses late bets, and hides other players' bets until close (or until the hole is scored
  with "after"). Lines can be computed client-side from scores (pure, deterministic); the server only needs the side.
  Additive SQL via `apply_migration`; anything destructive goes to Andrew as a snippet.
- **Offline:** a bet placed offline queues like a score; if it reaches the server after the lines closed it is
  refused and the phone shows "no bet" (toast). Last call runs on each phone from when it sees the last score.
- **Realtime:** bets arrive like scores (refetch on return + 20 s polling fallback); the turn's page 2 waits for
  the closed bets (show page 1 while loading).
- Touches score sync, the offline queue and the database → `npm run test:smoke031` before merging to `main`.
- Add a `RELEASES` entry in `js/whatsnew.js` ("Bet Blitz").

## 5 · Build order (if time is short, ship 1–6 and stop)
1. `js/betblitz.js` + test (mock.mjs to the cent).
2. Setup option + settings; game plumbing so a round can be created and scored with plain Enter.
3. DB: bets / passes / call-outs / rebuys + RPCs + mock; client wrappers + queue.
4. Enter: matchup group, match line, bettor chips, next-hole card (open / placed / last call / closed).
5. The turn (3 pages) incl. hold to pause.
6. Board (rows + if it ended now) and Final (who pays whom).
7. Matches (scorecard + hole rows + grow cards).
8. Call-out, rebuy, broke-no-rebuy.
9. Today's game slides, card/recap text, Watching.

## 6 · Still open
- Short stacks display ("+$1.50 (all he had)") is in the BRIEF but not drawn.
- Season standings for a Bet Blitz round; a points (no money) display. Not needed for the first ship.
- Today's game scene spacing polish.
