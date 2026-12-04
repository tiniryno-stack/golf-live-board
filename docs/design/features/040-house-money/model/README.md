# 040 · The model behind the rules

Monte Carlo runs that chose House Money's rules (Dec 4, 2026). Plain Node, no dependencies:
`node docs/design/features/040-house-money/model/v1.mjs`. Each prints plain-English lines.

**The score model.** Calibrated on the group's real rounds in the app (36 player-rounds): +1.39 a hole on average
(best +0.22, worst +3.17), per-hole spread about 1.0, two players tie a hole 26% of the time. The simulated foursome
shoots about 11 / 20 / 27 / 36 over, strokes off the low man by stroke index. A hole's score is the player's level
plus normal luck, rounded.

| File | What it answers |
|---|---|
| `v1.mjs` | **The agreed rules as one model** (its defaults). Headline numbers, the catch-up cap, when the catch-up switches on. |
| `mock.mjs` | Two worked holes, a call-out and the end-of-round split, to the cent. The prototype and the engine's unit test use these numbers. |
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
| The group is the house, pot split by chips | Paid out always equals paid in. A chip ends worth $0.79 to $0.98 (lowest seen $0.64). |
| Doubters pay half | Neutral: about $3 a round to each player, no exploit, same fairness and drama. Kept for the feeling. |
| Catch-up: back nine, alone in last, $5+ behind, $1 of new money, a win pays double, cap $5 | Last at the turn → top two: 18% to 26%. Winner changes after 15: 24% to 33%. Best golfer still wins 77%. New money alone, without the better payout, did nothing (21%). Back nine only gives the same lift as every hole with 9 call-outs instead of 15. The $5 cap changes nothing measurable. |
| Throwing to reach last doesn't pay | Honest: even money, wins the day 24%. Slipping into last: −$2.43, 19%. Diving early: −$6.77, 11%. True even with a triple payout. |
| Spite throws are small | Costs the thrower $2.60 a round and 3 points of his own win chance; the victim loses at most his $1 bet. First beats second by under $1 in 9% of rounds. Hence "bets shown before" as the default, "after" as the setting. |
| No "Double it" call-out, no back nine worth double | More players going broke, no extra drama. |

## Limits of the model

- Simulated players bet every hole at random and always use the catch-up. Real players will pick spots.
- Betting has no skill in the model because the lines are exactly right. Real lines will be off for a while (typed
  handicaps), which gives sharp players an edge until ratings settle.
- One foursome only. Five to eight players is not modelled.
