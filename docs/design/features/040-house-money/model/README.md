# 040 · The model behind the rules

Monte Carlo runs that chose the rules of Bet Blitz (working name: House Money) (Dec 4, 2026). Plain Node, no dependencies:
`node docs/design/features/040-house-money/model/v1.mjs`. Each prints plain-English lines.

**The score model.** Calibrated on the group's real rounds in the app (36 player-rounds): +1.39 a hole on average
(best +0.22, worst +3.17), per-hole spread about 1.0, two players tie a hole 26% of the time. The simulated foursome
shoots about 11 / 20 / 27 / 36 over, strokes off the low man by stroke index. A hole's score is the player's level
plus normal luck, rounded.

| File | What it answers |
|---|---|
| `v1.mjs` | **The rules as one model.** Its last section, "THE RULE NOW", is the game as agreed (no house, $1 matchup); the defaults above it are the first brief's house version, kept for the comparisons. Headline numbers, the catch-up cap, when the catch-up switches on. |
| `mock.mjs` | The rule now, worked to the cent: the warm-up, two holes, a bad hole, a call-out and the ending. The prototype and the engine's unit test use these numbers. |
| `line-sim.mjs` | How the line should use hole difficulty and today's form: what a perfect bettor makes against each version of the book. |
| `lines.mjs` | What the lines look like for an uneven foursome, and how far a hot nine moves one. |
| `cheat.mjs` | Can a cheat beat honest play? Throwing to reach last place; spite throws. |
| `golfbet.mjs` | Does good golf beat lucky betting? Matchup size against bet size. |
| `tree-sim.mjs` | The decision tree: pot or matchup as the every-hole stake, what you can bet on, bet size, add-ons, the first catch-up tests. |
| `house-sim.mjs` | History: "the group is the house" with open betting. Why lines must close before tee shots; why the line can't trust a typed handicap. |
| `callout-sim.mjs` | History: the first idea (person-to-person call-outs with duck / double). |

## What decided each rule

| Rule | Why (numbers from the runs) |
|---|---|
| Net scores **and** a line | Gross with no line: the best golfer +$5 a round, the worst −$8. Net is fair over a round but a single hole is lopsided (the player getting the stroke wins 50% to 22%). Gross with only a line: the favorite risks $6.59 on a typical hole and $14.45 on one in ten. |
| The every-hole stake is a matchup, not a pot | A low-net pot tilts to the higher handicaps; the matchup at the line is even for all four, with more lead changes (3.1 against 2.0). |
| Bet only on the matchup you're not in | Same swings and drama as betting on anything; removes betting on or against yourself. |
| Matchup $2, bets capped at $1 | Golf is 89% of the result; the best golfer of the day wins the money 81%. At $1 / $2 the luckiest bettor wins it 67%. |
| Lines close before the hole | A bettor who waits for tee shots took +$18 a round from the group. Closed first: zero. |
| The line learns from real rounds | A golfer 3 strokes better than his typed handicap made +$4 a round; watching only the round in progress barely helped. |
| **No house: you bet against the player, $1 matchup** | Andrew's pick (Dec 4). The first brief's house paid winners in full but kept half of a losing dollar, so it ended about $12 down a round: a stack dollar worth 87c (pot split by chips) or $3 each at the end (split evenly). No house gives the same numbers with nothing to settle. The matchup is $1 because a player's hole now carries up to two bets as well; at $2 it was too big (8.4% broke). See the money table below. |
| Doubters pay (now the whole dollar, to the player they doubted) | In the house version: half, neutral, about $3 a round to each player. With no house the doubted player covers the bet, so he keeps all of a losing one. |
| Catch-up: back nine, alone in last, $5+ behind, $1 of new money, a win pays double, cap $5 | Last at the turn → top two: 18% to 26%. Winner changes after 15: 24% to 33%. Best golfer still wins 77%. New money alone, without the better payout, did nothing (21%). Back nine only gives the same lift as every hole with 9 call-outs instead of 15. The $5 cap changes nothing measurable. |
| Throwing to reach last doesn't pay | Honest: even money, wins the day 24%. Slipping into last: −$2.43, 19%. Diving early: −$6.77, 11%. True even with a triple payout. |
| Spite throws are small | Costs the thrower $2.60 a round and 3 points of his own win chance; the victim loses at most his $1 bet. First beats second by under $1 in 9% of rounds. Hence "bets shown before" as the default, "after" as the setting. |
| No "Double it" call-out, no back nine worth double | More players going broke, no extra drama. |

## Hole difficulty and form (`line-sim.mjs`, Dec 4)

The group's 648 scored holes: on the six hardest holes (stroke index 1–6) golfers score about 0.2 over their own
average, on the six easiest about 0.15 under; scores spread about 10% wider on the hard ones. That is roughly 2.7% of
a golfer's own average per stroke-index step.

| The book | A perfect bettor makes | Matchups tilt |
|---|---|---|
| Handicap + strokes only | $1.40 a round | about 50c a round between golfers |
| + form, every hole counted the same (the first brief) | $0.96 | about 50c |
| Hole difficulty + form measured against the hole | $0.00 | none |
| Same, one hole counts 2 strokes at most | $0.01 | none |
| Same, reacting harder (t = 0.3) | $0.71 | none |
| Reacting much harder (t = 0.45) | $1.85 | none |

Chosen: hole difficulty, form against the hole, a 2-stroke cap, t = 0.3. The size of a real "today" (t = 0.2 in the
model) is an assumption, not measured: five rounds are too few.

## Three ways to run the money (`v1.mjs`, Dec 4)

Each player bets every hole, so there are 68 bets a round. With doubters paid half, the house pays winners in full
but keeps only half of each losing dollar, so it ends about $12 down every round.

| | Usual night | Broke | Best golfer wins | What players see at the end |
|---|---|---|---|---|
| Chips, pot split by chip count (the first brief) | −$17 to +$16 | 1.2% | 77% | a chip worth about 87c |
| The house split evenly: dollars, a quarter of its result each | −$18 to +$18 | 1.2% | 77% | "the house is down $12: $3 each" (usual range $2 to $24 down) |
| Split evenly, doubters pay nothing | −$17 to +$16 | 1.5% | 78% | the house about even (each ±$3) |
| No house, $2 matchup, $1 bets | −$23 to +$22 | 8.4% | 84% | nothing |
| **No house, $1 matchup, $1 bets (the rule)** | −$16 to +$16 | 1.4% | 77% | nothing |

No house = the player you bet against covers your bet and keeps your dollar if you lose. With the matchup at $1 it
matches the house game on every number and needs no chips, pot split or end-of-round adjustment. Andrew picked it Dec 4.
A typical hole moves a player $2; his worst 1 hole in 100 costs $7.06+, his best wins $6.07+.

## Limits of the model

- Simulated players bet every hole at random and always use the catch-up. Real players will pick spots.
- Betting has no skill in the model because the lines are exactly right. Real lines will be off for a while (typed
  handicaps), which gives sharp players an edge until ratings settle.
- One foursome only. Five to eight players is not modelled.
