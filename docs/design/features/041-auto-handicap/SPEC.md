# 041 · Auto handicap: SPEC

Status: designed Dec 4, 2026, ready to build. Not yet approved by Andrew (he was away; the picks are listed in §7).
Build target: about two hours. Second in line after 042 Skins.

**What it is.** An **Auto** button wherever a handicap is typed. It works the player's handicap out from the rounds
they have finished in the app and fills the box. The number stays editable. It belongs to the person, not to a game or
a crew, so it follows them into every game's Setup.

Andrew: "an auto generate handicap button on the player's handicap, whenever you enter handicaps at the beginning of
any game's setup, or in settings, that generates the handicap from their previous rounds; it should carry across games."

## 1 · What's decided

- **Pure calculation on the phone, no database change.** The rounds are already readable (rosters carry `personId`,
  every hole's strokes are in `scores`, the course is saved on the round with its tees). Nothing new is stored on the
  server; the result is cached on the phone.
- **The method is the World Handicap System's**, simplified: score differentials from the last 20 rounds, the best few
  averaged (§3). It is an estimate, not an official index: the UI never says "Handicap Index", only "Auto" and
  "from 5 rounds".
- **Two numbers.** The *index* (one decimal, e.g. `15.2`) is the player's level and is the same everywhere. The
  *strokes* that go in the box are whole: the index converted for today's course and tee (`15` at Twin Creeks Blue,
  `20` at Firewheel Lakes Blue). The app's handicap field stays what it is today: whole strokes over 18 holes.
- **It always shows what it used**: "15.2 from 5 rounds".
- **Tapping fills, never saves by itself.** The organizer still confirms with Done / Save as today, and can change it.
- **Rounds needed:** 3 or more = the normal number. With 1 or 2 rounds it still offers a number, marked **rough**.
  No finished round = the button is off and says so. A guest with no `personId` gets no button.
- **Which rounds count:** every finished 18-hole round in any game (stroke play, 2v2, Bet Blitz, Skins, the cups), any
  crew, not practice rounds. "Finished" is the locker's rule, reused as is (`locker.personRounds`): the round is
  finalized or its day has passed, the card has 18 valid pars, and the player has all 18 scores.

## 2 · Screens

Reuse only: the existing sheet, `btn`, `link-btn`, `meta`, `hcp-pill`. No new colors, sizes or type styles. Nothing
here is green (green means you); the button is a plain secondary button.

### 2.1 Setup → Players → the handicap sheet (the main place)
The sheet stays as it is (title, big stepper, "Use full / No strokes", Done). One row is added between the stepper and
the segmented control:

```
          −        15        +
              was 16 last round

  [  Auto · 15                          ]      ← secondary button, full width
   15.2 from 5 rounds                          ← meta line under it

  ( Use full | No strokes )
  [ Done ]
```

- Tap **Auto · 15** → the stepper shows 15 (same as typing it). The button then reads `Auto · 15` with a check, until
  the number is changed again.
- States of the row:
  | State | Button | Line under it |
  |---|---|---|
  | Loading | `Auto` with the small spinner, disabled | "Looking at past rounds…" |
  | 3+ rounds | `Auto · 15` | "15.2 from 5 rounds" |
  | 1–2 rounds | `Auto · 11` | "Rough: only 2 rounds so far" |
  | No finished round | `Auto`, disabled | "No finished rounds yet" |
  | Offline / couldn't load | row hidden | (the sheet is exactly today's) |
  | Guest (no `personId`) | row hidden | |
- Today's course has no rating for the tee → the strokes are the index rounded; the line is unchanged.

### 2.2 Setup → Players → the list
- The `Hcp` column header gains a small **Auto** link (`link-btn`) on its left: "Auto" fills every *blank* handicap
  that has a number ready, in one tap. It never overwrites a number already there. Toast: "Filled 3 handicaps from
  past rounds." Hidden while nothing is ready or nothing is blank.
- A blank pill still says `Add`. (No ghost numbers in the list: one new thing at a time.)
- Bet Blitz's "Chuck has no handicap. The lines need one." row keeps its **Add** link; it opens the same sheet, where
  Auto is one tap.

### 2.3 Host → Handicaps ("Everyone's handicap", the lobby editor)
- Each row: the name, then a small `Auto 15` link (`link-btn`, mono number) just left of the input. Tap = the number
  is typed into the input (it counts as typed: "N still to set" updates).
- One **Fill the blanks** link above the list, same rule as §2.2.
- Host → a player's sheet → "Handicap · 12" (`lobby-hcp`): the same full-width `Auto · 15` button and line as §2.1,
  under the input.
- The Replace / Add a player sheet (`lr-hcp`) does not get it in this pass (the person is often brand new).

### 2.4 Not in this pass
A read-only "Handicap 15.2 · from 5 rounds" on the Passport profile and on the crew list (today behind
`FLAGS.crewHandicaps`) is the natural next step and needs no new data. Flagged, not designed.

## 3 · The calculation (`js/handicap.js`, pure)

For one person:

1. **Rounds:** `locker.personRounds(rows, personId, today)`, oldest first; keep the **last 20**.
2. **The tee a round was played from** (rating + slope), first that works:
   a. `event.course.tee` when it has a `rating` and a `slope`;
   b. else the tee in `event.course.tees` with the same name as the tee on this person's nearest other round
      (they played Blue last time → Blue);
   c. else the tee in `event.course.tees` nearest 6,300 yards that has a rating and a slope;
   d. else no rating: use `rating = par total`, `slope = 113` (the differential becomes gross − par).
3. **Adjusted gross** (a blow-up hole shouldn't set the handicap), two passes:
   - pass 1: each hole counts at most **par + 5**; work out the index from that (steps 4–5);
   - pass 2: each hole counts at most **net double bogey** = par + 2 + the strokes that pass-1 index gives on that
     hole. Course handicap = `round(index × slope ÷ 113 + (rating − par))`, placed by the card's stroke index.
     The index from pass 2 is the answer.
4. **Differential** of a round = `(adjusted gross − rating) × 113 ÷ slope`, rounded to one decimal.
5. **Index** = the average of the lowest differentials, plus an adjustment, rounded to one decimal, kept within
   0 to 54:

   | Rounds | Lowest used | Adjust | | Rounds | Lowest used | Adjust |
   |---|---|---|---|---|---|---|
   | 1 (rough) | 1 | −2.0 | | 7–8 | 2 | 0 |
   | 2 (rough) | 1 | −2.0 | | 9–11 | 3 | 0 |
   | 3 | 1 | −2.0 | | 12–14 | 4 | 0 |
   | 4 | 1 | −1.0 | | 15–16 | 5 | 0 |
   | 5 | 1 | 0 | | 17–18 | 6 | 0 |
   | 6 | 2 | −1.0 | | 19 | 7 | 0 |
   | | | | | 20 | 8 | 0 |

   (3 to 20 is the WHS table; the 1 and 2 rows extend it downward and are what "rough" means.)
6. **Strokes for today** = `max(0, round(index × slope ÷ 113 + (rating − par)))` for the tee of the round being set
   up (same tee rule as step 2, with `s.tee` / `event.course.tee` first). No rating → `round(index)`.

Left out on purpose: the daily playing-conditions adjustment, the soft / hard caps, exceptional-score reductions,
9-hole rounds, plus handicaps (the app's strokes are 0 or more).

```
handicapOf(rounds) → null | { index, n, used, adjust, rough, rounds: [{ code, day, course, tee, rated, gross, adjusted, diff, counted }] }
strokesFor(index, course) → whole strokes for that course's tee
teeOf(course, hintName) → { name, rating, slope } | null
```

### Worked example: Andrew's five real rounds (read from the live database Dec 4, read-only)

| Day | Course · tee | Rating / slope | Gross | Adjusted | Differential |
|---|---|---|---|---|---|
| Oct 16 | Twin Creeks · Blue | 70.5 / 123 | 97 | 96 | 23.4 |
| Oct 20 | Bridlewood · Blue | 71.0 / 123 | 97 | 95 | 22.0 |
| Oct 31 | Twin Creeks · Blue | 70.5 / 123 | 93 | 92 | 19.8 |
| Nov 7 | Firewheel Lakes · (none saved → Blue, rule 2b) | 73.6 / 134 | 100 | 98 | 20.6 |
| Nov 20 | Twin Creeks · Blue | 70.5 / 123 | 87 | 87 | **15.2** |

Five rounds → the lowest one, no adjustment → **index 15.2**. (Pass 1, with only the par + 5 cap, also gives 15.2;
the net double bogey cap took 1 or 2 strokes off four of the rounds, e.g. at Firewheel the 10 on the par-5 13th counts as 9 and the 8 on the 14th as 7.)
Strokes today: Twin Creeks Blue `15.2 × 123 ÷ 113 − 1.5 = 15.0` → **15**; Firewheel Lakes Blue
`15.2 × 134 ÷ 113 + 1.6 = 19.6` → **20**; Bridlewood Blue → **16**. For reference, the handicap typed for him at
Firewheel on Nov 7 was 16. The unit test uses exactly these five cards and these three answers.

What the live data looks like today (17 people have a finished round): five rounds 2 people, four 1, three 1,
two 6, one 7. So "3 or more" covers 4 people today and "rough" covers the other 13; that is why 1–2 rounds still
get a number.

## 4 · Data

- **Reads only, with what anon can already select.** New `db.fetchHandicapRounds(personIds)`:
  1. one `events` query per person, in parallel (`.contains('roster', { players: [{ personId }] })`, the columns
     `fetchPersonRounds` already asks for), practice rounds dropped;
  2. the events de-duplicated by id (crew mates share most rounds);
  3. one `scores` query per event, in parallel, `player_id,hole,strokes` with `.eq('event_id', …)` and
     `.in('player_id', [the roster ids of the people asked for])`: at most 16 × 18 rows a round.
  A foursome with six shared rounds = about 10 small queries. Never one scores query across rounds (the 1,000-row
  limit, 035 §4.2).
- **Result shape** = `[{ event, scores }]`, exactly what `locker.personRounds` takes.
- **Cache:** `glb.hcpx` on the phone (through `db.local`), `{ [personId]: { index, n, used, rough, at } }`, at most
  60 people, shown at once and refreshed in the background when older than 6 hours. Not moved by Add to Home Screen
  (it rebuilds itself). Strokes are worked out from the cached index and the course on the spot.
- **Loader:** `js/hcpload.js` `loadAuto(app, personIds)` → fills `app.ui.autoHcp[personId] = { state: 'loading' |
  'ready' | 'none' | 'error', index, n, used, rough }` and re-renders. Called when Setup's Players step opens, when a
  player is added, and when Host → Handicaps or a player's handicap sheet opens.
- **Where the handicap is stored:** unchanged. It is still `roster.players[].strokes` on the round; every game
  reads it as today. "Carries across games" = the index is recomputed from the person's rounds wherever a handicap is
  asked for.
- **No table, no RPC, no migration.** `tests/mock-supabase.mjs` already answers these queries.
- If this ever gets slow, or a person should be able to pin their own number: an additive
  `people.handicap_index numeric(3,1)` + `handicap_at`, written by a small RPC. Not needed now.

## 5 · Reuse map

| Piece | New | Reuses |
|---|---|---|
| Calculation | `js/handicap.js` (pure, ~80 lines) | `locker.personRounds` for which rounds count |
| Test | `tests/handicap041.test.mjs` | §3's worked example to the decimal, the table's edges (1, 3, 5, 6, 20 rounds), the no-rating fallback, the tee rules |
| Loading + cache | `db.fetchHandicapRounds`, `js/hcpload.js` | `select()`, `sb()`, `db.local` |
| Setup sheet | the Auto row in `handicapSheet` (`js/screens/setup.js` l. 529), action `hcp-auto` | `btn`, `meta`; the sheet's existing redraw (`app.openSheet('hcp', { i })`) |
| Setup list | the header link, action `setup-hcp-auto-all` | `pl-head`, `link-btn`, `app.toast` |
| Lobby editor | `Auto N` link per row + "Fill the blanks" in `hcpStepView` (`js/screens/hostlobby.js` l. 99), the button in the `lobby-hcp` sheet (l. 441); actions `lh-hstep-auto`, `lh-hstep-auto-all`, `lh-hcp-auto` | `step.vals`, `lh-hstep-in`'s update of "N still to set" |

Doesn't touch score sync, joining, the queue, the engine or the database → `npm test` only.

## 6 · Build order
1. `js/handicap.js` + the unit test.
2. `db.fetchHandicapRounds`, `js/hcpload.js`, the cache.
3. Setup: the sheet's Auto row, then the list's Auto link.
4. Host → Handicaps rows, Fill the blanks, the player sheet.
5. ARCHITECTURE.md 13a, the storage key in CLAUDE.md, this file's status.

## 7 · Assumptions made while Andrew was away
1. **1–2 rounds give a "rough" number** instead of a disabled button, because most players have only one or two
   rounds in the app so far. To require three: `MIN_ROUNDS = 3` in `handicap.js`.
2. **The box gets strokes for today's course**, not the raw index, so a harder course gives more strokes. To fill
   the plain index instead: make `strokesFor` return `round(index)`.
3. **Auto never overwrites or saves by itself**; "Auto" in the list fills blanks only.
4. **No number is shown to players** in this pass (the organizer sees it in Setup and Host). The lobby reveal keeps
   showing whatever the organizer saved.
5. Rounds from every crew count; only practice rounds are left out.
6. One rating per tee (the data has no men's / women's split).

## 8 · Found while looking (not part of this build)
- `db.fetchCrewRounds` loads every score of a crew in one query. The Founders Crew is at 648 score rows over 6
  rounds; if the project's row cap is the 1,000 that 035 §4.2 worked around, Season standings and Setup's past rounds
  would start losing scores in about three more rounds. Worth the same per-round fetch `fetchPersonRounds` uses.
- The Nov 7 round has no tee saved on its course, and the Oct 16 round has no `tees` list; rule 2 covers both.
