# 040 · House Money: design brief

Status: brief for the design session (Dec 4, 2026). Rules agreed with Andrew in the thinking session; nothing is
designed or built. "House Money" is a working name: Andrew hasn't picked one.

**What this is.** A new game for a foursome. Everyone plays their own ball and buys in. Every hole you
have a head-to-head matchup priced like a Vegas line, and you bet on the other matchup. The group is the house.
The rules below were chosen by simulation (`model/`, results in `model/README.md`); the design session does not
reopen them. It designs how the game looks and feels in the app, as a prototype Andrew can tweak, and then writes the
SPEC.md the engineer builds from.

**Changes since the first brief (Dec 4, from the design session with Andrew).**
- **Bets are a flat $1** (no smaller amounts). §1.2, §1.6.
- **The line uses hole difficulty** and measures today's form against the hole. §1.3, §7. Andrew asked for this.
- Decided on the prototype: on Enter the bet takes Next hole's spot until you bet or pass; the turn is a full-screen
  card; broke with no rebuy left = scores count, matchups void, no bets (§6.2).
- **The house is the four of you, split evenly** (Andrew, Dec 4, on the prototype; replaces the pot split by chip
  count). Every number is a real dollar all round. §1.5. The model's numbers hold (§1.7).
- **Proposed, waiting on Andrew: drop the house** (§1.8). The even split still leaves a house result to share out at
  the end, about $3 each in a typical round. A version with no house gives the same game on every number with nothing
  to share out. Do not design it until he says yes.

**Deliverable.** `prototype.html` in this folder (true-size phone frames, dark, the patterns of earlier prototypes
such as `039-home-deck/prototype-v7.html` and `034-enter-turn-sideways/prototype.html`), published as an artifact so
Andrew can open it on his phone and comment. Tappable where §4 says so. After Andrew approves: `SPEC.md` + screenshots.

## 1 · The rules (agreed, do not redesign)

Dollar figures are for the default $20 buy-in. Everything scales with the buy-in (§1.6).

### 1.1 Before the round
- Exactly four players, net scores (handicap strokes by the hole's stroke index, off the low man, as the app does today).
- Everyone buys in for **$20**: that is his stack, in real dollars. Go broke: one **rebuy** for another $20.
- **The first hole played is the warm-up.** Nothing counts on it.

### 1.2 Every hole after the warm-up (17 holes)
1. **Your matchup.** The four split into two matchups; the pairing rotates every hole so you face each of the other
   three in turn (three pairings, cycled). It plays automatically at the line:
   **the underdog risks $2 and wins $2 × the line; the favorite risks $2 × the line to win $2.**
   Lower net score wins. A tie is money back.
2. **Your bet.** One bet of exactly **$1** on either player in the matchup you are *not* in. You bet against the
   house at that matchup's line. Passing is allowed. You can never bet on or against yourself.
3. **Timing.** The lines for hole N+1 open when hole N−1 is fully scored (so: while you play hole N) and close when
   hole N's scores are all in. The first lines (for the second hole) open during the warm-up hole.
4. **Bets are shown** to everyone when the lines close, before the hole is played. Setting: hide them until the hole
   is scored (for groups where people throw holes out of spite). Default: shown before.
5. **Doubters pay.** A losing bet's dollar is split: half to the player the bettor bet against, half to the house.
   A winning bet is paid by the house. A tie returns the bet.

### 1.3 The lines
- The app prices every matchup: each player's rating, who gets a stroke on that hole, and how each is scoring today.
  The rating starts as the typed handicap; real rounds in the app replace it as they build up (about half the weight
  after 1 round, three quarters after 3).
- **Hole difficulty counts.** A golfer is expected to score worse on a hard hole and better on an easy one (the
  hole's stroke index; later the hole's own scoring history). Today's form is how he is scoring **against what each
  hole expected of him**: a bogey on the easiest hole hurts a good golfer's line more than a bogey on the hardest.
  One hole can count for 2 strokes at most, so a blow-up doesn't swing the lines; a run of holes does.
- Shown Vegas-style as **exact** numbers, mirrored, no house cut: `Andrew +220 · Sean −220`. Never rounded to tens.
- The workings are **not explained to players** (Andrew wants the mystery). Lines visibly move during the round.
- Typical lines for an uneven foursome run from about ±115 to ±230; the most lopsided hole is about ±380.

### 1.4 Catch-up (back nine only)
- A player who is **alone in last and $5 or more behind the leader** when the next hole's lines open may **call out
  the leader** for that hole, whoever either of them is matched with. It is on top of the regular matchups.
- He puts up **$1 of new money** (added to what he is in for, like a small rebuy). He has to beat the leader on the hole.
- A win pays **double the line**, out of the leader's stack, never more than **$5**. A loss gives his dollar to the
  leader. A tie returns it. The leader cannot decline.

### 1.5 The end
- **The house is the four of you.** It pays winning bets and collects the house half of losing ones. At the end its
  result is split evenly: a quarter each (cents shared out so the round sums to zero).
- A player's result = his stack − everything he put in (buy-in, rebuy, catch-up dollars) + his quarter of the house.
  Stacks are real dollars all round; nothing is scaled.
- **Expect the house to finish down.** It pays winners in full but keeps only half of a losing dollar, over 68 bets
  a round: typically **$12 down, so $3 each** (usual range $2 to $24 down, 50c to $6 each). It is almost never up.
  The prototype's example ending and the Board's running "the house is at" line should show that, not a house in
  profit. One consequence: a player can finish a few dollars past his buy-in.
- The app keeps the tab and shows who pays whom. It never moves money.

### 1.6 Scaling and settings
- Buy-in is picked in Setup. Matchup unit = buy-in ÷ 10. The bet = buy-in ÷ 20. Catch-up stake = buy-in ÷ 20, its
  cap = buy-in ÷ 4, its gap = buy-in ÷ 4.
- Settings: buy-in · bets shown before / after the hole. Nothing else is adjustable.

### 1.7 What the numbers say (40,000 simulated rounds, `model/v1.mjs`)
| | |
|---|---|
| A usual night | −$18 to +$18 |
| Goes broke | 1.2% of player-rounds |
| Best golfer of the day wins the money | 77% |
| Last at the turn finishes top two | 28% |
| The winner changes after hole 15 | 33% |
| Lead changes per round | 3.8 |
| The favorite risks, on a typical hole | $3.49 (1 hole in 10: $4.63+, most $7.62) |
| The leader loses a catch-up call-out | about 3 a round, usually $2 |
| The house at the end | $12 down ($2 to $24), so $3 each |

`model/mock.mjs` prints two worked holes with every dollar that moves; use its numbers in the prototype so the
screens add up.

### 1.8 Proposed, waiting on Andrew: no house

Same game, simpler money. Tested in `model/v1.mjs` ("NO HOUSE"): the headline numbers match §1.7.
- **You bet against the player, not the house.** Your $1 on Andrew is against Sean: if Andrew wins, Sean pays you
  $1 × the line; if Sean wins, he keeps your dollar. (So doubters pay the player they doubted the whole dollar.)
- **The matchup itself drops to $1** at the line. With up to two bets riding on it, a hole between two players is
  worth $1 to $3 at the line: the same size as today's $2 matchup plus bets.
- No house result to share out. Every amount on screen is real dollars that came from a
  named player, and nothing is adjusted at the end. The buy-in is your stack: you can't lose more than it.
- Everything else in §1 is unchanged (rotation, timing, the reveal, lines, catch-up, rebuy).

| | House, split evenly (§1.1–1.5) | No house |
|---|---|---|
| A usual night | −$18 to +$18 | −$16 to +$16 |
| Goes broke | 1.2% | 1.4% |
| Best golfer of the day wins the money | 77% | 77% |
| Last at the turn finishes top two | 28% | 28% |
| The winner changes after hole 15 | 33% | 34% |
| A player's worst holes (1 in 20 / 1 in 100) | $4.49 / $6.58 | $4.49 / $7.06 |
| End-of-round adjustment | each pays about $3 for the house | none |
| Most a player can lose | his buy-ins plus his house quarter | his buy-ins |

## 2 · What stays as it is

Andrew: the game leans on the UI the app already has.
- **Enter keeps every convention**: the calm Enter (034): hole title, match line, yardage card, one card per player
  with the name outside, the pads, first tap = par, Next hole waits for every score, ◀ ▶ and the grid, entering for
  the rest of your tee time, the hole turn (only the cards slide). This game may *add* to the screen; it does not
  change how a score is entered.
- **Scorecard tab**: no change.
- **Tab bar, ‹ Home, name pill, ⋯ menu, sheets, toasts, Today's game player, Setup's steps, the lobby**: reuse.
- **Matches and Board are per game** (031: `js/screens/play031.js`). This game needs its own of each: the two big
  design jobs here.
- Design system: `docs/design/design-system/` (README rules, tokens, components). No new colors, sizes or type
  styles; flag anything that needs a new token or pattern. Your side is green; **red means double bogey only and
  amber means a warning only**, so losing money cannot be red or amber. That needs an answer inside the system.
- Phone sizes: 393 × 659 and 402 × 681. Enter must not scroll.

## 3 · The hole loop (the core of the design)

On hole N a player has, in order:
1. **His matchup for this hole**: who, the line, what he risks and can win, and who bet for and against him.
2. **Score entry**, as today.
3. **His bet on hole N+1's other matchup**: open all hole, closes when hole N's scores are in.
4. On the back nine, when it applies: **call out the leader** for hole N+1 (or see that he has been called out).
5. **The turn**, when the last score goes in: what hole N paid (matchup, bet, doubters, catch-up) and his new value,
   then **the reveal** for hole N+1: his next matchup and who bet on whom.

The budget: beyond entering scores, **about 15 seconds of phone per hole**, one decision (the bet), two taps.
The bet must not be forgettable and must not nag.

Things the design has to solve here:
- **Where the bet lives** on Enter without pushing the pads under 80px or making Enter scroll.
- **The player who hasn't bet when the last score goes in.** Anyone in the foursome can enter everyone's scores, so
  one phone can close the lines for all. Proposal to try: when the hole's last score lands, a phone that hasn't bet
  or passed gets a short last call (about 30 seconds), then the lines close. Find something better if you can.
- **The turn** carries a lot (result, then reveal) on top of 034's hole slide. It has to read in a glance and never
  block entering the next hole's scores.
- **The line as an object**: `+220` / `−220`, plus what it means in money ("risk $2 to win $4.40"). Most of the
  group has never read American odds. The line stays mysterious; the money at stake must be obvious.
- **Line movement**: showing that a line moved since last hole, without explaining why.
- **A beaten favorite can lose about $5 on one hole.** The risk has to be visible *before* the hole, not a surprise.

## 4 · Screens for the prototype

True size, dark. ★ = tappable in the prototype; the rest are states to look at.

| # | Screen | Notes |
|---|---|---|
| 1 | Setup → game step | The game as an option for exactly 4 (`scoring.GAMES` list, GameOption), buy-in picker, bets shown before / after. Handicaps are required: say what happens when one is missing. |
| 2 | Today's game slides | 032's player: one small scene + one headline per slide. About six: the buy-in · your matchup and the line · your bet on the other matchup · everyone sees the bets, doubters pay · the back-nine call-out · the house is the four of you. |
| 3 | Enter, warm-up hole | No matchup. The first bet slip is open. |
| 4 ★ | Enter, a front-nine hole | Matchup line, who doubted / backed you, pads, the next-hole bet: not placed → picking → placed → last call → closed. |
| 5 ★ | The turn | Hole result (won as underdog, lost as favorite, tie) → reveal for the next hole. With bets hidden (the setting): what shows instead. |
| 6 ★ | Enter, back nine, last place | The call-out: available → made. And the leader's phone: called out, what he risks. |
| 7 | Broke | The rebuy. And broke with no rebuy left (§6). |
| 8 | Matches tab | This game's version: the rotation (who you face on each hole), every hole's matchups, lines and bets, your record and what each hole paid. |
| 9 | Board tab | Standings in dollars. For each player: value now, up / down on the day, how much came from golf and how much from bets. The house's position. Tap a player → the existing round card. |
| 10 | Final | Final standings, who pays whom, and what 035's scorecard card and the recap say for this game. |
| 11 | Watching (not playing) | What a spectator sees: lines and bets, no bet slip. |

## 5 · Voice and copy

- Plain English, short (design system → Voice). Say "bet", "line", "matchup", "the house", "buy back in". Not "wager",
  "odds boost", "ledger", "chips" (players see dollars).
- Working words to settle with Andrew: the game's name, "call out the leader", "doubted you", "warm-up hole".
- Tee times are never "Group 1" (irrelevant here with one foursome, but don't introduce it).
- Money is display only. Somewhere quiet (Rules sheet), one line: the app keeps the tab and never moves money.

## 6 · Open: ask Andrew, don't guess

1. The game's name.
2. ~~Broke with no rebuy left.~~ **Decided (Dec 4):** he keeps posting scores, his matchups are void (money back to
   the opponent) and he can't bet. Rare (about 1% of player-rounds go broke even once).
3. **Short stacks.** A player can only lose what he has, so a winner may collect less than the line says. How much of
   that to show.
4. Whether the catch-up call-out is automatic every eligible hole or a choice each hole (the model assumes it is
   always used; a choice is more fun and costs a tap).
5. Does a round started with this game appear in Season standings, and as what.
6. Dollars only, or a "points" display for groups that don't play for money.
7. Starting on hole 10: "back nine" for the catch-up means the second nine *played*.

## 7 · For the engineer, later (not the design session's job)

- New pure module (working name `js/housemoney.js`): rotation, `line(a, b, hole, scoresSoFar)`, settle a hole, the
  house's running result and its even split, catch-up eligibility, who pays whom. Everything is derived from scores + bets + rebuys + call-outs; nothing
  else is stored. One unit test file that reproduces `model/mock.mjs` to the cent.
- The model's line (starting point, `model/line-sim.mjs`, book 6): a golfer's level `m` = expected strokes over par
  per hole, from the rating. On a hole with stroke index `si` he is expected to score `m × (1 + 0.027 × (9.5 − si))`
  with spread `(0.75 + 0.2·m) × (1 + 0.012 × (9.5 − si))` (both measured on the group's 648 scored holes). The
  difference between two players is treated as normal with variance `sd_a² + sd_b² + 1/6`; win = net difference
  under −½, tie within ±½; the line is win ÷ (win + lose). **Today's form:** each hole played gives a miss = score −
  what that hole expected of him, clamped to ±2; `m` is shifted by `n·t² ÷ (n·t² + 1)` of the average miss over the
  `n` holes played, with `t = 0.3`. (`t = 0.2` is the honest value; 0.3 makes the lines move about half as much
  again and gives a perfect bettor about 70c a round. Ignoring hole difficulty gives him $1.40 and tilts the
  matchups by about 50c a round.)
- New data: bets, call-outs, rebuys (tables + SECURITY DEFINER RPCs, mirrored in `schema.sql` and the mock). The
  server must decide when lines are closed, hide bets until then, and price the bet itself or check the phone's price.
- Touches score sync, the offline queue and the database: smoke-run territory. A bet placed offline needs a rule.
- Game id, `scoring.GAMES` entry (exactly 4), `playfor`, Today's game model, recap, locker card, `RELEASES` entry.

## 8 · How Andrew works

Voice notes, plain-English answers, short summaries. He tests on his phone. He decides by seeing options side by
side at true size, and says "yes I like this" or what's off. Bring him choices, not questions about tokens.
