# Golf Live Board — Architecture

**Version:** v2.0 (ready to build) · Oct 16, 2026
**Owner:** Andrew (tiniryno-stack)
**First use:** Friday Oct 16, 2026 — 8 players, 2 foursomes on back-to-back tee times, rotating 2v2 at Twin Creeks

---

## 1. What this is

A mobile web app where each foursome enters hole-by-hole scores and **everyone sees one live leaderboard across all tee times.**

It has two layers:

| Layer | What it does | Always on? |
|---|---|---|
| **Core: live scorecard + leaderboard** | Raw strokes per player per hole → stroke-play leaderboard (gross, and net if handicaps are entered), across every group on the course | Yes |
| **Games (optional)** | Team formats computed from the same raw scores. v1 ships the **rotating 2v2** in two flavors: *Match Play* and *Plus/Minus* | Picked per round |

**Core principle: store raw strokes only. Every point, total, and standing is derived.** Switching game mode, team-score method, or gross/net mid-round never loses or corrupts data — it just recomputes.

## 2. Scope

**In scope for Friday (v1)**
- Create a round at the course in under 2 minutes: pick the course, type player names, name the teams, set groups and carts, optional handicaps, game settings. No tee times required
- **Reusable:** every round is its own event. "Run it back" starts a new round by copying players, team names, carts and settings from a past one
- Join by link or short code, then **tap your name**. No PINs for players. The app knows who you're playing on every hole, so you can only enter scores for the four people in your current matchup; everyone can watch everything
- Fast score entry for your cart and the cart you're playing, editable any time; carts swap foursomes every 6 holes so every matchup is played in person
- Live leaderboard (players + teams), live game standings, matchup detail
- **Season standings (lite):** player and pair records across every round your crew has played, kept **outside** the live round (Home screen, plus a link on the final leaderboard), so there's something to show the group after round one
- **Organizer** (one admin PIN, only the person who created the round) can change settings mid-round, fix any score, free up a player spot, and reset (clear all scores) or delete a round — handy for practice rounds
- Works with spotty course signal (offline queue)

**Out of scope for v1**
- Personal logins/accounts, App Store app, history across rounds
- Scramble / alternate shot (one score per team = different entry model)
- Skins, Nassau, presses, side bets, payouts
- Team counts other than 4 for the rotating game (stored as data so it can grow later)

## 3. Stack

```
 Phones (Safari/Chrome)                     GitHub Pages (static hosting)
 ┌──────────────────────┐   loads    ┌──────────────────────────────────┐
 │ index.html + JS      │◄───────────│ tiniryno-stack/golf-live-board   │
 │  scoring.js (pure)   │            └──────────────────────────────────┘
 │  db.js ──────────────┼── reads + RPC ──►┌──────────────────────────────┐
 │  offline queue       │◄── Realtime ─────│ Supabase (free tier)         │
 └──────────────────────┘    (websocket)   │  Postgres: events, scores    │
                                           │  PIN-checked write functions │
                                           │  Realtime on scores/events   │
                                           └──────────────────────────────┘
```

- **Frontend:** plain HTML/CSS + ES modules, **no build step**. Push to `main`, GitHub Pages serves it. Nothing to compile or break the morning of.
- **Backend:** Supabase via `@supabase/supabase-js` from a CDN. Postgres for storage, a few Postgres functions that check PINs before writing, Realtime so a birdie entered in Group 2 shows up on Group 1's phones in about a second.
- **Why not Google Sheets like G-League:** the published-CSV trick is read-only. Here 8 phones write.
- **Why no custom server:** scoring runs client-side from raw data. The only server logic is "is this PIN allowed to write this score?", which lives in database functions.

## 4. Repo layout

```
golf-live-board/
├── index.html              # shell, screen containers, CDN script tags
├── css/styles.css          # tokens (section 9) + components
├── js/
│   ├── config.js           # SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY
│   ├── courses.js          # built-in courses (checked against the real card): Twin Creeks
│   ├── coursedata.js       # course search + scorecards from OpenGolfAPI (pure shaping + fetch)
│   ├── app.js              # routing (hash-based), state, rendering
│   ├── db.js               # load round, RPC writes, realtime subscribe, offline queue
│   ├── scoring.js          # PURE functions only — no DOM, no network
│   ├── headlines.js        # PURE: replays scores in time order → comeback / streak / lead-change headlines
│   └── screens/            # home, setup, enter, board, matches, card, host, sheets, toasts
├── supabase/schema.sql     # tables, RLS, write functions, realtime publication
├── supabase/functions/course-search/  # Edge Function: backup route to OpenGolfAPI
├── tests/scoring.test.mjs  # node --test, covers section 7 worked examples
├── ARCHITECTURE.md
└── README.md               # setup + how to run a round
```

`scoring.js` is the heart. It takes `(course, roster, settings, scores)` and returns every derived number. Keeping it pure means it can be unit-tested without a browser and every screen renders from one computed snapshot.

## 5. Data model

### 5.1 Tables, permissions, write functions

```sql
create table events (
  id          uuid primary key default gen_random_uuid(),
  code        text unique not null,          -- short join code, e.g. "TC7K2"
  name        text not null,
  played_on   date,
  crew_id     uuid,                          -- groups rounds into a season; "Run it back" keeps it
  course      jsonb not null,                -- copy of the course at creation (5.2)
  roster      jsonb not null,                -- 5.2
  settings    jsonb not null,                -- 5.2
  created_at  timestamptz default now(),
  updated_at  timestamptz default now(),
  finalized_at timestamptz                   -- organizer finalized: scores locked (organizer PIN to edit)
);

create table event_secrets (                 -- never readable from the browser
  event_id    uuid primary key references events(id) on delete cascade,
  admin_pin   text not null                  -- organizer only, 4–6 digits
);

create table claims (                        -- which phone is which player; never readable from the browser
  event_id    uuid references events(id) on delete cascade,
  player_id   text not null,
  device_id   uuid not null,                 -- random ID the phone generates and keeps in localStorage
  claimed_at  timestamptz default now(),
  primary key (event_id, player_id),
  unique (event_id, device_id)               -- one player per phone
);

create table join_requests (                 -- "let them in" asks; readable so foursome phones see them live
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid references events(id) on delete cascade,
  player_id   text not null,
  status      text not null default 'pending',  -- pending | approved | denied | expired
  approved_by text,                             -- player name of whoever tapped "Let them in"
  created_at  timestamptz default now()
);

create table join_request_devices (          -- the requester's device ID, kept private
  request_id  uuid primary key references join_requests(id) on delete cascade,
  device_id   uuid not null
);

create table audit_log (                     -- organizer-only activity log; never readable from the browser
  id          bigint generated always as identity primary key,
  event_id    uuid references events(id) on delete cascade,
  at          timestamptz default now(),
  actor       text not null,                 -- player name, "Organizer", or "System"
  action      text not null                  -- plain English: "Hole 8 · Mike 5 → 4"
);

create table scores (
  event_id    uuid references events(id) on delete cascade,
  player_id   text not null,
  hole        smallint not null check (hole between 1 and 18),
  strokes     smallint check (strokes between 1 and 15),  -- null = cleared
  updated_by  text,                                       -- device label, for "who changed this"
  updated_at  timestamptz default now(),
  primary key (event_id, player_id, hole)
);

alter table events        enable row level security;
alter table event_secrets enable row level security;  -- no policies at all
alter table claims        enable row level security;  -- no policies at all
alter table join_request_devices enable row level security;  -- no policies at all
alter table audit_log     enable row level security;  -- no policies at all
alter table join_requests enable row level security;
alter table scores        enable row level security;

create policy "anyone can read events"        on events        for select using (true);
create policy "anyone can read scores"        on scores        for select using (true);
create policy "anyone can read join requests" on join_requests for select using (true);
-- No insert/update policies: the browser cannot write tables directly.

alter publication supabase_realtime add table scores, events, join_requests;
```

**Write functions** (`security definer`, the only way to write):

| Function | Who can call it | What it does |
|---|---|---|
| `create_event(name, course, roster, settings)` | Anyone | Creates the round, generates the join code and the organizer's admin PIN. Returns them once. |
| `claimed_players(code)` | Anyone | Returns which player IDs are taken (never device IDs), so the join screen can grey out names already in use. |
| `claim_player(code, player_id, device_id)` | A phone not currently playing | Gives that name to this phone if nobody has it. Fails with `taken` if another phone holds it, or `already_playing` if this phone already has a name (it must leave first; there is no silent switching). |
| `leave_round(code, device_id)` | A playing phone | Releases this phone's name and drops it to watch-only. |
| `request_join(code, player_id, device_id)` | Anyone | When a name is `taken`: creates a pending "let them in" request (expires after 5 minutes). |
| `approve_join(code, approver_device_id, request_id)` / `deny_join(...)` | Any phone in **that player's current foursome** (their partner or current opponents), or the organizer | Approve moves the name to the requesting phone (the old phone drops to watch-only). Deny closes the request. |
| `upsert_score(code, device_id, player_id, hole, strokes)` | A phone that has claimed a player | Rejects unless the player being scored is in the phone's **foursome for that hole**: their own cart or the cart they're playing on that hole (fixed mode: same group). Rejects with `finalized` once the organizer has finalized the round. Then upserts and stamps `updated_by` with the phone's player name. |
| `admin_upsert_score(code, admin_pin, ...)` | Organizer | Fix any foursome's score — also while the round is finalized. |
| `update_event(code, admin_pin, course, roster, settings)` | Organizer | Mid-round changes: rules, team names, strokes, player swaps, par corrections. |
| `release_player(code, admin_pin, player_id)` | Organizer | Backup: frees a name if nobody in that foursome is around to approve. |
| `get_audit_log(code, admin_pin)` | Organizer | Returns the round's activity log, newest first. |
| `reset_round(code, admin_pin)` | Organizer | Clears every score (to null, so Realtime carries it) and keeps players, carts, settings and joined phones; reopens a finalized round. For practice rounds. |
| `finalize_round(code, admin_pin, final = true)` | Organizer | Sets (or with `false` clears) `events.finalized_at`. While set, `upsert_score`, `fill_score` and `pick_team_name` refuse with `finalized`; `admin_upsert_score` still works. Realtime on `events` tells every phone. |
| `delete_round(code, admin_pin)` | Organizer | Deletes the round and everything in it (scores, claims, PIN, requests, activity log). |
| `pick_team_name(code, device_id, name)` | A phone that has claimed a player | Names that player's cart; refuses a name another cart already has (case-insensitive). |

**Audit log:** every write function above also inserts one plain-English line into `audit_log`, so the log can't be skipped or edited from a phone. Examples:

| Time | Who | What |
|---|---|---|
| 9:42 | System | Round created at Twin Creeks |
| 9:44 | Andrew | Joined as Andrew (Group 1) |
| 10:31 | Mike | Hole 8 · Mike 5 → 4 |
| 10:33 | Organizer | Strokes · Mike 15 → 18 |
| 11:02 | Tyler | Let in Jake's new phone |

Viewable in Host → Activity, or in Supabase → Table Editor → `audit_log`.

- One row per player per hole; writes are **upserts**, so double-taps and retries are harmless.
- Clearing a score sets `strokes = null` instead of deleting the row (Realtime can't filter deletes by `event_id`).
- **Security, honestly:** this blocks the realistic problem — someone in the other tee time entering scores for your foursome — without adding a PIN for players. Device IDs are random and never sent back to browsers, so nobody can pose as another phone. Taking over a name someone is already using needs a tap from their foursome, so nobody can impersonate an active player. The remaining gap: someone could deliberately grab an *unclaimed* name in another foursome. That's visible (every score shows who entered it) and fixable (organizer frees the name and corrects the score). Never put the Supabase `service_role` key in the frontend.

### 5.2 JSON shapes

**Course catalog (`js/courses.js`)** — built-in courses; any other course comes from course search (`js/coursedata.js`) in the same shape (plus `ogaId`, `source`, `lat`/`lng`, `holes`). The round stores a copy (with `tees`, `source`, `ogaId`), so later catalog edits never change past rounds.
```json
[{
  "id": "twin-creeks-allen-tx",
  "name": "The Golf Club at Twin Creeks",
  "location": "Allen, TX",
  "tees": [
    { "name": "Gold",  "yards": 6840, "rating": 73.2, "slope": 131 },
    { "name": "Blue",  "yards": 6288, "rating": 70.5, "slope": 123 },
    { "name": "White", "yards": 5651, "rating": 67.3, "slope": 111 },
    { "name": "Red",   "yards": 4602, "rating": 66.5, "slope": 107 }
  ],
  "par":         [5,4,3,4,4,5,3,4,4, 4,3,4,5,4,3,5,4,4],
  "strokeIndex": [5,9,15,1,17,11,3,7,13, 18,16,6,14,10,12,4,8,2]
}]
```
Par 72 (out 36, in 36). Source: GolfPass scorecard listing; check against the physical card on the first tee. The admin can correct any hole mid-round.

**roster** — teams are optional so the core leaderboard works for any group of golfers
```json
{
  "groups":  [{ "id": "g1", "name": "Group 1" }, { "id": "g2", "name": "Group 2" }],   // used in fixed mode; swap mode derives foursomes from the rotation
  "teams":   [{ "id": "A", "name": "Hogan's Heroes" }, { "id": "B", "name": "Shank Redemption" },
              { "id": "C", "name": "Cart C" },         { "id": "D", "name": "Cart D" }],
  "players": [{ "id": "p1", "personId": "7f3c…", "name": "Andrew", "groupId": "g1", "teamId": "A", "strokes": null },
              { "id": "p2", "personId": "a91d…", "name": "...",    "groupId": "g1", "teamId": "A", "strokes": null }]
}
```
Team names default to `Cart A`–`Cart D` until someone types a name (max 20 characters). The name is what shows everywhere: banners, match cards, the board.

`personId` is a stable ID for the human, carried across rounds by "Run it back" or by tapping a past player's name in Setup. It's what lets season stats (V2) follow Andrew from round to round even as carts, partners and team names change.

**settings**
```json
{
  "handicapMode": "full",             // "full" (strokes as entered) | "offLow" — advanced
  "allowancePct": 100,                // advanced
  "game": "rotationMatch",            // "none" | "rotationMatch" | "rotationPlusMinus"
  "teamScore": "bestBallAggregate",   // "bestBall" | "aggregate" | "bestBallAggregate" (Low Ball + Low Total)
  "halvedHolePoints": 0.5,            // 0.5 or 0
  "plusMinusCap": null,               // null = uncapped, or e.g. 5 (max swing per rotation)
  "maxHoleScore": "doublePar",        // "doublePar" | "netDoubleBogey" | "none" — enforced at entry (pick-up rule)
  "par3NoMax": false,                 // true = par 3s have no max hole score, all round
  "rotationMode": "swap",            // "swap" (carts change foursomes each rotation) | "fixed"
  "rotation": [
    { "holes": [1, 6],   "matches": [["A","B"], ["C","D"]] },
    { "holes": [7, 12],  "matches": [["A","C"], ["B","D"]] },
    { "holes": [13, 18], "matches": [["A","D"], ["B","C"]] }
  ]
}
```

## 6. Live updates, toasts, joining, offline

**Live, no refresh button.** While the page is open, each phone holds one open connection (a websocket) to Supabase. When anyone saves a score, Supabase **pushes** it to every connected phone within about a second, and the screen updates in place. Nobody polls or refreshes. When a phone locks or the browser goes to the background, iOS pauses that connection; the moment the page is visible again, the app refetches everything (at most 8 × 18 rows) and reconnects, so you're current within a second of looking.

1. **Load:** fetch the round by code, then all its scores. Build the snapshot with `scoring.compute()`.
2. **Join:** first open on a phone generates a random `device_id` (kept in `localStorage`). The player taps their name → `claim_player`. The phone remembers the round + player, so refreshes, closing the tab, or losing signal never ask again.
   - **Rejoin after clearing the browser ("Let them in"):** open the same link → tap your name. If the old phone still holds it, this phone shows "Waiting for your foursome to let you in…" and a request goes out. Every phone already playing in that foursome gets a banner: *"Someone wants to join as Andrew"* → **Let them in** / **Not them**. One tap from anyone in the foursome moves the name to the new phone. The organizer can also approve, as a backup if nobody else in that foursome has a phone.
   - **Organizer:** the phone that created the round is the organizer automatically. On any other phone, the organizer opens the private **organizer link** shown at Save (`…/#/e/TC7K2/host`) and enters the admin PIN. Players never see an admin login anywhere.
3. **Subscribe:** one Realtime channel for the round: `scores`, `events` (setting changes), and `join_requests`. Each change patches local state and recomputes.
4. **Write:** optimistic. Update the screen immediately, call `upsert_score` in the background.
5. **Toasts** (in-app, while the page is open): when a change arrives from **another** phone, a small toast slides down from the top, auto-dismisses after 3 seconds, and tapping it jumps to the relevant tab.
   - **Batched per hole:** scores for the same group and hole arriving within ~4 seconds become one toast, e.g. `Group 2 · Hole 8 — Mike 4, Tyler 5, Sam 3, Jake 6`.
   - **Highlights get called out:** `Sam birdied 8`, `Fore Play took both points on 8`, `New leader: Shank Redemption`.
   - **Joins and leaves** toast to that player's foursome: `Andrew joined`, `Andrew's phone left the round`. Anyone hopping between names is visible to the people it affects.
   - **Your own entries never toast, and neither do your current foursome's** (they update live on Enter). At most one toast on screen; newer ones replace older ones.
   - Lock-screen notifications while the app is closed need the site added to the home screen; that's in the V2 backlog.
6. **Headlines** (the big moments, rules in 7.10): unlike toasts, these **stick**.
   - **While you're looking:** a headline banner stays at the top until you tap or swipe it away. One at a time: when two land on the same score they show together for ~10 seconds, then it's back to one (the newest moment's most important).
   - **Color:** a headline wears the jersey of the team on its positive end (took the lead, came back, clinched, won the matchup, on a streak): green when it's your cart, the away color otherwise; sun-yellow when nobody is (halved, tied final). Same colors on the banner, the Board strip, the full list and "While you were away".
   - **When you come back:** the phone remembers when you last looked. Next time the page opens or comes back from the lock screen (usually when you pull it out to enter your score), a **"While you were away"** card slides over the top of Enter (it overlays, so it never pushes the score tiles off screen) with up to 3 headlines since then, newest first. One tap dismisses it; "See all" opens the Board.
   - **Feed:** the top of Board → Today shows the latest headlines for everyone, across both tee times.
   - **How it stays in sync without storing anything:** every phone replays the round's scores in the order they were entered (`updated_at`) through `headlines.js`, so all phones produce the same headlines from the same data.
7. **Offline queue:** failed writes go into a `localStorage` queue keyed by `(player, hole)` (latest value wins). Retry on `online`, on `visibilitychange`, and every 15s. A chip shows `Synced` / `2 unsynced`. A write the server *rejects* (not your foursome) is dropped with a visible error, not retried.
8. **Phones sleep on the course:** on `visibilitychange → visible` or a channel error, refetch all scores and resubscribe. If Realtime keeps failing, fall back to polling every 20s.
9. **Conflicts:** last write wins per `(player, hole)`. The Card tab shows who last edited a cell (`updated_by`).

## 7. Format rules (what `scoring.js` implements)

### 7.1 Rotation — 4 cart teams, carts swap foursomes every 6 holes

**Default for Friday (`rotationMode: "swap"`): you always play your opponent in person.** At holes 7 and 13 the foursomes reshuffle so each foursome is exactly one matchup. One cart from each foursome waits and one moves up; which goes where doesn't matter to the app.

| Rotation | Holes | Matchups (each one is its own foursome) |
|---|---|---|
| 1 | 1–6 | A v B · C v D |
| 2 | 7–12 | A v C · B v D |
| 3 | 13–18 | A v D · B v C |

- Every team plays every other team exactly once, face to face.
- **"Your foursome" changes by rotation:** it's your cart plus the cart you're playing on that hole. The app works it out from the hole number; nobody re-joins or re-selects anything at the swap.
- **Matchup order** is set in Setup: the default order above, or **Shuffle** to randomize who plays whom in which rotation.
- **Fixed foursomes** (`rotationMode: "fixed"`, Setup toggle off): Group 1 = A + B and Group 2 = C + D all day; rotations 2–3 are played against a cart in the other foursome by comparing hole scores. Same scoring; only who-plays-with-whom and editing rights differ.
- Matchups are keyed by **hole number**, so tee times and who goes first don't matter.

### 7.2 Strokes (optional handicaps)

Built for how the group actually does it on the tee box: **everyone plays even, and a newer player gets some strokes.**

- Each player has an optional **Strokes** number in Setup. **Blank = 0 = plays even.** Nobody has to enter anything.
- The number is **literal strokes for the round**, not compared to anyone else's. "Give Mike 15" → Mike gets 1 stroke on each of the 15 hardest holes (hole handicap 1–15); everyone else gets none.
- Over 18 doubles up on the hardest holes: 20 strokes = 1 on every hole + a second on hole handicaps 1 and 2.
- **Strokes on a hole:** `floor(s / 18) + (strokeIndex[hole] <= s % 18 ? 1 : 0)`. Negatives treated as 0 in v1.
- **Net** = gross − strokes on that hole. Games always use net; when nobody has strokes, net *is* gross, so there's no gross/net question in Setup.
- The Board's **Gross | Net** toggle only appears once someone has strokes.
- The organizer can add or change strokes mid-round from Host (e.g., after the front nine shows the new guy needs more); everything recomputes.
- **Advanced (hidden by default):** if everyone enters a real handicap instead, "Play off the low man" subtracts the lowest number from everyone, and an allowance % can scale them. Not needed for the tee-box style.

### 7.3 Team score on a hole

Each method produces one or more **components** per team per hole:

| teamScore | Components |
|---|---|
| `bestBall` | `[min(p1, p2)]` |
| `aggregate` | `[p1 + p2]` |
| `bestBallAggregate` | `[min(p1, p2), p1 + p2]` |

A team's hole is **pending** until both partners have posted.

**Default for Friday: `bestBallAggregate`, a.k.a. "Low Ball / Low Total."** Two points per hole: one for the team with the lowest single score, one for the lowest combined score.

Why it fits a mixed-handicap group:
- **Nobody's hole is ever over.** With best ball alone, once your partner is safe in the fairway, your score stops mattering. Here a bogey vs. a triple can swing the Low Total point even after your partner has the Low Ball locked.
- **Splits keep it close.** A team with one stud and one struggler often wins Low Ball and loses Low Total, so holes split 1–1 instead of 2–0.
- **Blow-ups are capped.** In Match Play a disaster hole costs one point, not the round. In Plus/Minus, the double-par max keeps a single blow-up from swinging the whole margin.

**Max hole score (pick-up rule):** default is the group's house rule, **double par** — par 3 → 6, par 4 → 8, par 5 → 10, the same for everyone. It's enforced at entry (the + button stops at the max), so the leaderboard and every game use the capped number, exactly like picking up and writing down double par.
- `netDoubleBogey` (optional): the official handicap-posting max, `par + 2 + the handicap strokes that player gets on that hole`. Tighter, and it varies by player.
- `none`: no cap.
- **No max on par 3s** (`par3NoMax`, round setting): par 3s play to the real score. Set in Setup, applies all 18 holes, and the Enter header shows `Max: none` on par 3s so nobody picks up by mistake.

### 7.4 Leaderboard (core, always on)

- **Players:** gross to par, net to par (if any handicaps), `thru N`.
- **Teams** (if teams exist): sum of the team's hole score (per `teamScore`) relative to par, over holes where both partners posted.
- **To par** is computed only over holes played, so groups on different holes compare fairly mid-round.
- Sort: to par ascending, then holes played descending.

**Official vs. provisional (team game standings).** The two foursomes tee off back to back, so one is usually a hole ahead (two at most). To keep the ranking fair:

- **Official line** = the last hole **both** foursomes have finished. If one foursome is through 10 and the other through 9, standings are official through 9.
- **The Board ranks teams by official points.** Points from the hole the front foursome is ahead on show as a small chip, e.g. `13½  +2 prov.`, and count as soon as the other foursome finishes that hole.
- With carts swapping (default), every matchup is played in person, so a matchup's holes are always posted together. The official line only exists because the two foursomes are a hole apart.
- All headlines (7.10) are computed from official standings only.

### 7.5 Game: Rotation Match Play *(headline game for Friday)*

**Points are the only currency.** Each team banks the points it earns on every hole, and the team with the most points after 18 wins the day. Beating an opponent head-to-head doesn't take anything from them; it just means you banked more than they did on those six holes.

- For each rotation, for each hole in its range, for each component: lower score banks **1 point**, a tie banks `halvedHolePoints` (default **½**) for each side.
- Why ½: it mirrors the Ryder Cup, where a halved match is worth ½ to each side. It also keeps every hole worth exactly the same total. With 0 for ties, a tight matchup full of halves would bank fewer points than a lopsided one, which skews the leaderboard.
- Each component is scored independently: tied Low Ball = ½ each, tied Low Total = ½ each, both tied = hole halved 1–1. No carryovers.
- A hole only scores once **all four** players in that matchup have posted.
- Team standing = total points across all three rotations (max 36 with Low Ball / Low Total).
- **Head-to-head split** is shown on each match card for bragging rights and tiebreaks, e.g. `Hogan's Heroes 7½ – Shank Redemption 4½`. Live: `Hogan's Heroes +2 thru 4`.
- **Match record** (W-L-H across the three 6-hole matchups) is shown alongside.
- **Final standings tiebreakers:** total points → match record → head-to-head result → Plus/Minus margin → shared position.

### 7.6 Game: Rotation Plus/Minus

Different from Match Play on purpose: this one **is** zero-sum. What you win, your opponent loses.

- Each rotation starts **even**. Over its 6 holes: `margin = opponent total − your total`, summed across components. Positive is good.
- If `plusMinusCap` is set, each rotation's margin is clamped to `±cap` so one blowout can't decide the day.
- Team standing = **running total** of margins across the three rotations. The whole field always sums to 0.
- Default is **uncapped**: every stroke counts all day.
- Live status: `+2 thru 4` over holes both teams have completed in that rotation.

Example (team score = best ball):

| | Rotation 1 (1–6) | Rotation 2 (7–12) | Rotation 3 (13–18) | Running total |
|---|---|---|---|---|
| Team A | shoots +6 vs B's +4 → **−2** | beats C by 3 → **+3** | loses to D by 1 → **−1** | **0** |
| Team B | **+2** | … | … | |

A carries the −2 into the afternoon as its own deficit. The next opponent doesn't inherit it. Each new match starts even, but the running total remembers.

### 7.7 Worked examples (also unit tests)

Rotation 1, best ball, gross, halves = 0.5.

| Hole | 1 | 2 | 3 | 4 | 5 | 6 | Total |
|---|---|---|---|---|---|---|---|
| Team A best ball | 4 | 5 | 3 | 5 | 4 | 6 | 27 |
| Team B best ball | 5 | 5 | 4 | 4 | 5 | 6 | 29 |
| Winner | A | — | A | B | A | — | |

- **Match Play:** A wins 3 holes, B wins 1, 2 halved → **A banks 4, B banks 2**
- **Plus/Minus:** **A +2, B −2**

**Low Ball / Low Total, single hole** (par 4, gross):

| | Player 1 | Player 2 | Low Ball | Low Total |
|---|---|---|---|---|
| Team A | 4 | 6 | **4** | **10** (+2) |
| Team B | 7 | 7 | 7 | 14 (+6) |

→ A banks both points: **A 2, B 0**.
Same hole, but A's Player 2 makes a 10: Low Total is 14–14, halved → **A 1½, B ½**. An 11 instead: B takes Low Total → **1–1**. That's the "keep grinding" effect: every stroke from the struggling partner still moves points.

**Strokes, single hole** (hole 4, par 4, hole handicap 1, Low Ball / Low Total):

| | Player | Strokes for round | Gross | Stroke here? | Net |
|---|---|---|---|---|---|
| Team A | Andrew | — | 5 | no | 5 |
| Team A | Mike (newer) | 15 | 7 | yes | 6 |
| Team B | Player 3 | — | 5 | no | 5 |
| Team B | Player 4 | — | 6 | no | 6 |

→ Low Ball 5 v 5 halved, Low Total 11 v 11 halved → **1–1**. Without Mike's stroke, B takes Low Total (12 v 11) → **B 1½, A ½**.

### 7.8 Two tee times

- **Swap mode (default):** each matchup's four players post together, so match cards never wait on anyone. Only the overall ranking uses the official line (7.4), because the two foursomes are on different holes.
- **At the swap:** with back-to-back tee times the foursomes are about a hole apart, so after holes 6 and 12 the front foursome waits briefly at the next tee and carts trade. The app needs nothing from this; scoring just continues.
- **Fixed mode:** cross-group holes stay pending until the trailing foursome posts them; match cards show `pending` rather than guessing.

### 7.9 Season standings (V1-lite)

Rounds with the same `crew_id` form a season. The Season view recomputes every round in the crew with the same `scoring.compute()` and adds them up by `personId`. Nothing extra is stored.

- **Player record (W-L-H):** each 6-hole matchup a player's team completes counts as a win, loss or halve for that player (by head-to-head points). Three per round. Ranked by win %, then total points.
- **Pair record:** the same, keyed by the **two people** in the cart (order doesn't matter), labeled with the team name they used most recently: `Team Bazinga · Andrew + Sean · 2-1-0`. Andrew + Justin as "Star Friends" is a separate row.
- **Columns:** rounds played, W-L-H, total points, rounds won (team finished 1st that day).
- Unfinished matchups don't count until all six holes are in; abandoned rounds simply contribute whatever matchups finished.
- Works with one round: after Friday it shows Friday's records, and new names and pairs appear as the crew keeps playing.

### 7.10 Headline rules (what counts as a big moment)

Strict on purpose: a headline should feel like news, not noise. Tuned for Match Play with Low Ball / Low Total (2 points a hole, 36 max).

**Confirmed scores only.** Every headline is computed from the **official** standings (7.4), never from a team that's simply played more holes. Example: Hogan's Heroes' foursome is a hole ahead, on 10. Fore Play's foursome finishes 9, which moves the official line to 9; if that puts Fore Play in front, **that's** when `Fore Play takes the lead` fires. Hogan's Heroes' points on 10 can't create a lead change until the other foursome finishes 10 too.

| Headline | Fires when | Example |
|---|---|---|
| **Lead change** | A different team takes over 1st in **official** points (ties don't count) | `Fore Play takes the lead` |
| **Comeback** | A team cuts its gap to the team directly ahead of it by **3+ points within its last 4 holes**, and the gap is now **2 or less** | `Fore Play is coming back — cut the lead from 6 to 2½` |
| **Matchup comeback** | Within a 6-hole matchup, a team that was down **3+** draws level or goes ahead | `Shank Redemption erased a 3-point hole vs Bogey Boys` |
| **Streak** | A team sweeps (2–0) **3 holes in a row**; fires again at 5, and at 6 (a perfect rotation) | `Bogey Boys swept 3 straight` |
| **Matchup clinched** | A team's lead in a matchup is bigger than the points left | `Hogan's Heroes clinched vs Fore Play with 2 holes to play` |
| **Matchup final** | All 6 holes of a matchup are in | `Hogan's Heroes beat Fore Play 8–4` |
| **Round final** | All 18 holes are in for every foursome | `Final: Hogan's Heroes win the day with 21` |

- **Noise limits:** at most one headline per team per hole; if several fire together, only the highest priority shows (Lead change → Comeback → Matchup comeback → Matchup clinched → Streak → Matchup final), the rest go to the feed only. Birdies and "both points on a hole" stay as 3-second toasts.
- **Plus/Minus version:** same shapes in strokes — comeback = cut the deficit by 4+ strokes within 4 holes to 2 or less; streak = lowest team score 3 holes in a row.
- Thresholds live in one config object in `headlines.js` so they can be tuned after Friday.

**Matchup alerts (just for the two carts in that matchup).** Shown as a **full-screen card right after you tap `Next hole →`**, the moment you're most likely looking at your phone, before the next hole appears (same style as Switch it up). One tap (`Let's go`) continues. Shown once per hole per phone; never a banner that sticks around, and not broadcast to the other foursome.

With `d` = how far you're behind in the matchup and `L` = points left in it:

| Alert | Fires when | Banner |
|---|---|---|
| **Lock in** (trailing team) | You can still halve or win, but only by taking nearly everything: `d ≤ L ≤ d + 1` | `Lock in — you need 3½ of the last 4 points to win this matchup` / `Lock in — win out to halve: you need all 4 points left` |
| **Close it out** (leading team) | Points on this hole would clinch: the fewest points `x` on this hole such that your lead after it beats the points left | `Take 1½ on this hole to clinch` / `Sweep this hole to clinch` |

Examples (2 points per hole): down 4 with 2 holes left → win out to halve; down 3 with 2 left → need 3½ of 4; up 3 with 3 holes left → sweep this hole to clinch. Once a matchup is clinched, both alerts stop.

## 8. Screens (mobile-first, one-handed)

**Players see six screens: two outside a round, four tabs inside one. The organizer also gets a Host screen (round button beside the tab bar).** No settings page for players. Hash routes, no page reloads.

```
 #/  HOME ──── new round / run it back ────►  #/setup        SETUP (new)
  │  join · recent rounds · season              #/setup/TC7K2  SETUP (run it back)
  │                                                │ save → join code, share link, organizer link + PIN
  ▼ open a round  ◄─────────────────────────────────┘
 ┌─────────────── inside a round: bottom tab bar ─────────────────────────┐
 │  ENTER            MATCHES            BOARD            CARD      │ (HOST)  │
 │  #/e/TC7K2/enter  #/e/TC7K2/matches  #/e/TC7K2/board  …/card    │ …/host  │
 └─────────────────────────────────────────────────────────────────┴─────────┘
                                       (HOST) = separate round button, organizer's phone only
 Top bar (every tab): your-name chip · round name (label) · light/dark icon · ⋯ menu (How today's game works, share, Go to Home, Switch to watching). No back button inside a round.
 Sheets (slide-up overlays): who are you? · player detail
 Toasts: other players' scores and highlights · "let them in" requests
```

### Fit-the-screen rule (iPhone Safari)

**High-yield info is never hidden under a scroll. Pages that are naturally long (leaderboards, scorecards, logs) can scroll.** Designed for the smallest phone first, then scaled up.

| Must fit with zero scrolling | Allowed to scroll |
|---|---|
| **Enter**, entirely: hole header, matchup banner, all four score tiles with − / +, Next hole | Board, Season standings, Matches, Card, Setup steps, Host, Activity log |
| Top bar and bottom tab bar, on every screen (pinned, never scroll away) | |
| The **top of Board**: the leader and your team's position show before any scrolling | |

- **Target sizes:** iPhone SE (375 × 667) as the floor, through 13 mini, 15/16, and Pro Max (430 × 932), all measured **with Safari's address bar showing** (worst case).
- **App shell:** fixed 3-row layout — top bar · content · bottom tab bar — sized with `100dvh` (the height Safari actually gives you, which changes as its toolbar shows/hides). Only the content area scrolls, and only on the pages listed above.
- **Notch and home bar:** `viewport-fit=cover` + `env(safe-area-inset-*)` padding, so nothing sits under the notch or the home indicator.
- **Fluid sizing on Enter:** score tiles, steppers and fonts use `clamp(min, % of screen height, max)`. They shrink on an SE and grow on a Pro Max, but **tap targets never drop below 48px**.
- **No sideways scrolling anywhere:** Card uses a **Front | Back** toggle so 9 holes fit across even an SE.
- **Safari quirks handled:** inputs use ≥16px text so Safari doesn't zoom in on tap; buttons use `touch-action: manipulation` so fast double-taps on − / + don't zoom the page.
- **Portrait only:** in landscape, a full-screen "Turn your phone upright" message instead of a squashed layout.
- **Automated check:** a test opens every screen at each target size in a headless browser and fails if Enter needs scrolling, if anything scrolls sideways, or if the top bar / tab bar / Next hole button is ever off screen.

### Permissions at a glance

| | Watch everything | Enter/edit own foursome | Edit any foursome | Change settings |
|---|---|---|---|---|
| Opened the link, hasn't picked a name | ✓ | | | |
| Picked their name | ✓ | ✓ (their current matchup: own cart + the cart they're playing) | | |
| Organizer (admin PIN) | ✓ | ✓ | ✓ | ✓ |

### 1. Home
Join by code, "New round", "Run it back" (copy a past round's players, team names, carts, settings), recent rounds on this device, and **Season standings** for your crew (section 7.9) — the only place it lives, so it never clutters a live round.

### 2. Setup — organizer only (Night Round: Course → Players → Pick a game → teams → Round is live; see docs/design/designspec.md §6 — the step list below is the pre-redesign flow, kept for the field details)
Players never see Setup: they open the link and tap their name. ("New round" on Home is open to anyone; whoever starts a round is that round's organizer.)
- **Course:** a search box, then **Looks like you're at** (every course within 1 mile of the phone, nearest first, max 3, green card; your group's checked copy wins over OpenGolfAPI's; it isn't repeated in the lists below), then **Your courses** (built-in ones like Twin Creeks, plus every course your group has played — the copy from your last round there, so a fixed par or handicap sticks) and **Near you** (looked up as soon as Setup opens — the phone asks for location once if the site doesn't have it; blocked → the turn-it-on steps + Try again; nearest first, with miles). Typing 2+ letters searches by name (your matching courses first, then OpenGolfAPI results, nearest first when location is known; the list updates without stealing focus from the box). 9-hole courses show but can't be picked yet. **Can't find it? Enter the scorecard yourself** (a name box; the card is filled in on Save). **Nothing is preselected.**
  - Picking a course shows a card with its status and **Change**: "Getting the scorecard…" (it loads in the background while you do Players, Teams, …), "Scorecard ready · par 72 · from OpenGolfAPI / checked against the card / from your last round there", or what's missing ("Hole handicaps are missing… You'll fix it on the last step"). Then pick tees (from the course; same name for men and women gets "(M)" / "(W)").
  - **Data:** OpenGolfAPI (`js/coursedata.js`), free and keyless, built on OpenStreetMap — show "© OpenStreetMap contributors (ODbL 1.0) via OpenGolfAPI" wherever its data appears (Course step, scorecard card). Direct from the phone first; if blocked, the Supabase Edge Function `course-search` (GET only, our origins only, forwards search + one course; `verify_jwt` off because the publishable key isn't a JWT). A built-in course's `ogaId` makes search use the checked copy.
- **Save → Scorecard check:** a card above the summary: source, "Par 72 · hole handicaps 1–18" or the first problem, and **Check it against the card** (front 9 / back 9 grid of Par + Hcp inputs; opens by itself when something's wrong). Save stays off until the card is complete: 18 pars of 3–6, hole handicaps 1–18 each once, a name for an entered course, and not still loading.
- **Players:** tap names from past rounds of this crew (keeps their season history), or type **first and last name** in one box ("andrew duong" → Andrew Duong; one word → "Add their last name too"). Typing a crew-mate's name links to that same person (also a crew-mate from before last names: "josh reyes" → the old Josh). A crew-mate from before last names gets a **Last name** box on their row. A full name someone in another crew already has → "Someone named … already plays in another crew… Add a nickname" (Save re-checks every name). In the round, players show by **first name**; two with the same first name show as "Andrew D." / "Andrew S." (nickname if even that matches); Season shows full names. A nickname only ever shows when two people share the exact full name (Setup list, Season); the nickname box placeholder is "e.g. Tini Ryno" (`js/names.js`). Optional **Strokes** per player (blank = plays even). Helper text: "Giving a newer player 15 strokes = 1 stroke on the 15 hardest holes."
- **Teams:** tap players into Team A–D (one per cart), then **name each team** (defaults to `Cart A`–`Cart D`).
- **Matchups:** shows the three rotations in the default order with a **Shuffle** button, and the toggle **Carts swap foursomes every 6 holes** (on by default; turning it off = fixed foursomes and asks for Group 1/2).
- **Game:** game (none / Match Play / Plus-Minus), team score (Low Ball + Low Total / best ball / aggregate), max hole score, **no max on par 3s**, halves. *Advanced* fold: play off the low man, allowance %.
- **Save** → shows the join code and share link (safe to drop in the group chat), plus the **organizer link + admin PIN** (screenshot it, keep it private). This phone becomes the organizer automatically.

### 3. Enter *(default tab, where 90% of time is spent)*
- **Team Ryder Cup and Partner “Rider” Cup (handoffs 021 + 022, Nov 5): the calm screen.** `ryderEnterView` in `js/screens/enter.js`, root `.ry-enter.ce`. The app's own hole header (◀ Hole N ▶, organizer ⋯, top bar rules) is unchanged. Under it: the yardage card (`greenCard`, unchanged; only on your hole — the current one or the one you just finished, never on preview / locked holes); one **match line** `Andrew + Sean · 2 UP  vs Mike + Justin` (your cart's names left, truncating first; standing in mono, green only when you're up; opponents from the match on the hole shown, 3 carts = the one against the other cart in your group); your cart's two **flat rows** (5% divider, no card) with a 3px green **rail** in the left gutter; each row = name (+ `1 stroke · net 3`) and **4 bare pads** par−1 … par+2 + **⋯** (`ce-more` sheet: 1 … max on the same columns, Picked up = max, Clear score; a score outside the window takes the ⋯ slot). No jersey colors on Enter. The other cart = one quiet 60px row (`Sam – Jake –`, `Enter ›` / `Edit ›`) → `ce-theirs` sheet with the same pads; a score that player entered on their own phone is read-only (“From their phone”); the sheet closes itself 1.2 s after both are in, once taps stop for 1.2 s. **Next** pinned 16px above the tab bar: `Next hole · 4 to go` → `Waiting on Mike + Justin` → white `Next hole`; a tap while waiting nudges / opens their sheet. Status line only when something's wrong (offline: `Offline · your 2 scores will send when you're back`, Next says `Can't see … yet`; the global net pill stays off here; fixing a finalized round). Preview: `Up next`, read-only rows, `Back to hole N`. Locked (2+ back): `Played · locked · 1 UP after 6` + Edit (the standing through that hole). **Rewards** (022/motion.css values, rules in pure `js/reward.js`, re-exported from `ui.js`): every pick bumps its pad and draws its SVG mark (`ui.markSvg`); a word after the name, judged on net (`Net birdie`, `Double` …) fades out by itself (1.6 s, eagle+ 3 s, + ripples); a net double+ stamps + thuds; when the deciding score lands the standing rolls and `+1½ points` (engine hole entry `points.us`) swaps in for `vs …` for ~2.4 s — played once per hole (`glb.seen.CODE.pts`), ~300 ms after Enter draws when the score came from another phone (`… on 11` when you've moved on). State: `app.ui.ceReward` / `ceTap` / `cePts`; animated nodes carry `data-t0` and `ui.syncMotion` (mount + sheets) sets each animation's `currentTime`, so redraws neither restart nor cut motion; a timer redraws when a word ends. Reduced motion: no scale / draw / roll, only fades. The bullets below describe the older layout still used by 2v2, Match play and Scorecard only.
- **First open:** "Who are you?" sheet lists every player, grouped by cart. Tap yours and you're in. Taken names show "in use"; tapping one sends a "let them in" request to that player's current foursome. Skipping the sheet still lets you watch.
- **Header:** `Hole 7 · Par 3 · Hcp 3 · Max: none` with ◀ ▶ arrows (no swiping between holes since Oct 21: too easy to do by accident).
- **Going back to a hole:** ◀ steps back through **every** hole you've played, and **tapping the hole number opens a grid** of all 18 in play order, one row per matchup ("Holes 1–6 · vs Charmander"), with your score in each cell, "Now" on the hole to play, and holes ahead greyed. Tap a hole to view it on Enter. The hole you're on and the one you just finished are editable as usual; **two or more holes back open locked** (no − / +, a "Tap to edit" chip): tap the box to unlock it for that visit, so nobody fat-fingers an old hole. On a past hole the button reads "Back to hole N →" ("See the Board →" once you're done). Switch it up shows once per swap. Right after `Next hole →`, a toast shows `Hole 8 saved · Undo`; Undo jumps back to hole 8.
- **Matchup banner:** this hole's matchup with team names + live status, e.g. `Rotation 2 · Hogan's Heroes vs Fore Play · +1`.
- **Cart cards — the "enter you + your partner" mechanic:** players are grouped by team, **your cart on top** (known from the name you picked), the cart you're playing below (it changes at holes 7 and 13). Each card shows both partners side by side as two big score tiles, with the team's Low Ball / Low Total for the hole underneath, so entering your cart is two taps.
- **Score tiles:** an empty tile shows a **grey par**. **The first tap anywhere on an empty box (−, the number or +) is par**; after that − / + step (bogey = tap then +, birdie = tap then −), so a stray + never records a bogey. **Next hole waits until every box in your group has a score** — nothing is ever saved as par without a tap. While boxes are empty the button is greyed and says how many are left ("Next hole · 2 scores left"); tapping it anyway shakes the empty boxes, names who's missing in a toast, opens the other cart if all the missing scores are theirs ("Enter theirs here, or wait for their phone"), and pulls the latest scores so another phone's entries show up. (`fill_score` stays in the DB for older phones' queued fills but the app no longer calls it.) + stops at the max hole score. The player's name sits at the top of the tile (spanning it, above − / +) and the score dead center, level with − / +, so a birdie circle or bogey square never runs into the name. A dot beside the name for each handicap stroke on that hole (it doesn't push the name off center). Long-press clears.
- **70/30:** your cart takes ~70% of the space; the cart you're playing is **greyed** to one slim row of small scores (name + score) with a "Tap to enter" chip. A tap on the greyed cart never scores; it opens that cart at **50/50** (their tiles editable, yours greyed with "Tap to go back"). Tap yours to return to 70/30; any other hole opens on yours. A one-time tip ("You can enter scores for the other cart in your group too…") points at the greyed cart the first time your own cart is in and theirs isn't. On tall phones, spare height sits between the cards and the hole dots so Next hole stays at the bottom.
- **Jersey on a card:** a light tint plus a full ring in the cart's color (yours a thicker green ring). No edge stripes on rounded cards: they get clipped by the corners.
- **Next hole:** once all four players have posted, a full-width `Next hole →` button lights up at the bottom (thumb zone). No auto-advance, so nobody gets skipped mid-correction. Tapping it may first show a full-screen **Lock in** or **Close it out** card (7.10), or **Switch it up** after the last hole of a matchup.
- **Swap card:** after the last hole of a rotation is posted, `Next hole →` opens a short **Switch it up** screen: the rotation result (`Hogan's Heroes 7½ – Shank Redemption 4½`), who's next (`Holes 7–12 vs Fore Play · Tyler + Jake`), and "One cart waits, one moves up." Continue → hole 7 with the new foursome.
- Footer: 18-dot strip of completed holes · sync chip.
- **"While you were away" overlay:** on return, up to 3 headlines slide over the top of the screen; one tap dismisses.

### 4. Board
Today only. Headline at the top on the Teams view (the newest one, two for a few seconds when they land together; tap for all), then segmented controls for **Teams | Players** and **Gross | Net**. Teams are ranked by **official** points with a provisional chip for points beyond the official line; footer reads e.g. `Official through 9 · hole 10 provisional`. Tap a row → player detail sheet. Share icon copies the round link.
- **After Round final:** a `Final` banner on top plus a **See season standings** button. That's the end-of-round moment to show the group.
- **Finalize (organizer):** under the final card the organizer gets **Finalize round** (also Host → Rules → Finish the round; confirm sheet says how many scores are blank, if any). Once finalized the card reads `Final · locked`; everyone else sees "Scores can still be fixed until the organizer finalizes the round" before that. Finalized early (scores missing): a grey "finalized · scores locked" strip instead of the card.
- **Finished rounds open here:** opening a round that's over (finalized, or every score in) lands on the Board instead of Enter — from Home, the share link, or an old `/enter` link. Joining a finished round skips the cart-name and Today's game cards.

### 5. Matches — the showpiece
Segmented control **Rot 1 | Rot 2 | Rot 3** (defaults to the rotation you're playing; finished rotations show their final state).

- **Your matchup is the hero card, front and center:**
  - Team names and players at each end, yours on the left.
  - **Big point counters** at each end (e.g. `4½` vs `1½`).
  - **Tug-of-war bar of 12 points** (6 holes × 2): your points fill from your side, theirs from the other side, points not yet played sit in the middle. Half points fill half a segment. A dashed line marks the middle; **6½ clinches**.
  - Status line: `6 points left · you need 2 more to clinch`, then `Hogan's Heroes clinched the matchup`, or `Matchup halved 6–6`.
  - Hole strip (7–12, etc.) with two pips per hole (Low Ball, Low Total) colored by who took each point, split for a halve. Tap a hole to see the four scores.
  - When a point lands, the segment slides in and the counter ticks up (skipped if the phone has reduced motion on).
- **The other matchup** is one compact row below with its score and a mini bar; tap to expand it to full size.
- Clinch rule in general: a team clinches when its lead is bigger than the points left (works with ½ or 0 for ties).

### 6. Card
Segmented **Front | Back** (front nine, back nine); a 9-hole grid grouped **by cart** (name · 9 holes · total), so nothing scrolls sideways and nothing breaks when foursomes reshuffle.

- **Your cart always on top** (even if you're cart B or C), then the cart you're playing right now, both expanded.
- **The other two carts start collapsed** to one summary row each, e.g. `Fore Play · thru 9 · +3`. Tap to expand; tap again to collapse. Remembered per phone.
- Someone watching without a name picked sees every cart expanded.
- **This is where you fix past holes.** Tap a cell for any hole where that player was in **your** matchup (on holes 1–6 you can fix the cart you played then; on 7–12, the cart you played then) → an edit sheet slides up: `Hole 4 · Mike · Par 4`, the big score tile, − / +, Clear, Done. Same rules as Enter. Every other cell is view-only; the organizer can edit any cell.
- Enter is for the hole you're on; Card is for corrections and the big picture. (Enter's ◀ arrow also works for going back a hole.)
- Long-press a cell to see who last entered it.

### 7. Host *(organizer's phone only — players never see it)*
Segmented **Rules | Players | Activity**. Edit game rules mid-round, rename teams, add or change strokes, swap a player, correct par / hole handicap, edit any foursome's scores, approve a "let them in" request for any foursome, free up a player's spot, copy the organizer link. Bottom of Rules: **Reset scores** (replay from hole 1 with the same players and phones) and **Delete round** (gone for everyone; other phones show "Round deleted"), each behind a confirm. At the very bottom, collapsed: **Activity** — the audit log (time · who · what), newest first.

**What players would have used a settings page for, and where it lives instead:**

| Need | Where |
|---|---|
| Light / dark | Sun/moon icon in the top bar |
| Picked the wrong name | Tap your name chip → **Leave round** (confirm) → you're watch-only → pick the right name. No direct switching. |
| Share the round | Share icon on Board |

**Sheets:** *who are you?* (name picker; taken names show "in use" and offer "That's me — ask my foursome"), *player detail* (one player's 18-hole line, gross and net).

**Render flow** — no framework; each screen module exports `render(snapshot, ui)`:

```
Supabase ──realtime──► store { event, scores, deviceId, myPlayer, isOrganizer, offlineQueue }
                           │ any change
                           ▼
            scoring.compute(event, scores)  →  snapshot (every derived number)
                           │
            render(activeRoute, snapshot)   →  only the visible screen redraws
```

## 9. Design direction — Sundown base, Flighty-inspired layout, dark by default

- **Base look = Sundown** (`tiniryno-stack/sundown`, `frontend/src/theme.css`): sterile, finance-grade, monochrome shell, one restrained accent, Geist + Geist Mono, light/dark.
- **Layout ideas = Flighty** (screenshots via Mobbin): dark hero with a sheet over it, huge titles, big numeral columns, floating tab bar. Borrow the layout language only, not Flighty's branding, icons or imagery.
- **Dark mode is the default.** Light mode is one tap away (sun/moon in the top bar) for bright sun; the choice is remembered per phone.

### Tokens (Sundown's values)

```css
/* Fonts: Geist (UI + titles), Geist Mono (all scores and points), from Google Fonts
   with system-ui / ui-monospace fallbacks. Numbers also get font-variant-numeric: tabular-nums. */
:root, [data-theme="dark"] {                 /* DEFAULT */
  --hero:#000000;  --bg:#0B0C0E;
  --surface:#16181C; --surface-2:#20232A;    /* sheet, tiles/chips */
  --ink:#ECEEF1; --ink-soft:rgba(236,238,241,.60); --ink-faint:rgba(236,238,241,.36);
  --line:rgba(255,255,255,.09); --line-strong:rgba(255,255,255,.17);
  --accent:#ECEEF1; --accent-ink:#14161A;    /* active tab pill, primary buttons */
  --good:#34C281; --warn:#D6A23E; --bad:#F0564B;
  --sun:#F4C95D;                               /* Sundown's sun: headlines + Lock in / Close it out only */
}
[data-theme="light"] {
  --hero:#0B0C0E;  --bg:#F6F6F4;               /* hero stays dark in light mode too */
  --surface:#FFFFFF; --surface-2:#EFEFEC;
  --ink:#14161A; --ink-soft:#5A5F66; --ink-faint:#9A9FA6;
  --line:rgba(20,22,26,.09); --line-strong:rgba(20,22,26,.15);
  --accent:#14161A; --accent-ink:#FFFFFF;
  --good:#1E9E62; --warn:#A9802F; --bad:#CB4439;
  --sun:#A9802F;
}
:root { --radius-sheet:28px; --radius-card:18px; --radius-chip:12px; }
```

**Type scale:** title 34/800 Geist, tight tracking · section 20/700 · row title 17/600 (connector words like "vs" 17/400) · meta 13/500 `--ink-soft` · big numerals 34/700 Geist Mono · micro labels 11/600 uppercase, +0.06em tracking (`PTS`, `THRU`, `NET`).

### What we're taking from Flighty

| Flighty pattern | How it shows up here |
|---|---|
| **Hero on top, sheet sliding over it** with big rounded top corners | In-round screens: a compact black hero with the at-a-glance info (hole + matchup on Enter, the tug-of-war on Matches, the leader on Board); the `--surface` sheet below holds tiles and lists |
| **Huge, heavy screen titles** | `Leaderboard`, `Matches`, `Scorecard`, `New round`, `Who are you?` |
| **Big numeral column on the left of each row** ("1 DAY", "8 HOURS") | Board: points (`13½` over `PTS`) or to-par (`+5` over `NET`); Season: record |
| **Row anatomy:** small gray meta line, bold title with a lighter connector word, detail line | Board: `Andrew + Sean · thru 12` meta, **Hogan's Heroes** title; Matches: **Hogan's Heroes** vs **Fore Play** |
| **Green = good status** | `--good` for under par, your points, "Clinched", synced. `--bad` only for double bogey+ and errors |
| **Floating glass tab bar** (pill, blurred) **plus a separate round button** | Tab bar: Enter · Matches · Board · Card, active item as a filled `--accent` pill (Sundown's monochrome, not Flighty's blue). **Host** = the separate round button, organizer's phone only |
| **Circular icon buttons** (share, close, avatar) | Close on sheets, share on Board, your-name avatar chip, sun/moon |
| **Filled chips + outline pills** | Setup: filled `--surface-2` chips for Course / Tees / players; outline pills for toggles like "No max on par 3s" |
| **One saturated callout card** (PRO banner) | Headlines and Lock in / Close it out cards use `--sun`, the only warm color in the app |
| **Black launch screen with a dim icon** | Loading: black screen with a dim flag-in-cup silhouette while the round loads |

### Screen-by-screen

- **Enter:** compact hero (≈120px) with `Hole 8` big, `Par 4 · Hcp 7 · Max 8`, and the matchup line; the sheet holds the two cart cards and Next hole. Hero stays compact so the fit-the-screen rule holds on an SE.
- **Matches:** the hero *is* your matchup: names, big counters, and the 12-point tug-of-war bar; the sheet below holds the hole strip and the collapsed other matchup.
- **Board:** hero shows the current leader and `Official thru 9`; the sheet holds the rows.
- **Card, Setup, Season, Host:** plain sheet with a big title, no hero.

**UI patterns** (reference: Mobbin):
- **Floating tab bar** in this order: Enter · Matches · Board · Card; **Host** as a separate round button on the organizer's phone only.
- **Toasts** slide down from the top, one at a time, 3 seconds, tappable. "Let them in" requests use a sticky banner with two buttons instead, until someone answers.
- **Segmented controls** wherever there are 2–4 mutually exclusive options: Board (Teams | Players, Gross | Net), Matches (Rot 1 | Rot 2 | Rot 3), Card (Front | Back), Host (Rules | Players | Activity), Setup game options.
- **Coach marks — two, shown once per phone, tap anywhere to dismiss:**
  1. On the first score tile the first time Enter opens: "The grey number is par. Your first tap on the box makes it par, then + for bogey or − for birdie. Every box needs a score before Next hole." (`glb.coach.tile4`)
  2. On Board, the first time a provisional chip appears: "These points aren't official until the other foursome plays these holes."

Golf-specific rules:
- **Dark by default**; light mode one tap away for bright sun.
- Tap targets ≥ 48px; score tiles ≥ 64px. Primary controls in the bottom half of the screen.
- Scores in big Geist Mono. Under par in `--good` with a circle, bogey in `--ink` with a square, double+ in `--bad` with a double square.
- No hover-only UI; nothing needs two hands.

## 10. Build plan (one-shot order)

1. `supabase/schema.sql` (tables, RLS, write functions) → Andrew runs it in the Supabase SQL editor
2. `scoring.js` + `headlines.js` + tests — pass section 7 examples and scripted scenarios (comeback, streak, and a lead change that only fires when the trailing group posts) before any UI
3. `db.js` — load, device ID + name claim, RPC writes, realtime, offline queue
4. **Design tokens + app shell** (section 9: Sundown tokens, dark default, Flighty-inspired hero + sheet and floating tab bar)
5. Setup screen → creates the round, shows PINs
6. Enter screen
7. Board, Season standings (from Home), Matches, Card, Host, toasts, headlines + "While you were away", "let them in"
8. Fit-the-screen check: every screen at iPhone SE, 13 mini, 15/16 and Pro Max sizes with Safari's toolbar showing — no scrolling, nothing cut off
9. Deploy to GitHub Pages, smoke-test with two phones (one per foursome), including a blocked edit outside your matchup, the hole-7 swap, and a clear-the-browser rejoin

## 11. Setup status

- [x] GitHub repo `tiniryno-stack/golf-live-board` created (public)
- [x] Supabase project `golf-live-board` created (ref `yxreupqzwgjzhfosnjbj`, region us-east-2). URL and publishable key are in `BUILD.md`.
- [x] Apply `supabase/schema.sql` — applied Oct 16 (Andrew ran it in the SQL editor after the connector prompt kept cancelling); verified from the connector
- [ ] Andrew turns on GitHub Pages after the first code push: repo **Settings → Pages → Deploy from a branch → main, / (root) → Save**. Live at `https://tiniryno-stack.github.io/golf-live-board/`
- [x] Design direction set → section 9 (Sundown base, Flighty-inspired layout, dark default)
- [ ] At the course: open Setup, pick Twin Creeks, type names, name teams, drop the link in the group chat, everyone taps their name

## 12. Decisions log

- Halved holes → ½ each (Ryder Cup logic)
- Headline game → Match Play; points accumulate, nothing transfers between teams
- Plus/Minus → zero-sum running total of margins, uncapped by default
- Team score → Low Ball / Low Total (2 pts/hole) default; best ball and aggregate selectable
- Max hole score → double par default; optional no-max on par 3s
- Course → picked from a list (Twin Creeks only for now), never preselected
- Tee times → not needed
- Roster and team names → typed into Setup; "Run it back" reuses them
- Score entry → first tap = bogey; cart cards with your cart on top
- Rotation → carts swap foursomes every 6 holes so each matchup is played in person (default); fixed foursomes is a Setup toggle; matchup order default or shuffled
- Permissions → no player PINs. Join = tap your name; you can edit only your current matchup (your cart + the cart you're playing on that hole); organizer's admin PIN edits everything and settings
- Rejoin → same link, tap your name; if the old phone still holds it, anyone in that foursome taps "Let them in" (organizer as backup)
- Live updates → pushed over a websocket, no refreshing; in-app toasts for other players' scores and highlights
- No settings page for players → light/dark lives in the top bar; organizer gets a Host button via the organizer link
- Wrong name → no switching; **Leave round**, then pick the right name like a new join (claimed names still need "Let them in")
- Handicaps → optional **Strokes** per player, blank = even; literal strokes on the hardest holes; games always use net (identical to gross when nobody has strokes)
- UI patterns → floating tab bar, segmented controls, two coach marks
- Design → Sundown's look and tokens, **dark by default** with a light toggle; Flighty-inspired layout (hero + sheet, huge titles, big numeral columns, floating tab bar); Host as a separate round button for the organizer
- Audit log → v1; one line per write, written by the database functions, shown at the bottom of Host
- Season → V1-lite Season standings (player + pair W-L-H), reachable from Home and the final leaderboard only; never inside a live round. Round history list and deeper stats in V2
- Standings fairness → Board ranks by official points (holes every team has completed); headlines only fire on confirmed scores
- Notifications → 3-second toasts for scores/birdies; sticky headlines (lead change, comeback, streak, matchup/round final) with a "While you were away" card on return
- Matches → hero card for your matchup with big counters and a 12-point tug-of-war bar; other matchup collapsed; tabs ordered Enter · Matches · Board · Card
- Scorecard labels → Front / Back, not Out / In
- Matchup alerts → "Lock in" when you need nearly every remaining point, "Close it out" when this hole can clinch; full-screen card right after tapping Next hole, only for the two carts in that matchup
- Fixing mistakes → Enter's ◀ edits any hole in your current matchup, plus a 5-second Undo after Next hole; Card is for older holes from previous matchups
- Card → grouped by cart; your cart first (always), then current opponent, both expanded; other carts collapsed; tap a cell from one of your matchups to edit it
- Layout → high-yield info never under a scroll (Enter fits entirely, top/tab bars pinned); long pages like leaderboards may scroll; no sideways scroll; portrait only

- Practice rounds → organizer can Reset (clear all scores, keep everything else) or Delete a round from Host (added Oct 16 for test runs before the real round)
- Playtest changes (Oct 16) → see 13a: start on 1 or 10, carts pick team names, jersey colors, team bars, compact player board, 70/30 Enter, blank-tile −/+ steps from bogey, no back button in a round

Still open: nothing blocking. Design direction (section 9) is final.

## 13a. Changes from the Oct 16 playtest (built)

- **Oct 22 · features 011 + 013 (green card on Enter, behind `FLAGS.gps`) + 012 (dock glow, Matches card).**
  Team Enter lost the rotation strip (live). With the flag on and a course that has green data, Enter shows
  front / middle / back yards from the phone to the green under the hole header (one component, Regular 92px or
  Compact 68px, picked by measuring whether the score pads still fit at full size), the name row goes, the course
  name moves into the hole subtitle; states finding / weak / denied / hidden (no data, GPS off for the round,
  > 600 yd). Math in `js/geo.js`, Twin Creeks' greens from OpenStreetMap in `js/geodata.js`, the watcher in
  `js/gps.js`. See `docs/design/yardages/NOTES.md` for the plan beyond Twin Creeks.
- **Oct 22 evening · GPS yardages stage 3 (any course).** New table `course_geo` (one row of green outlines per course
  key; anon reads, service-role writes) and Edge Function `course-geo` that builds it: OpenStreetMap greens / hole lines via
  Overpass matched to our scorecard's pars (with the +9 shift when a mapper swapped the nines), then Mapbox satellite imagery
  traced by Claude for the holes OSM lacks (numbered from our pars; a beam search fills what the model leaves), refined hole by
  hole while the 60 s budget lasts, saved `ready` / `partial` / `failed`. The app (`js/geoload.js`) asks for a course's greens
  when Setup picks it and when a round loads, caches them on the phone (`glb.geo.<course_key>`), and the card simply stays off
  until they arrive. Twin Creeks keeps its built-in copy. Rules sheet credits OpenStreetMap + Mapbox when a card is on.

- **Start on hole 1 or 10** (`settings.startHole`, Setup → Course and Host → Rules). Rotations are play-order positions, so starting on 10 the matchups are holes 10–15, 16–18 + 1–3, 4–9; the official line, swap cards, alerts, foursome editing rights (`_same_foursome`) and let-them-in all follow play order. Screens always show real hole numbers.
- **Team names by the carts:** after joining, an unnamed cart gets a full-screen "Name your cart" card with six quick names (Bulbasaur, Charmander, Squirtle, Chikorita, Cyndaquil, Totodile). Either partner can pick; a name another cart has is greyed out and refused by `pick_team_name` (locks the round row). Tap your cart's name on Enter to change it. The organizer can still type names in Setup (team names now sit at the top of the Teams step) or Host.
- **Jerseys:** your own cart is always green on your phone; every other cart has a fixed away color that's the same for everyone — A orange, B blue, C pink, D violet (no red: red means double bogey). Used on Enter, Matches (counters, tug-of-war, pips), Board, Card and Who are you.
- **Board → Teams:** each team gets a bar in its jersey color — solid = official points, hatched = provisional; Plus/Minus bars grow left/right from even. **(Oct 17, final version)** The Board now **ranks on every point won so far** (`liveStandings`), and the big number includes them; the part won on holes the other foursome hasn't played yet is provisional: a "1½ prov." chip by the name (already in the number) and, on the bar, striped past a **divider line** where the confirmed points end. Match Play bar = points ÷ the most points any team could have won so far (max `available`: 2 per hole + each finished matchup's bonus), the same scale for every team, so the longest bar is always first. Hero: live leader, "Leader · official thru 9 + provisional". Coach tip key bumped to `prov2` ("These points already count…"). Headlines (lead changes, comebacks) still fire on the official line — confirmed moments. Final standings/recap are the same either way once all holes are in (the recap's bars use share of points on offer, `officialAvailable`). **Board → Players:** one compact line per player (rank · to par · name + team · thru · total) so all 8 fit on a 15/16 without scrolling; headlines show on the Teams view.
- **Enter, their cart greyed:** 70/30 with the other cart greyed to one row of small scores; tap it for 50/50 to enter their scores, tap yours to go back (see section 3). **Card:** your cart is always the top block, then the cart you're playing.
- **Headlines:** color-coded by the team on the positive end (yours green, others their away color); one at a time on the banner and Board, two only briefly when they land together (see 7.10 display).
- **Today's game:** after you pick your name (and name your cart, if asked), two swipe cards built from the round's settings, then **Let's play** → Enter. Once per phone per round; Skip any time; reopen from the ⋯ menu (watchers too). Card 1, how a hole is scored: game, points per hole (Low Ball / Low Total, or best ball / total), what a push is worth, Plus/Minus cap, a worked par-4 example, net-score note when anyone gets strokes. Card 2, your day: your cart and partner, each rotation's holes and opponent ("other group" in fixed foursomes), points per matchup and on the day, how the day is won, tee off on 10 if so, swap rule, pick-up max. Tiebreakers and other low-yield rules stay out. Watchers see every matchup instead. Fits an iPhone SE without scrolling.
- **Matchup win bonus (Match Play, added mid-round Oct 16):** the winner of each matchup gets **+1** on the Board once all its holes are in; a halved matchup splits it like a pushed hole (½ each, or nothing when ties score nothing). It's official once both foursomes are through the matchup's last hole, provisional before that. Setting `matchBonus` (1 / 0, default 1 so older rounds get it), on Host → Rules and Setup → Game. Counts toward lead-change headlines and Season points. Not used in Plus/Minus. **Board → tap a team:** breakdown sheet with each matchup (holes, opponent, score, status, +1 for the win), the total, and official vs provisional.
- **Par first (after the Oct 16 round):** blank tiles show grey par; the first tap on any button is par, then − / + step. New coach tip.
- **Every box needs a tap (Oct 16, later):** Next hole no longer saves blanks as par. It waits until your whole group has scores ("Next hole · 2 scores left"); a tap while waiting shakes the empty boxes, names who's missing, and opens the other cart if only theirs are missing. Coach tip bumped to `tile4`.
- **Finalize + lock (Oct 16, later):** the organizer finalizes the round from the Board's final card or Host (`finalize_round`, `events.finalized_at`). Every phone then locks — **the organizer's too** — and the server refuses players' score changes. Enter shows **Final** with See the final Board · Round recap · **Fix a score**: on the organizer's phone (PIN already saved) it unlocks in one tap; anyone else gets a PIN sheet. While unlocked, Enter's matchup line reads "Fixing a finalized round · **Done**" (Done locks it again); the unlock is in memory only, so a reload or a re-finalize locks it again. Writes go through `admin_upsert_score`. Host can **Reopen round**; Reset also reopens. Finished rounds (finalized or complete) open on the Board.
- **Add a course (Oct 17):** Setup's Course step searches OpenGolfAPI (name or near me, nearest first) with your group's courses first; the scorecard loads in the background; Save has a scorecard check that blocks gaps (missing hole handicaps, odd pars). Enter-it-yourself for courses it doesn't have. Twin Creeks' OpenGolfAPI card matched ours exactly. Backup route: Supabase function `course-search`.
- **Course you're at (Oct 20):** Setup looks up nearby courses on open (no more "Find courses near me" tap; the phone asks for location once). A course within 1 mile goes on top as "Looks like you're at" (up to 3 if clubs sit side by side) so it's one tap at the first tee.
- **Crews + people (Oct 21):** new tables `crews`, `people` (first/last/nickname, id = roster `personId`), `crew_members` (rounds, last played), kept in step with every roster by the `events_sync_crew` trigger (practice rounds skipped; a clashing full name never blocks a round). RPCs `crew_people(crew)` and `person_name_check(first, last, nickname, crew, person)` (says who only for your own crew; yes/no otherwise). Full names are unique app-wide (nickname to be a second one). Setup requires first + last names; rosters carry `firstName` / `lastName` / `nickname` and `name` = the display name. Applied to the live project Oct 21: 1 crew, 9 people, round counts from the rounds. Next: crew names + invites, seasons with dates, recent-group chips, team names reserved per pair (first 151 Pokémon).
- **Night Round redesign (Oct 21, merged to `main` the same day):** new tokens (dark + light), pill tab bar, score marks on every score, segmented controls, expand-in-place. Enter: stacked rows (team) / "you first" with score sources + one-tap pad (individual). Matches: a segment per match, Low Ball · Low Total table, the other match opens in place. Board: leader hero ("up 4½ on you"), hatched provisional. Card: classic grid with marks, other group in place; player card with stat tiles. Setup: Course → (Which course?) → Players → Pick a game → (2v2 partners | carts → matchups) → Round is live; Scorecard check screen. New games: Match play 2–6, 2v2 with switching partners, cart game at the turn, custom matchups, keep tee times by default. Spec + plan: `docs/design/`.
- **Design system (Oct 21, same branch):** first version (tokens.json + README + one spec per component, from Claude Design), since replaced by `docs/design/design-system/` (tokens.css + tokens.json + README + 17 component specs; see the next entry). `css/styles.css` uses its token names and values exactly (`--surface-1`, `--text`, `--text-muted`, `--cart-you`, `--cart-a…d`, `--tint-*`, `--double`, `--warn`, `--button`, `--space-1…6`, `--radius-sm…2xl`, `--tap-min`, `--stepper`, `--button-primary`, `.ts-*` text styles); older names are aliases. Geist Mono loads 400–700. Light/dark moved to Home and the round ⋯ menu; Setup's progress bars sit in the top bar; Board's share is top right. `npm run design:compare` renders every mockup (`tests/design-mockups.mjs`, with `tests/design/dc-runtime.js` standing in for Claude Design's template runtime) and the app at 393×852, then writes side-by-side images to `tests/screenshots/design/vs-*.png`.
- **Design system build (Oct 21, branch `design/design-system`):** `css/tokens.css` = the design system's tokens (drift test); only the 6 type sizes; green only for you, red only for double bogey / errors, amber only for warnings and stakes (test keeps retired names out). Button / SegmentedControl / BottomSheet (swipe down, 48px close, tab bar hides) / Toast (from the bottom, 2 s / 5 s with Undo) / EmptyState (`ui.empty`) / TextField states. No swiping between holes; swipe right = back in Setup. New: Home (name, Playing now card, recent rounds with results from `glb.recent`, Join with code sheet; Run it back moved to the ⋯ menu), Board + Matches before the first scores, course search with no results (`didYouMean`), Handicap sheet (HCP pill), Fix-a-hole sheet (organizer's hole menu ⋯ on Enter), Rules sheet (Matches → Rules), offline connection pill.
- **Partner “Rider” Cup (Oct 21, branch `design/design-system`):** the cart game's new name (game id stays `carts`). **6 players = 3 carts:** `threeCartRotation()` is one 18-hole rotation with A v B, A v C and B v C at once; each cart plays both others on every hole (Low Ball + Low Total against each, so 0–4 points a hole, +1 for winning each matchup). Groups: A + B in the first tee time, C in the second; always `rotationMode: 'fixed'`. `gameFix` knows the allowed sizes (6 or 8: "Add 1 more player (8) or remove 1 (6) to play this."). `matchesFor()` lists every match a cart has on a hole; Enter's match line shows both, Matches has a segment per match you're in (the third matchup under ALSO), the hole grid splits an 18-hole matchup into rows of 6, Today's game says "4 points every hole", and Lock in / Close it out checks both matchups and names the cart.
- **A player's own entry wins (Oct 21, branch `design/design-system`; database part applied with the merge):** someone entering for another player can't change or clear a score that player entered on their own phone: `upsert_score` returns `own_entry` with the player's number, and the phone takes it back with a toast ("Sam entered 4 on hole 1 on their phone · A player's own score wins"). Entering for someone who hasn't entered yet works as before; the player can always change their own; the organizer (`admin_upsert_score`) still overrides; once someone else's number is in, it's editable again. Mirrored in `tests/mock-supabase.mjs`.
- **Tee times (Oct 21, branch `design/design-system`):** optional `settings.teeTimes` (`"HH:MM"` per tee time, group order; default `[]`, old rounds unaffected). Host → Rules has a time picker per tee time; the Who sheet and incoming-score toasts say "8:40 tee time", or "1st tee time" / "2nd tee time" when none is set (`teeTimeName`, `teeClock`, `groupIndex` in `scoring.js`). The audit log gets plain names for `teeTimes`, `startHole` and `matchBonus` (`_setting_label`; applied with the merge).
- **Second design handoff (Oct 21, branch `design/design-system`):** `docs/design/design-system/` replaces the first system: `tokens.css` (dark default, `html.light` / `[data-theme="light"]`; colors, spacing, radius, sizes, shadows, 6 type styles), `tokens.json`, a README of rules (green only for you, red only for double bogey and errors, button / input states, toasts, bottom sheets, empty states, light-mode shadows, gestures) and 17 component specs. New mockups: Home, Home empty, course search with no results, Handicap / Fix-a-hole / Rules sheets, Board before the first scores. Build plan and open items: `docs/design/BUILD-PLAN.md`.
- **Home screen app (Oct 21):** iPhone keeps a home screen app's storage apart from Safari's, so adding the icon gave a new device ID (no rounds, no crew). Home (iPhone Safari) → **Add to Home Screen** writes this phone's keys into the link after `#move=` (never sent to a server); iPhone saves that link with the icon; the home screen app copies them in on first open and clears the link. Safari and already-set-up home screen apps ignore it. In the home screen app (`html.standalone`) the tab bar sits lower, inside the home line's safe area. Apple touch icon + "Golf Board" title. No manifest on purpose (its `start_url` would drop the saved link).
- **Test with 8 phones (Oct 19):** `sim.html` (laptop page) makes a practice round and shows 8 phones as iframes of the app with `?sim=1…8`; `db.local` prefixes every key with `simN.` so each is its own device (own ID, name, PIN). Phone N is signed in as player N (`claim_player` with that phone's device), phone 1 holds the organizer PIN; join cards and tips are pre-dismissed. **Play a hole** calls each phone's own `setScore` (so `updated_by` is that player), refetches, then taps Next hole / Continue. Practice rounds get their own crew (`crew_id` null → new), so Season standings for the real group are untouched. On screens ≤700px (`body.narrow`) it shows one test phone full size with a 1–8 switcher (the hidden 7 keep running; Play a hole still drives all 8) and tucks the Next-hole checkbox, Reset and Delete under **More**.
- **Any number of players (Oct 20, on the course):** Setup no longer needs 8 players in 4 carts. Any other roster saves with no cart game (`game: 'none'`, no teams, fixed groups); up to 4 players are one group (`g1`) and enter each other's scores in one "Your group" card on Enter.
- **Split point, 2–4 players (Oct 20, on the course):** `settings.solo` (stored with `game: 'rotationMatch'`). `soloView` makes each player a one-player team (ids A–D in roster order, so jerseys work) and sets the view's game to `splitPoint`; `computeSplit` gives each finished hole 1 point to the low net score, split 1/k among k tied for low. `game.holes[]` has `{ hole, pos, complete, net, points, winners }`; `matches`/`rotations` are empty; standings rows add `won` / `split` (holes) and `available` = holes finished. Turned on from Setup → Game or Host → Rules (**Match play**), mid-round too: it's computed from the scores, so it recounts from hole 1. Screens: Enter shows everyone's points under the hole; Matches = totals + a hole-by-hole table (scores, who took the point, ½ ⅓ ¼); Board rows say "3 won · 2 split"; tap a player for their holes and who they split with; Today's game is one card. `fmtPts` shows ⅓ ⅔ ¼ ¾ and other fractions as decimals (0.58). Not counted in Season standings. (Same day, an earlier version had every pair play its own match; replaced.)
- **Hole grid + locked holes:** tap the hole number for a grid of all 18; view any hole you've played; two or more back are locked until you tap the box (see section 3).
- **Round recap:** when the round is final, the Board's top becomes a big tappable card (trophy · winner · "win the day · 39 pts · players" · "Round recap & scorecards →"), replacing the repeated final headline; the ⋯ menu has it too. It opens a swipeable recap of keepsake images drawn on a canvas (`js/screens/recap.js`, no libraries, dark Sundown look, 1080 px wide): **Final leaderboard** (winner, standings with bars, every matchup with its +1), **Your scorecard** (gross / to par / net if you get strokes, front and back nine with birdie circles and bogey squares, birdies-pars-bogeys counts), **Your cart** (both partners, Low Ball / Low Total per hole, your matchups), **Full report** (standings + all 18 holes for everyone, by cart). **Save or share** sends the PNG of the card you're on to the phone's share sheet (Save Image, Messages…), or downloads it on a laptop. Watchers get the leaderboard and full report.
- **Home:** recent rounds are tappable cards with **Open**; "Run it back as a new round" is a small secondary link.
- **Practice rounds:** organizer Reset scores / Delete round (see 5.1).
- **Team Ryder Cup (Nov 3, for the Nov 9 birthday round; `docs/` handoff `team-ryder-cup-handoff.md`):** game id `ryder`, 8 / 12 / 16 players = 2–4 carts a side. `roster.sides = [{ id: '1'|'2', name, teamIds }]`; cart ids carry the side (`1A`…`1D`, `2A`…`2D`); cart k of each side = tee time k (`groupId` `gk`). `settings.ryder = true`, `rotationMode: 'fixed'`, `matchBonus: 0`, `settings.lineups = [{ fromHole, foursomes: [[cart, cart], …] }]`. `ryderView` builds the engine's rotation: holes 1–6 your foursome's cart, then rotation i pairs cart k with cart k+i of the other side (compared hole by hole across tee times); a Host **lineup** from hole N puts carts together AND makes them opponents until the next lineup; matches split where the pairs change (and at 7 / 13), so a match cut short still counts as a match (`toWin` = matches / 2 + ½). **Each match = 1 point to the side** (½ halved; counted once decided: all holes in or clinched); `game.sides[]` = `{ sideId, name, teamIds, points, officialPoints, provisionalPoints, matchesWon/Halved/Lost, left, total, toWin, clinched, rank, shared }`; cart standings still exist for breakdowns. `sameFoursome` (+ SQL `_same_foursome`, migration `2026-11-03-team-ryder-cup.sql`) reads `lineups`. Colors: your cart green, side 1 blue (`--t-B`), side 2 orange (`--t-A`) on every phone. Setup: Game → one **Sides & carts** screen (side names, tap two names to swap; players in order = side 1 then side 2, pairs = carts). Screens: Board = side hero + side rows + match list; Matches = side score card + matches by rotation (yours first, hole table folds open); Enter header "vs Sean + Baker · UP 1 · 1½–½ · thru 1"; Today's game = one card; Rules rows; recap cup image; Host → Rules has the lineup editor (New lineup from hole N, prefilled with the scheduled matchups → tap carts to swap → Use → Save; every other phone toasts "Lineup changed from hole N"). Headlines rank **sides**: "Team Josh take the lead 4–3", "Team Andrew clinch the cup — 6½–3½ with 2 matches left", "Final: Team Andrew win 7–5" / "share the day 6–6"; cart-level clinched / final texts stay. `sim.html` → **Team Ryder Cup · 16 phones** (the handoff's 16 names, 4 tee times). A 6–6 day is shared (no tiebreak).
- **2v2 board headlines (Nov 2 audit of round BSZTH, fixed Nov 3):** `pairView` makes one team per pairing (six over the day with switching partners), so lead change / comeback / round final ranked pairings against each other, including ones from finished rotations ("cut the gap to Justin + Sean"). Board-level headlines now rank the unit the day is decided on (`unitOf`): people in 2v2 (`game.people`), sides in the Team Ryder Cup, carts otherwise; `h.unit` marks it and `headlineColor(mine, h, me)` colors a person green only when it's you. Match-level headlines are unchanged.

- **Team Ryder Cup v2 (015/016, Nov 3):** engine `scoring.ryderState` (a hole counts only with all four scores, clinch at 6½ freezes hole points, nothing provisional), screens in `js/screens/ryder.js` (Board cup card + flags + match sheet, Matches), Setup Carts → Draft → Tee times, Enter = one card + one-row ScorePad (`ryderEnterView`). Sides are neutral grey; only your cart is green.
- **Design system v3 (017, Nov 4):** repo copy of `docs/design/design-system/` synced to v3 (6 new components: CupBar, MatchRow, MatchFlag, HoleStrip, HoleProgress, GreenCard; TabBar / ScorePad / GameOption / LeaderboardRow / TeamCard / ScoreStepper / ExpandInPlace updated). `--cart-e` / `--cart-f` and the new `--glass` now come from tokens.css (`npm run tokens`), so their overrides left `css/styles.css`. Rule recorded: Team Ryder Cup screens are the standard for every game; ScoreStepper, ExpandInPlace and LeaderboardRow are legacy.

- **Partner “Rider” Cup on the Team Ryder Cup screens (018, Nov 4):** no engine or DB change. `js/riderview.js` (pure, `tests/rider018.test.mjs`) reshapes `game.matches` into the `ryderState` shapes plus cart names/colors (hole points keep counting after a clinch: they're the standings). Enter = `ryderEnterView` (above). Matches = the 015 screen with cart colors, picker by match id (3 carts: two `vs …` segments), “+1 to the winner” line; watching another match moved to the Board's read-only `ryder-match` sheet. Board = ranked carts in one card (official / provisional header, today's bars), headlines, Teams / Players, then the 015 rotation strips (center: `thru n` / `done` / `vs <next>`); Players = the thru / gross / proj / net table. Today's game = one page (the spec's 2×2 cart tiles left out: they repeated the match list and made it scroll). Setup: Carts (“Who rides together?”, cart-color outline + names) → Tee times (tap two carts to swap them, your matches, “Game & matchups · Optional”) → Start. New tip key `glb.coach.pad1`. Fixed on the way: the 016 Enter couldn't scroll Next clear of the tab bar on small phones (`.ry-enter` grows now). Tests (Andrew, Nov 4): fit and smoke run at iPhone 15/16/17 sizes only; the geo fixture's partial row is stamped fresh (rows older than 7 days get rebuilt).

- **Team Ryder Cup final card (019, Nov 4):** once every match is done (or the round is finalized) the Board's cup card becomes the result card (`finalCard` in `js/screens/ryder.js`): FINAL · 12 MATCHES (FINAL · LOCKED once finalized), trophy, the winner + “wins the cup” (“Cup shared” at 6–6), the score, the 12-segment bar, “Clinched on hole N · MVP cart …”, Round recap + Share the result (share sheet with the recap's leaderboard image and one result line; copies the line where there's no share sheet). Green outline and wash only when your side won. Organizer's Finalize round sits under it until finalized. Under it: each side's carts (record W–L(–H), match points), then the rotation strips so every match stays reachable. Final headline copy: “Team Andrew take the cup 7–5” / “Cup shared 6–6”. No engine change.

- **Brand mark + one loading screen (020, Nov 4):** no engine or DB change. Brand files: new `icon-180.png` (label still "Golf Board"), `favicon.svg` + `favicon-32.png`, seven `apple-touch-startup-image`s in `img/startup/` (portrait media queries, standalone only; no manifest), `img/mark-dark.svg` / `mark-light.svg` (Home header) and `img/lockup-dark@2x.png` (recap stamp). **Loading screen** `#loader` replaces `#splash`, the in-page "Opening…" spinner and the No signal page: markup + styles inline in `index.html` (drawn from the first paint, before the CSS loads; the ball already orbits via CSS), driven by `js/loader.js` (`initLoader`, `showLoader` from `loadRound`, `updateLoader` on `loadError`, `loaderReady` after Home renders / after `app.snapshot` is in, `hideLoaderNow` on a crash; pure `lapWait` / `loaderState` / `loaderText` in `tests/loader020.test.mjs`). The mark's top sits 300px down, where the startup image draws it. Ball = a putt on the ring's lip, one lap per second; on ready it finishes the lap (`animationiteration`, timer fallback `1000 − elapsed mod 1000`), drops into the ring (460 ms) while the ring dips, then the screen fades (60 ms + 280 ms). Opening a round: "Opening CODE…" at 1.5 s, "Still connecting…" at 8 s, No signal on `app.loadError` (ball stops; Try again = `retry-load`, restarts at state 1). Opening a round from inside the app (Home → a round) also puts the screen up, at once (no fade in). Reduced motion: ball holds at the top-right, ready = fade only. `renderRoundState` no longer draws loading / No signal. Home title = 30px mark + "Golf Live Board" (ring on the capitals, 10px gap). Recap footer: round code bottom left, the lockup bottom right (50 canvas px ≈ 18pt, ring + wordmark recolored to text-muted, ball green).

- **Calm team Enter + rewards (021 + 022, Nov 5, branch `design/021-enter-calm`):** no engine, sync or DB change. Replaces the 016 card / ScorePad window / flag / progress strip / “Synced” on Rider + Ryder Enter (see §8.3). New: `js/reward.js` (022's rules; `standing` writes halves as ½), `ui.markSvg` / `ui.smallMark` / `ui.syncMotion`, sheets `ce-more` + `ce-theirs` (`enterSheets`, registered in sheets.js), tips `glb.coach.pad2` / `oppcart4`, `app.closeSheet` redraws after a `ce-` sheet so a waiting points moment starts on the screen underneath. Flagged values (no token yet): the 5% divider (`--ce-line`, proposal `line-faint`) and the dark red on the white pill (`--ce-dbl-pill` = `#b42318`, the light theme's `--double`; in light mode the pill is dark, so it uses the dark theme's `#ff6b6b`). Sheet titles use the BottomSheet title (17/600) rather than the mockup's ~24px (type-scale test). Test: `tests/enter021.test.mjs`; fit-test selectors moved to the new markup; the smoke suite's Enter steps still drive the 016 markup and need rewriting.

- **Matches: who won each point + Enter card (023, Nov 6, branch `claude/beautiful-hopper-pruav7`):** no engine, sync or DB change; views + one pure helper. Replaces the 015 Matches screen for the Team Ryder Cup and Partner “Rider” Cup (Plus/Minus keeps the old screen, out of scope). **Matches** (`ryderMatches` in `js/screens/ryder.js`, class prefix `rm-`): one screen, no scroll — head (vs names + “they’re on 10 · you’re on 11” / “Holes 1–6 · final · Back to live”), a one-line rotation picker (`1–6` / `7–12` / `13–18` with `W` / `L` / `½` / `LIVE`), a score card (kicker, pair names over mono points, a bar that fills from each side with the 6½ line + “N pts left” / “6½ wins”), six hole tiles showing **your points** on that hole (green > 0, muted 0, `–` in-not-counted, blank), then four score columns with the ones that didn’t count **dimmed** (number → muted, circle/square outline → `--line`; a double keeps its red rings), and Low ball / Low total winner lines or the not-counted line. The 015 dots, legend and kicker are gone. **Pure `holeLines(hole, usNames, themNames, strokes?)` in `js/riderview.js`** (`tests/matches023.test.mjs`) builds the dimming + every word from the engine’s hole entry (`net`, `lowBall`/`lowTotal`, `whoIsIn`) and never re-scores. A score counts, once all four are in, only if it wins or ties low ball or low total on **net**. **Enter** (`ryderEnterView`): the header is left-aligned (`Hole 11` · `Par 3`, then ◀ ▶ ⋯; the ⋯ is the round menu, whose first item for the organizer is `Fix hole N`), dropping Hcp and the course name; your cart’s two rows sit in one `surface-1` card (16px inner padding) in place of the green rail, and the other cart’s quiet row leads with `Your group` when that cart isn’t your opponent this hole. **Motion (§4):** holes counted since you last had Matches open on this match get a 1px dashed ring + a staggered pop (≤4); the seen set is `glb.seen.CODE.mx` (recorded in the Matches `mount` once shown, 2s or at once on the first visit); rings fade at 2s; survives redraws via `data-t0` + `ui.syncMotion`; reduced motion keeps rings, drops the pop. **Flags (decided):** `½` in the picker for a halved rotation is drawn (`text-muted`); the not-counted line says “a net 4” when that player has a stroke; `Fix hole N` moved into the round menu; the title (24) and the score points (40) map to the 32 display size and the dash to 17 — the six type styles have no 24/40/20 (the design system has none either), so these are flagged rather than adding type tokens; the card-number roll and bar width-ease from §4 are left for a later motion pass; §5 (replay a finished rotation) was not built, as the handoff says.
- **Board match sheet follows Matches (Nov 6, after 023):** Board → tap a match opens `ryderMatchSheet`, now drawn from the same pieces as Matches (`rmCard`, `rmStrip`, `rmDetail` in `js/screens/ryder.js`): title + `Holes 7–12 · live`, the score card, the points tiles, the four scores with dimming and the Low ball / Low total lines. Your own match keeps your green; anyone else's match is `.rm.plain` (no green: names / points / bar in `text`), its kicker names the leader (`THRU 3 · ANT + STEVE 1 UP`, `FINAL · JOSH + BRANDON WON 7–5`) and `holeLines(…, { mine: false })` words the not-counted line neutrally (“Josh + Brandon are in. Andrew + Alex haven’t posted yet.”). Sheet title = the BottomSheet title style (17/600). Tiles in the sheet: tap = that hole, no new-since motion. Plus/Minus keeps the old sheet.
  **Council pass (same day):** the sheet no longer repeats the pair names (title + kicker + card): `rsCard` = one top line (`HOLES 7–12 · LIVE` · `THRU 3` / `THRU 3 · ALL SQUARE` / `HALVED`), both sides on one baseline with a reserved label row (your margin under your pair on your match, `2 UP` green / `2 DN` muted; else `1 UP` under the leader; `WON` under the winner), someone else's match = fixed colours by side (left pair white = your side in Team Ryder Cup, right pair grey; name, points, bar), only the label moves with the lead; FINAL drops the pts-left line; on someone else's match a counted hole tile shows the winning side's points in that side's colour (`+2` white = left pair, grey = right pair, `AS` for a split hole).

- **Who you are: phone owner, auto-join, “I’m not Baker” (024, Nov 6, branch `claude/beautiful-hopper-pruav7`):** no engine change; one new additive RPC. Words: person (the human, `personId`), device (one browser storage), claim (device = player in a round, unchanged), **owner** (the one person a device belongs to), playing as (this round's claim). **Owner** = `db.owner` → `glb.owner = { personId, name }` (moved by Add to Home Screen): set on the first real pick after a one-time confirm (“You’re Sean Smith? · 8:40 tee time · with Andrew” → Yes, that’s me / Pick again), or by a crew “Which one are you?” on a phone with no owner; never from a practice round or a player without a `personId`; never changed by playing as someone else; cleared (stored `{ personId: null }`) only by “I’m not X” when X is the owner. One-time migration (key never written): the first crew `me`, else the first `glb.people`. Crew `me`, `glb.people` and `syncMyRounds` follow the owner only. **Joining** (`maybeAskWho`, once per device per round, never on a redraw): pure `joinPlan({ owner, roster, claims, deviceClaim, practice })` in `js/identity.js` → `open` (this device has a claim) / `auto` (owner on the roster by `personId`, spot free: `claim_player`, toast “Playing as Andrew · Not you? Tap your name.”) / `ask` (owner taken: the taken sheet, one tap to Ask to join) / `pick` (no owner, owner not on the roster, or a practice round: Who are you?). A failed auto-join falls to a sheet and never loops. Who are you? is grouped by tee time (header only when tee times are set) → cart (`whoGroups`). **Undo:** `not_me(p_code, p_device_id)` (schema.sql + `supabase/migrations/2026-11-06-not-me.sql`, **applied to the live DB Nov 6** and verified with a rolled-back anon test, + mock; claims now carry `claimed_at` in the mock) deletes this device's claim and relabels that player's rows whose `updated_by` is still their name and `updated_at` ≥ `claimed_at` to `'<name> (picked by mistake)'`, so the own-entry rule stops locking them; logged. You sheet: “Playing as Sean · Not you?” (or “Playing as Sam this round · this phone stays Andrew’s · Not you?”), plus **I’m not Sean**; Switch to watching unchanged; the Leave sheet no longer suggests it for wrong names. **App-only gate (logic only):** `app.mustUseApp()` = `FLAGS.appOnly` (off) && not standalone && `db.isPhone()` && no claim here; it opens the Add to Home Screen sheet for that round, whose move link carries the round code (`moveLink(code)`; `db.moved` opens `#/e/CODE`); `glb.hasApp` is set when Add to Home Screen is tapped. Tests: `tests/identity024.test.mjs`. **Decided:** a practice round never auto-joins; the taken case opens the taken sheet directly (one tap to ask) rather than the list with the name pre-selected; closing the confirm without answering leaves the phone with no owner (it asks again next first pick).

- **Team Ryder Cup lobby: join days ahead, play on Saturday (025, Nov 6, branch `claude/vigilant-hopper-wlls0o`):** a
  Team Ryder Cup round can be opened as soon as the organizer has the 16 names ("Invite now, draft later"), before carts,
  the draft and start times. `settings.lobby = { stage: 'lobby'|'teams'|'ready'|'off', startTime 'HH:MM', tz (IANA),
  opensAt ISO|null, openedEarly, notice {text, at, until}|null, cohost playerId|null, hostName, prevStage }`; absent / null on
  every other round. **Pure `js/lobby.js` decides everything** (`lobbyState(event, nowMs)`, `opensAtFor` across zones +
  DST, `nextHostStep`, `lobbyCounts`, `joinList`, `myLobby`, `lobbyView`, `homeCard`, writers, `draftedRoster` (the one
  place Ryder player ids are set: kept for a lobby, `p1…` for a new round), `keepNames`, `keepQueued`, `countsAsPlayed`);
  tests in `tests/lobby025.test.mjs`. Stage is checked against the roster (teams without carts → lobby; ready without
  opensAt → teams); `open` = ready and (openedEarly or now ≥ opensAt = first start − 30 min, on `played_on`, in `tz`).
  **Server (migration `2026-11-06-ryder-lobby.sql`, revoke in `-revoke.sql`, one-paste `-rollback.sql`):** `_lobby_gate`
  refuses `upsert_score` / `fill_score` with `{ error: 'not_open', opens_at, now, stage }` right after the round is found
  (only for Ryder rounds whose `settings.lobby` is an object); `admin_upsert_score` is not gated. `claims.in_app` +
  `mark_in_app` (home screen app), `lobby_status` (organizer: claimed / in_app per player, no device ids), `lobby_counts`
  (anyone: numbers only), `set_round_date(…, p_opens_at)` (date + opensAt in one statement), `whoami` returns `now`
  (phones keep `db.clock.skew`), `update_event` logs "Round plan · lobby → teams". **App:** while gated (`app.gated()`)
  the round shows `js/screens/lobby.js` instead of the tabs (no tab bar; landing → A–Z Which one are you? → 024 confirm →
  See you Saturday; early / drafted / ready / on-the-day / called off / spot given to a sub / Scoring is open once,
  `glb.seen.CODE.welcome|open`), no cart-name picker, no Today's game on join; the owner auto-joins on every open.
  A one-shot timer wakes at opensAt (+ 30 s ticks under an hour), refetches and redraws. The queue keeps a `not_open`
  score only when the round opens within 2 h (fast phone clock) and drops every other refusal. **Host** (organizer PIN)
  shows `js/screens/hostlobby.js` until it opens: counts + not-yet rows with Share, Waiting to be let in, Players
  (Replace = `release_player` then `update_event` keeping id / cart / time, Undo; Free up; Remove (after the draft:
  Replace instead / Remove and redraft); Add a player), Co-host (shares the PIN), Round (date + start time with a notice,
  call it off, bring it back up to 30 days after), and one primary from `nextHostStep` (Start the draft / Share the teams
  / Set start times / Tell the group / Open scoring now on the day). Start the draft and Set start times run Setup's own
  Carts → Draft and Tee times views on the event (setup.js lobby edit mode, inside the round, never `glb.setupDraft`);
  every lobby write fetches the event first; the draft and start times refuse when the players changed meanwhile.
  Setup: Game → **Invite now?** (15) → **When** (date + first start time; new pattern, flagged) → create → Host with the
  invite share open. Home: **Coming up** cards (`recent.lobby`, refreshed by `db.refreshLobbies()`). Run it back strips
  `lobby`; Season / crew / Setup's last groups skip lobby rounds that never opened (`_sync_crew` still counts them in
  `crew_members.rounds`; harmless, noted). Not built: Play without him, the app-only Safari gate, captains drafting,
  the example round, changing the course in a lobby. Open questions: BUILD-PLAN.md §10.
- **025 revision: carts before the draft + the handicap reveal (Nov 6, branch `claude/new-session-a0hcnv`; no SQL):**
  new stage **`carts`** between `lobby` and `teams`: `roster.teams` = C1…C8 (temporary ids, `lobby.pairedRoster`), no
  sides / groups; `isPaired` is strict (8 × 2, 16 players); a stage the roster doesn't support falls back to the highest
  one it does. `ryderView` scores nothing until a cart id carries a side. Setup: create → **Who rides together?** (lobby
  edit mode `carts`, `fromSetup`: Skip / Open the lobby; Cart 1 / 2 labelled captain; handicaps beside names) → Host +
  invite sheet. Host: `lobby` → **Pair the carts**, `carts` → **Enter the draft** (draft 1 of 2 → saves teams → start
  times 2 of 2 → Share the teams sheet), Carts row, Teams · redo the draft (`maySaveStep('draft')` at carts|teams), a
  Handicap editor per player, Replace / Add ask for the sub's handicap; `rosterKey` includes `teamId` (stale steps
  refuse); Remove on a called-off round keeps it off. Players: invite link **`#/e/CODE/hcp`** (`app.ui.lobbyInvite`) →
  **invite** ("Andrew set your handicap", only when every player has one) → **guide** (iPhone Safari; the move link
  with the round in the address bar; "Can't add it? Reveal it here") → the home screen app: 024 auto-join or the A–Z
  list → confirm → **reveal** (`lobby.revealFrame`, redraw-safe; starts once no sheet is open; `glb.seen.CODE.hcp` =
  the player id; none for the organizer `lobby.hostId`) → the lobby with **Your handicap**, **Your cart** (stage carts)
  and Who's playing · handicap. See you Saturday is gone. `db.moved`: a Safari reload of a move link returns to its
  round only when it's in this phone's Recent rounds. `pick_team_name` isn't refused at `carts` (the lobby never offers it
  and the draft renames every cart), so don't "fix" it by gating anything else. Plan, council, open questions: BUILD-PLAN.md Part 2.

- **026 · the invitation and the press-and-hold reveal (Nov 7, front end only):** `invite()` and the plain
  `landing()` share `invitation()` in `js/screens/lobby.js` (who invited you + avatar, the round's own name at 64/800 or the
  course when it has none, Team Ryder Cup · course, the real date + start, a faces grid from `claimed_players`, one line,
  the primary). The reveal is press and hold: state in `app.ui.reveal` (`{ code, pid, v, holding, downAt, doneAt, fast,
  shownAt, replay }`), pure `holdStep` / `revealPhase` / `landsAt` / `finalFades` / `strokesLine` / `rankLabel` /
  `fieldTicks` / `inviteFaces` in `js/lobby.js` (`tests/reveal026.test.mjs`); `revealLoop` runs the frames, `syncMotion`
  keeps the burst through redraws, and `draw()` holds background redraws while a finger is down (`screen.keepContent`).
  Seen (`glb.seen.CODE.hcp` = pid) is written when the number lands; the lobby's handicap card has See it again ›.
  025's `revealFrame` is gone.
- **Order and carts (owner, Nov 7):** Host → **Order and carts** (`orderStepView` in `js/screens/hostlobby.js`) after the draft,
  until scoring opens, and after it opens until the first score (`lobby.mayReorder`; Host's open view shows `orderRow`).
  Tap two names = swap any two players (`swapPlayers`), two team labels = swap carts on a team (`swapCarts`), ↑ ↓ = move a
  whole group (`swapGroups`); people move between carts, cart ids / sides / start times stay; cart names follow
  (`renameRyderCarts`); saves refuse when the roster changed meanwhile or a score is in. Tested in `tests/lobby025.test.mjs`.

- **Nov 19 redesign (brief 031, branch from `claude/friendly-lovelace-g5kzki`).** Already on the branch: cart colors / cart
  names off behind `FLAGS.cartColors` / `FLAGS.cartNames` (06caa7c); season standings as a season record (8edba84).
  - **Step 1 · the feel (027).** Tokens `glow-you` (light = `0 0 0 0 transparent`, not `none`, so it joins a
    `box-shadow` list), `motion-grow` + `--ease-grow`, `blur-swap`, `peek` in the design system (tokens.json v4,
    tokens.css, README, `components/GrowCard`) → `npm run tokens`. CSS: `.grow` (`.g-row` / `.g-card` faces in one grid
    cell, `.open`), `.g-leaving`, `.lit`, `.peek`, `.wake`, `.add-row`, reduced motion. JS: pure `ui.growFrame(t, dir)`
    (tested) and `ui.growMeasure` / `ui.growPlay`: `draw()` measures every `.grow[data-grow]` before a redraw that comes
    from a tap and, after it, animates the height of each slot whose state changed (swap 300 ms, a fold alone 225 ms),
    with the old face cloned on top blurring out. Background redraws never animate. First use: Standings, where your
    season's peek grows into its card and the table folds into its "Standings" row in one motion.

  - **Step 2 · Board and Matches by who you play for (§2.1, §2.2).** Display only, no engine change. Pure
    `js/playfor.js`: `playFor(snap)` → `ryder` | `partners` (2v2, `pairSwitch` six / turn) | `cart` (Rider carts, 8 or
    3-for-6) | `oneMatch` (2v2 never) | `alone` (split point) | `stroke` (no game) | `legacy` (anything else: today's
    screens); `gameName` (2v2 / Everyone alone / Stroke play / Team Ryder Cup, used on Home and in Rules), `placeLine`
    ("3rd · 6 back of Mike + Tyler"), `stretchesWon`. `riderview.matchState(snap, mePid)` = `riderState`'s shapes for
    carts **and** 2v2 (us = whichever team in each match has you; `ryState` falls back to it, so the read-only match
    sheet works for 2v2). `race.raceCard` (pure): clinched > the hole that decides it (amber) > you need this one
    (amber) > How it works (first 3 holes) > nothing; `race.dec` = one decimal, trimmed. Screens: `js/screens/play031.js`
    (`board031`, `matches031`), called from `board.js` / `matches.js` after the waiting view; Team Ryder Cup unchanged.
    Your row on a Board, or your live hole tile on Matches, is the one `.lit`. Until step 3: one-match and partner
    rounds show today's points (low ball + low total = "6 pts left · 6½ to win"; best ball tiles read W / L / ½), and
    partners-switch Boards rank by points with the Won (stretches) column beside it. Board headlines (lead change…)
    aren't on the 031 Boards (not drawn). Tests: `tests/playfor031.test.mjs`.
    The smoke suite still expects the old Board / Matches in a few places (headline strip, 2v2 `.team-row`, the race's
    lanes): update them before the next smoke run.

  - **Step 4 · Setup (031 §2.3 + 030's Teams / Tee times).** Pure in `js/playfor.js`: `gameChoices(n)` (shape line +
    only the games that fit: 2v2 / Everyone alone / Stroke play / Team Ryder Cup, nothing dimmed), `gameNext`,
    `teeGroups(n, game)`, `aloneIn`, `groupsFit` (tested). `setup.js`: `gameOf` maps the one on-screen "2v2" to the
    stored ids (`2v2` with 4, `carts` with 6 / 8), so nothing stored changes. Game step = `.grow` rows (027): the picked
    one grows into its settings: Partners (4: Keep all 18 / Switch every 6 / at the turn = `pairSwitch`; 8: Keep /
    Switch every 6 *coming soon*) and Opponents (8: Switch every 6 / Same all 18 *coming soon*), one hint line.
    Teams step: "Who's partners?" (2v2) / "Who rides together?" (carts; no cart names or colors while the flags are
    off; your cart green). Tee times step for every game but Team Ryder Cup: `teeView` (group cards, time pill over
    the native time input, tap two names to swap, a name then "Move here" to move it, "Add a tee time" last and only
    when the last group is full, "Sam is alone at 9:00" in amber, empty groups dropped on leaving; saved as
    `s.groups` → each player's `groupId` + `settings.teeTimes`); carts: `riderTeeView` redrawn as the same cards
    (two carts a group, your matches peek, Game & matchups row). The last button stays **Start round** until the lobby
    (step 6) makes it Next: invite. Everyone alone with 5–6 now starts as one group (030). Home / Rules / the quick
    groups say 2v2 / Everyone alone / Stroke play.

  - **Step 7 · Coach tips and Switch it up (§2.5).** Four tips, once per phone: Enter first hole `pad3` ("Tap the score
    you made. ⋯ has every other score."), the quiet row `quiet1` ("Tap here to enter scores for the rest of your
    group."), Matches first visit `matches1` on the hole tiles, Board first visit `board1` on a name. The old Enter
    (2v2 / Everyone alone / Stroke play until step 5) keeps `tile5` / `oppcart3`. "Switch it up" (Enter, once per switch,
    `glb.switch.CODE.H`) now says who you're with and who you play: 2v2 partner swaps read your pairing before and after
    (`sideOn`), so the card is "With Sam · Last stretch: you won 6½–5½ · vs Sean + Jake · holes 7–12"; carts:
    "vs Sam + Jake · Holes 7–12 · with Sean". The headless test lists skip the new tips.

  - **Step 3 · Scoring (Andrew, Nov 19: best ball, 1 point a hole; new rounds only; 8-player partner switching stays
    coming soon).** New settings, written by Setup on new rounds only: `holePoint: true` (normalizeSettings then forces
    `teamScore 'bestBall'`, `matchBonus 0`, `halvedHolePoints 0.5`: a hole is one point, a tie ½ each, "9½ to win" over
    18, "3½" over six) on every new 4-player 2v2 and on 8 players with **Same all 18**; `dayBy: 'stretches'` on new
    partner-switch rounds (`game.people` ranked by stretches won, ½ a halved one, then points; `people[].won`; Season's
    finishing order follows). Same all 18 = `scoring.sameOppsRotation()` (one 18-hole stretch, A v B and C v D, nobody
    moves) → `playFor` = `oneMatch`. Setup hides Team score / Game / win bonus for these; Rules sheet says "1 a hole" and
    "Most stretches won"; the Board's final card names the top person in 2v2. Checked live Nov 19: none of the 5 stored
    rounds carries `holePoint` / `dayBy`, so every played round scores exactly as before. Tests in
    `tests/playfor031.test.mjs`. One decimal: the race and the Everyone alone Board (step 2); `fmtPts` keeps ½.

  - **Step 5 · The same Enter for every game (028 §2).** 2v2, Everyone alone and Stroke play now use the calm Enter
    (`ryderEnterView`) like the cart games and Team Ryder Cup. `ceCarts(app, h)`: you first, then your partner, then the
    rest of your tee time; games without carts = you alone in your card + everyone else as one quiet row (`ceQuiet`:
    names + marks, 4 or more = missing first, two names, `+N`). The line on top: 2v2 from `matchState` (first hole with
    a new partner: `Holes 10–18 · with Sean`); Everyone alone / Stroke play from pure `playfor.enterLine` (`3.3 PTS ·
    T2ND · Jake +0.8`, `+3 · T3RD · Sam +1`; tested). **Grow in place replaces the "Their scores" sheet (027):** your card
    and each quiet row are `.grow` slots (`data-grow="ce-mine"` / `ce-t-<id>`), `app.ui.ceOpen = { hole, t }`; open,
    the line reads `Entering for Sean, Sam + Jake · Done` (`Entering for N players` with 4+), your card folds into a
    row with the green rail; `ceTheirCard`: up to two players get pads, three or more get one pad row (first missing,
    or the one tapped: `ui.cePad`) + 52 px rows (`from their phone` / `tap to enter` / `entered by you`); a 5–6 tee
    time folds the yardage card while open. It folds by itself 1.2 s after their last score (`app.render({ grow: true })`
    animates it), on Done, or on a tap on your row. Next hole while only others are missing grows their card and the
    status reads `Jake hasn’t got a score on 10 yet.` The old Enter (`individualView`, steppers) is only a fallback now.
    **Touches score entry: smoke run before it ships.**

  - **Step 6 · A lobby for every round (029).** SQL: `supabase/migrations/2026-11-19-lobby-every-round.sql` (create or
    replace `_lobby_gate` without the Team Ryder Cup condition; rollback next to it), mirrored in `schema.sql` and the
    mock. **Not applied to the live DB yet: Andrew runs it in the SQL Editor.** Checked live Nov 19: no non-Ryder round
    has `settings.lobby`, so nothing played changes. `lobby.js`: `lobbyOf` for every game (`ryder` flag); outside Team
    Ryder Cup `lobbyState` has no draft stages (`ready`, or `nodate` without opensAt); `lobbyView` → `plan` (player) /
    `follow` (not playing) / `gameday`; pure `lobbyHero(nowMs, { date, start, tz, course })` (tested). Screens:
    `js/screens/lobby.js` `plan` (hero by distance, your start time card lit on the day, the others peeking, the game
    slot: 2v2 pairings / your cart's matches, Today's game from pure `playfor.gameBlurb`, Who has Golf Board faces =
    who picked their name, Scoring opens… + Text the host), `follow`, `gamedayPlan` (Scoring is open: your group on hole
    1 with ghost pars; no start time = "You, Sean, Sam and Jake · starting now"); `hostlobby.js` `planHostView` (N of M
    have Golf Board, scoring row with Open now confirming in place as a grow, or the amber "Set the day and first tee
    time" → the existing date sheet; everyone with a Share pill, not-in first, 4 then expand; Share the invite). Setup:
    the Tee times step has a Day row (Today / Tomorrow / a date: not drawn in 030) and ends on **Next: invite**;
    `buildRound` adds `settings.lobby` (opensAt = first start − 30 min; today with no time = now; another day with no
    time = null) and `playedOn`; Round is live retires: open now → the round (Scoring is open), else the organizer's
    lobby with the invite share sheet. Not built: the start-time card growing into hole 1 as scoring opens (it swaps),
    naming your cart in the lobby (cart names are off), Tee times and teams › from the host lobby, See what players see.
    **Touches joining and the scoring gate: full smoke run before it ships.**

  - **Smoke (Nov 19):** `tests/smoke031.mjs` (`npm run test:smoke031`, iPhone 15/16 size): 43 checks, all passing, for
    the lobby for every round (server `not_open`, the invite → Find my name → the lobby with the countdown, Open now in
    place, Scoring is open → Enter), 2v2 partners on two phones (Next waits, Switch it up, stretches, 031 Board /
    Matches, own entry wins), Everyone alone with one phone entering five (grown card folds by itself, the race, the
    offline queue), the 8-cart round from one phone, Same all 18, Stroke play. `tests/smoke.mjs` has been stale since
    the calm Enter (021, Nov 5): it still taps 016's `.ry-ecard` pads and stops at hole 1 (on `main` too).

- **032 · Today's game, played out (Nov 20, branch `claude/cool-heisenberg-j444xa`; brief
  `docs/design/features/032-todays-game/SPEC.md`).** The text card becomes three or four short animated slides per game.
  - **Model:** pure `js/todaysgame.js` `todaysGame(snap, meId)` → `{ kicker, game, slides: [{ h, s, scene, args, ms }] }`
    by `playFor`, `snap.teams.length` (3 carts) and `settings.teamScore`; real display names from the viewer's seat
    (watching = the first player, by name); scripted example scores (SPEC §2.3); slide lengths from §2.4 with the 0.9 pace.
    `null` for `legacy` shapes and Plus/Minus → `brief.js`'s old text card. Test: `tests/todaysgame032.test.mjs`.
  - **Player:** `js/screens/todaysgame.js` `playerHtml` / `startPlayer` (top bar kicker + Replay + one progress segment per
    slide, a `clamp(282px, 44vh, 400px)` stage, one headline + sentence with 027's blur swap, Let's play pinned). Tap the
    scene = next (`tg-next`), `tg-replay`, `brief-done` = Let's play; after the last slide Replay turns `text` and Let's play
    bumps. Timers are per player and cleared on every slide change and close. `toasts.showBrief` opens it in the overlay
    root (so 024's no-coach-over-it rule holds); reduced motion = end states, plain fades, same slide lengths.
  - **Scenes** (all `tg-*` classes, the design system's tokens and `.ts-*` type styles): `meet` (names pop in as a row and
    sort into pairs / three cart rows / alone tiles / a list / Ryder dots), `tug` (halfway bar: fills to the middle line,
    holds, pushes past, clinches), `swap`, `sets`, `carts`, `bars`, `race`, `board`, `ryderRot`, `matches`, and `hole`
    (SVG tile `viewBox 0 0 353 172` in a `perspective: 700px` wrapper tilted `rotateX(26deg)`; four shapes fitted onto it;
    three-circle trees kept on the tile; shots on arcs with ground shadows and dotted tracers; the team-score results:
    best ball, low ball + total with two point slots from the start, aggregate, three carts, low score, stroke play).
    Screen-local pace: `--motion-grow: 270ms` on `.fullcard.tg` only. New patterns flagged in SPEC §4 (3D tile, several
    glowing things, story segments, sorting name chips).
  - **Set, not stretch** in every user-visible string (Enter's Switch it up card for every game, 031 Board "Leaderboard ·
    sets won", the old Board line, Rules sheet, `gameBlurb`). Code names (`dayBy: 'stretches'`, `stretchesWon`) stay.
  - **Andrew's answers (SPEC §6, Nov 20):** Today's game opens on its own **once per phone, the first time you're on Enter in
    a round open for scoring** (`autoBrief` in app.js, after every draw on Enter; never over a sheet / picker / card, never
    during the join sequence, never once the round is over, never watching; `glb.brief.CODE` as before; lobby rounds: right
    after Scoring is open → Go to hole 1). **4-player 2v2 picks its team score again** in Setup → Rules (Best ball default /
    Low ball + total / Aggregate; Setup keeps it in `settings.pairTeamScore`, stripped on save: best ball = `holePoint`,
    the others = that `teamScore` with ½ ties and no bonus). Everyone alone / Stroke play slides show **you + your whole tee
    time, up to 6** (topped up to four from other tee times). Not drawn, built from the nearest slides: partners at the turn
    ("Partners switch at 10.", two sets), three carts with low ball + total (copy only), older partner rounds without
    `dayBy` (bars instead of sets won). Light mode not reviewed.
  - Touches the join sequence (step 6) and Setup's 2v2 settings: smoke run (`test:smoke031`, `test:lobby`) before it ships.

- **2v2 with 6: one cart at a time (Andrew, Nov 20, same branch as 032).** "Every cart plays both others on every hole"
  is retired for new rounds. Six players = three carts that switch opponents like the 8-player game:
  `scoring.sixCartRotation('six')` = A v B (1–6), A v C (7–12), B v C (13–18): everyone plays everyone once, each cart
  sits out one set (12 holes each, so points are even); `'turn'` = A v B front nine, A v C back nine (cart A plays both
  nines, B and C nine each). Tee times stay A + B / C (fixed: the app scores cross-group matches). Setup: the Game step's
  2v2 for 6 has Opponents · Switch every 6 (default) / at the turn; Tee times → Game & matchups shows the sets with who
  sits out. `scoring.allAtOnce(settings)` marks old rounds (a cart in two matches in one rotation): they keep scoring and
  reading exactly as before (Rules sheet, old brief, `gameBlurb`, Today's game `threeCarts`). Enter: `sitOut(app, h)`
  → "Sitting out · back on 13 vs Chris + Jake" on the match line, and the switch card says "You sit this one out".
  Today's game `sixCarts`: three cart rows labelled by when you play them, a cart-v-cart hole, the new-cart scene with the
  sit-out set dimmed ("You sit out · the other two play"), bars. Ranking stays most points. No SQL change.
  **Touches the engine's rotation and Setup: smoke run before it ships.**
- **Housekeeping (Andrew, Nov 20, branch `claude/gifted-hopper-lt6ygj`).** *Host → tee times:* the clock field took the
  whole row and crushed its label ("1st te ti"): the lobby's full-width rule for date / time fields
  (`.field input[type="time"]`) outranked the 132px box. It is now Setup's tee time pill (`.ry-time`, dashed "Add time",
  solid once set) at the right of the row; `host-tee` flips the pill in place, no redraw. *Top bar dimmed on the home
  screen app:* iOS 26+ draws its own soft blur over the top of a home screen app, reaching past the status bar into our
  top bar. It skips that when a fixed, full-width, opaque box sits at the top edge, so `.top-band` (index.html, shown
  only under `.standalone`) fills the status bar strip in the page color. A community workaround, not an Apple-documented
  one: **confirm on a phone**. No engine, sync or DB change.

- **The Enter motion + layout (033 Part 1 + 034, Nov 21, branch `claude/wizardly-shannon-6sq41k`, commit 20116a5).**
  The calm Enter (`ryderEnterView`, every game). *Layout:* the match line moved under the hole title, above the yardage
  card (`.ce-sub`: "4 UP  vs Sam + Jake", no "Andrew + Sean"; sitting out / Scorecard only keep their own text). One card
  per player holding only the pads (`.pcard`, rail on your cart), the name as a small label above it (`.pgrp-l`, `label`
  style): `ANDREW (WITH SEAN)` = your partner on this hole; `· 1 STROKE`; the result word after it. In 2v2 `ceCarts`
  keeps your cart (your first set's pair) in your card all round, so only the bracket changes each set; the "Holes 7–12 ·
  with Sam" line is gone. Spacing per 034 (6px name → card, 24px between groups). *Score picks:* `reward()` gains `kind`,
  `ripples` 0/2/3, `burst` + `sparks` 8/12, `burst2` (albatross / ace), `pulse` (par), `flash` (par and better), holds
  2000/2600/3500 (bogey / double 1600, 033's motion unchanged); rings, sparks and the card flash are `cart-you` only on
  your cart's cards. **The result word stays** on screen for as long as the score stands (`ceWord`). *The turn* (034 g):
  `beginTurn(app, to)` (all hole changes: ◀ ▶, Back to hole N, the grid's `hole-go`, `goHole` + Undo) captures the
  yardage card, `.ce-cards`, the title, the quiet rows and the match line (HTML + offset box), sets `app.ui.ceTurn`, and
  `mount → decorate` redraws it on every render: copies on `.ce-turn-layer` slide / fade out, the new parts get `t-page` /
  `t-fade` + `data-t0`, `ui.syncMotion` keeps time. Direction = pure `turnPlan(from, to, startHole)` in reward.js (play
  order: 18 → 1 on a round starting on 10 = forward). No turn on a finalized round or Round done; after Switch it up it
  plays when the card closes (the hole changes in `onContinue`). *Entering for the rest of your tee time:* the morph
  (`beginMorph` + `playMorph`): every part carries `data-k` (`n-` name, `l-` label, `c-` card, `q-` one-line row); names
  FLIP between places, your cards squash into the folded line (`.ce-fold`, `‹ Back`), theirs grow out of their row and
  their pads land. Open / close only on a tap (or Next with only theirs missing); 021's 1.2 s auto-close is gone; changing
  hole returns to your cart. *Reduced motion:* `html.rm` from a `matchMedia` listener in app.js; picks lose all motion but
  the word's fade, the turn and the morph become 150 ms crossfades. Only transform / opacity animate; pad heights and the
  Regular / Compact measuring are unchanged (393 × 659 picks Compact with a live yardage card, 402 × 681 Regular).
  Tests: `enter021.test.mjs` (new reward rules + the turn direction), smoke031 updated for the new markup (44/44).
- **035 · Scorecard locker (Nov 21, brief `docs/design/features/035-scorecard-locker/SPEC.md`).** Every finished 18 is
  a sealed pack; you press and hold it to rip it, its finish is revealed, and it lands in your **Locker** (`#/locker`).
  *Rules* (pure `js/locker.js`, test `tests/locker035.test.mjs`): a round counts for a person when it isn't practice,
  they're on the roster (`personId`) with 18 scores, and it's over (finalized, or played before today); round order =
  `played_on`, then `created_at`. **Launch cards** (played on or before `LAUNCH_DATE` 2026-11-21): ranked by gross, a tie
  to the earlier round; 1 → silver, 2 → gold silver, 3 → gold silver bronze, 4 → prismatic gold silver bronze, 5+ → that
  then standard. **After launch:** rounds 1–3 ever are rookie cards; from the 4th, **your normal** = last 20 rounds before
  it, worst `floor(n/5)` left out, averaged, `Math.round`; `normal − gross` ≥5 prismatic, 3–4 gold, 0–2 silver, −1…−3
  bronze, else standard. Stamps (Broke 100/90/80, Lowest round yet, Eagle, First birdie, Best at <course>) and back stats
  (counts, par 3s/4s/5s against par, best run) are derived too. *Data:* cards are never stored; table `card_opens`
  (`event_id`, `person_id` text, `player_id`, `opened_at`; anon select only) + RPC `open_card(code, person, device)`
  (`not_found` / `practice` / `not_on_roster` / `not_finished` / `not_you` = this device has no round or crew claim as that
  person; a second open = `unchanged`) + `locker_admin()` (one row per person with a finished round, counts only).
  Migration `supabase/migrations/2026-11-21-card-opens.sql` (rollback beside it), **applied to the live DB Nov 21** and
  checked with a rolled-back `anon` test. `db.fetchPersonRounds` (events by `roster cs`, then that player's scores per
  round with two `.eq()`), `db.fetchCardOpens`, `db.lockerPending` (`glb.lockerPending`: packs ripped offline, sent on the
  next load), `api.openCard`, `api.lockerAdmin`. *Screens:* `js/screens/locker.js` (`loadLocker` → `app.lockers[personId]`,
  `app.locker` = the owner's; card markup in `cqw`; one at a time = scroll-snap carousel with tilt, kept stable across
  redraws via `app.ui.lk` + `keepContent`; all = grid; packs view; How cards work sheet `lockerHow`; admin list
  `#/locker/admin` and read-only `#/locker/p/<personId>` for `LOCKER_ADMINS`, an app-only gate), `js/screens/pack.js` (the
  overlay + player, shown by `toasts.showPack` in `#overlay`, stopped by `closeOverlay`), every style in `css/locker.css`
  (in index.html's CSS list). Home: a packs card above the crew card and a Locker row, only when this phone has an owner
  with a card or pack; any failure leaves Home as it was. Opening sends `open_card` at the tear; the reveal never waits.
  Rip again (Locker) replays the overlay and sends nothing. Phone tilt: Android at once; iPhone from **Turn on tilt**
  (`glb.lockerTilt` once granted).
- **Nov 22 · updates reach a resumed home screen app.** Friends' home screen apps kept the pre-035 code: iPhone resumes
  the page left in the background, and only a fresh load reads `version.json`. Now the loader records the version it
  loaded (`window.__glbVersion`) and app.js `checkVersion()` runs whenever the page becomes visible again: a newer
  `version.json` reloads the page unless something would be lost (unsent scores, a sheet or full-screen card open,
  typing) and, in a round or Setup, only after 5 minutes away. A phone still running an older page needs one full close
  of the app first. The locker also finds its person without an owner: `lockerPerson()` = owner → latest `glb.people`
  → the person this phone's claims in Recent rounds belong to (`db.fetchRosters`, once per page load).
- **036 · Landscape cards, chrome packs, the Passport, course stamps (Nov 24, brief
  `docs/design/features/036-card-designs/SPEC.md`).** No database change. *Rules:* `js/locker.js` adds `courseObj`,
  `fullName` and `group` to each card (`groupOf`: every roster player with 18 scores, by gross, ties share a rank,
  `sameTeeTime` from `scoring.sameFoursome(…, 1)`), and `backRows(group, 11)` fits the big-group list (rank ≤ 11: top 11;
  lower: 7, a gap, you ±1; `more`). `db.fetchPersonRounds` now fetches each round's **whole** score set (one query per
  round, in parallel). `js/stamps.js` + `js/stamps-data.js` (68 DFW + Austin courses, emblems in `img/stamps/`):
  `matchCourse` (id / alias, then normalised name), `stampFor` (monogram stamp for unknown courses, ink from a hash),
  `courseStampSvg`, `stampDate`, `passportOf` (courses: first day, visits, best; milestones: First birdie (+ hole),
  Broke 100/90/80, first Eagle, every Lowest round), `goalsOf` (goals left as outlines; Broke N drops once you've been
  under N). Test `tests/stamps036.test.mjs` (Andrew's real passport, the Nov 7 back). *Card:* landscape 7 : 5, whole
  scorecard on the front (`.x-*`), five dark-metal finishes (`.lkf-*`; prismatic ink and glow follow `--sx`, oil slick
  `.x-slick` + flash `.x-prism` at `--mv`; gold/silver/bronze bands `.x-mslick`); back = people left (`.cb-*`: solo / 2–6
  large / 7+ ranked list) + stats right. The carousel's `put()` feeds `--sx/--sy/--mv`. *Pack:* `js/screens/pack.js`
  rewritten: horizontal chrome refractor pack (`chromePack()`, pattern = `PACK_PATTERN`, default `fine`), swipe the top
  36 % to cut (hinged at the finger, the cut end lifts), > 94 % → `sep` (sends `open_card`) → `opened` 650 ms →
  `reveal` 1650 ms (035's celebrations) → stamps land from 2550 ms, 420 ms apart → `done`; hold the body 1.3 s =
  fallback; reduced motion = a tap. Result: Add to locker · Share · See in passport · Open next pack. *Passport:*
  `js/screens/passport.js` (stamp markup, `landsFor`, the book: cover navy + gold, holder (showcase picked by the app,
  tally, MRZ line, Share), courses 4 a page, milestones + outlines; pages turn on the spine, state `app.ui.pp.pg`). It
  counts opened cards only. Locker tabs Cards | Passport (`app.ui.lk.tab`). Routes `#/passport`, `#/passport/<personId>`
  (read-only for others; `#/locker/p/<id>` lands there). Home avatar → `#/passport`; Home's Locker row says "5
  scorecards · 3 courses · 4 milestones". Names with a `personId` on the Board / Matches tables (031 `table()`, Ryder
  players, older Board rows) and Season standings open that passport (`ppName`); the player sheet and the You sheet have a
  passport button. Share images `js/screens/share036.js` (canvas; card + stamps, holder + courses). Styles all in
  `css/locker.css` (pack class names prefixed `bp-` where the app already had `.mk/.pill/.face/.body/.spark`).
  **Revised Nov 24 with Andrew (reveal-options page):** the top strip is one piece, hinged at its far end, lifting from
  where you started with a dark gap under it, then it flies off; 035's wait is back (`PLAN` in `pack.js`: the card rises
  white-hot, pulses quicken, better cards wait longer, prismatic adds a dark beat, the last pulse in the finish's colour);
  the reveal ladder replaces the rays and sparks: prismatic = two pearl rings + a pearl wash + a pop (soft pink / lilac /
  aqua / warm gold, no rainbow bands), gold = two gold rings + a gold haze + a pop, silver = one ring + a faint haze + a
  glint, bronze = one faint ring, standard / rookie just land. Tilt: iPhone asks once; later page loads re-ask silently on
  the first tap. Preview copy only: it acts as Andrew (`glb.previewAs` overrides) and the ⓘ sheet can reseal his packs
  (practice: nothing saved).
  **Nov 25 with Andrew:** the tear scrubs both ways and settles shut if you let go early (only the strip, slit and cue
  are touched per frame); the result screen drops "Add to locker" (it's saved at the tear): "Saved to your locker · N new
  stamps", then Open next pack · N left, or Done, plus Share / See in passport; See in passport opens the book on the
  cover and turns page by page to the new stamp, which thumps (`app.ui.pp.walkTo/hit`, redraws held via `bookBusy()`);
  no Turn on tilt button (the first tap asks; `.pill` was overriding `hidden`, so the old button never went away);
  tilt is inverted (the card keeps facing you) and 20% stronger; the carousel shows its neighbours, dots and a one-time
  nudge (`glb.lockerPeek`); prismatic drifts on its own when still (`@property --drift`, a faint pearl haze).
  **Nov 25, second pass:** the strip curls as it peels (a chain of 10 nested slices from the hinge; the slices past the
  finger bend more each; eased behind the finger); a touch on the pack never starts Safari's back-swipe (touchstart
  preventDefault + a spare same-address history entry); cards have a metal edge (7 layers between the faces); the
  carousel footer = Tap to flip (until the first flip, `glb.lockerFlipped`) · dots · share, and Rip this card again moved
  to the ⓘ sheet; prismatic's resting drift is stronger; the Passport is StPageFlip (`js/vendor/page-flip.js`, MIT,
  vendored, its CSS in locker.css): real page curls that follow the finger, a hard cover, built once and re-attached on
  redraw; 6 course stamps a page in loose spots (`SPOTS`), milestones 6 a page.
  **Nov 25, third pass:** the Passport is a two-page booklet (StPageFlip landscape, `showCover`): each content page has a
  plain back and there's a hard back cover, so a turned page lands on the left (content page c = book index 2c); the
  spread is wider than the screen with the right page in full and the left page peeking in; turning back curls too.
  The pack's white glare is back in front of the card (it sat behind the faces once the metal edge moved them forward);
  the peel's bend is spread more evenly from the finger (`7.5 · u^0.6` per slice).
  **Nov 25, fourth pass:** the page you read is centred (the left page peeks in); the reveal's stamps have their own
  band between the card and the buttons (no overlap) and are pounded on (`pk-stamp`: big and blurred → slam → settle,
  620 ms apart) with a screen jolt and a buzz where phones can (`thud()` in passport.js); See in passport holds this
  card's new stamps off the page until the book is open there, then lands them the same way.
  **Prismatic at rest (final, Nov 25, picked on the shimmer-options page):** option B's colour drift (±.55, 3.6 s) plus
  "water light": two seamless soft caustic tiles (`img/prism-water-1/2.png`, made once from sums of whole-number sine
  waves, softness baked in with a wrapping box blur, no live blur) streaming in different directions forever at 4%
  (`.x-water`). The lava pools and the glint are gone.
  **Tuned by Andrew in the card playground (Nov 25):** hue swing 245° (was 150), ink saturation 20% (was 95, so the ink
  reads pearl-white with a hint of colour), body glow 36%, sheen 67%, tilt response 1.8×, water light 4.5%.

- **Nov 24 · returning players (branch `claude/busy-fermi-v729sd`).** A round link always opens in Safari, a separate
  device from the home screen app, so friends claimed their spot in Safari and the app then said "in use". Now
  `app.claim` first asks `sendToApp`: on iPhone Safari (not practice, not after **Stay in Safari** =
  `glb.seen.CODE.here`), when Safari remembers Add to Home Screen (`glb.hasApp`) or the server says this person opened
  a round in the app (RPC `person_has_app`, migration `supabase/migrations/2026-11-24-person-has-app.sql`, **applied to the live DB Nov 25** and checked as anon), it opens the
  `open-app` sheet instead and leaves the spot free for the app's auto-join. Pure rule `identity.appHandoff`. The lobby
  landing / handicap invite say **Open it in Golf Board** instead of adding a second icon (`app.appLikely()`); **or join
  in Safari** no longer counts as Stay in Safari. `markInApp` now runs in every round (it feeds `person_has_app`).
  Home: `syncMyRounds` runs every time Home shows up again (at most once a minute, `homeReturn()` on return), so a
  resumed app finds the round it was just added to; a home screen app that comes back elsewhere toasts **You're in …
  · Open** (`newRoundToast`, never during your own live round). Your name at the top opens `home-me`: who this phone is,
  names from your recent rounds (`identity.phonePeople`), **I'm not X**. Setup: a typed full name from your past rounds
  (not only the crew list) becomes that same person (`s.pastFull`). Updates: `checkVersion` also runs on Home (every
  minute + on landing) and never reloads over unsent scores in any round (`db.queue.any()`). **What's new**: a plain
  Home card once per release (`js/whatsnew.js` `RELEASES`, seen key `glb.seen.whatsnew`; a brand-new phone just marks
  it seen). Test: `tests/returning037.test.mjs`.
- **037 · Home (Nov 25, brief `docs/design/features/037-home/SPEC.md`, branch `claude/037-home`).** No DB, sync, join,
  queue or engine change. Home is one page: the **top** (first match wins: the newest pack = the real chrome pack, tap →
  `lk-home-packs`; else your latest opened card = the real 036 front, tap → `#/locker`; else the dashed empty outline
  "Your first card goes here"; nothing while the locker hasn't loaded / failed / has no person), the **locker caption**
  (`.home-row` "Your locker" + `homeSub`), **Coming up** (025's `comingCard`, unchanged), **How it finished** for the
  round on top (`seasons.roundFinish` units + the game's value; top three, a dashed break, you; ties "T3"; `Full board ›`
  → `#/e/CODE`; "Last time out · Nov 20" when a round is coming or live; skipped for fewer than two units), the **crew
  block** (kicker = crew name + Invite pill `crew-invite` + ⋯ `crew-settings`; 2+ crews "Your crews · N" + the `crew-pick`
  `.seg`; Standings with the season line or "N rounds this season"; Name your crew; no crew → Start a crew row), **end
  rows** (All rounds → new `#/rounds` screen = the old Recent rounds list; New round + Join with code while a round is
  live; Add to Home Screen in iPhone Safari), and the **pinned bar** (`.nr-foot`: Join with code / New round, or the
  live round: dot, `LIVE · HOLE 7`, `L.line`, **Back to hole 7**, `--tint-you` + `--cart-you` ring + `--glow-you`). The
  Playing now card, the packs card, the Locker row, the crew card and the Recent rounds list are gone; the title shows
  only on a brand-new phone. **What's new** is one slim line (`home-news-open` opens it in place; Got it = `home-news`).
  Pure model `js/homeview.js` (`homeModel`, `topOf`, `finishUnits` / `finishRows`, `crewModel`, `allRounds`; one engine
  run per round object, WeakMap) + test `tests/home037.test.mjs`. Data: `locker.homeLockerData` (the locker keeps its
  `fetchPersonRounds` rows as `L.rows`; `crew_id` added to that select), `crew.homeCrewData` / `crewNames`. **Crew on the
  card:** `frontHtml(c, { crewLine })` puts `FOUNDERS CREW · ANDREW` in the card's bottom line (its own ink and type)
  on Home only. **Opening** (§6): the first Home arrival per page load deals (blocks rise 14 px staggered 70 ms, bar
  last); the top deals when it first shows (the locker arrives) or differs from `glb.seen.homeTop`; any later arrival /
  resume = 220 ms fade. `data-t0` + `ui.syncMotion` in `mount`, nothing under reduced motion. Styles: `/* 037 Home */`
  at the end of styles.css + the pack / card bits at the end of locker.css. `RELEASES` entry `2026-11-25`.

- **037 · Home, second pass "the wallet" (Nov 26, brief `docs/design/features/037-home/PLAN-v2.md`, its §0 wins; branch
  `claude/037-home-v2`).** Replaces the first pass above. No DB, sync, join, queue or engine change. Home answers "what's
  my golf right now?" with status + doors only: **nudge strip** (48 px, `--surface-2`, under the top bar; never while
  live): Add to Home Screen first (iPhone Safari; ✕ → `glb.seen.homeNudge.add`, then it is a door), else What's new
  ("New · <title>", tap `home-news-open` → sheet `home-news` with the release's lines + Got it `home-news`; ✕ marks the
  release seen in `glb.seen.whatsnew`; skipped for anyone whose first round is after the release). **Headline**: kicker
  (`ts-label`) + one two-tone `ts-title` sentence (bright `--text` = the fact, grey `--text-muted` qualifies it) from the
  ladder in `homeview.ladder` (live · spot given · called off · pass ≤ 48 h "Riding with Sean." / "8 players in." · new
  pack · ≤ 14 days "9 days out." · last out ≤ 7 days · crew leader (taps to Standings) · older · none finished · none);
  results are the game's ("Low round of 5.", "Won with Sean.", "12th of 16.", "Jordans won 6½–5½."), never strokes.
  **Every word is in `homeview.COPY` / `WORDS`** (app form + Safari form per rung); `mount` shows the first form that
  fits two lines in the app / one line in Safari. **The stack**: one front object (first match: a pass due within 48 h
  → the newest pack → a later pass → your latest card (real 036 front + crew line; tap `home-card` = that card in the
  Locker) → the plain card in `lkf-rookie` paper: member (name in `ts-title`, crew · "First round Nov 2026") or blank;
  `loading` box while the locker loads, "Your cards load with signal." when it failed and `glb.seen.homeCards` says it had
  cards). Edges behind it (another pass → the pack → older cards), each a drawn 32 px strip (finish `.lk-mat` / chrome
  foil / pass surface + label row, never a score), 48 tall under the next object; up to 3 in the app, 1 in Safari, 0 in
  Safari with a pack in front, a nudge or a live round. **The pass** (new pattern): 7:5 on `--surface-1`, mono day "SAT
  8:40" + badge (TODAY / TOMORROW inverted; CALLED OFF / SPOT GIVEN on `--surface-3`), Game on its own row, then Course ·
  Tee time · Host, a dashed tear with notches, **Open** + **Share link** (`home-share`: `navigator.share` of the round
  link, copy as the fallback) or **Text <host>** (`home-text`). Data from `lobby.homeCard` (now also `startTime`,
  `startsAt`, `course`, `game` = `gameName(compute(event, []))`, `players`, `onRoster`, `mate`, `sub`; the hard-coded
  "Team Ryder Cup" wording is gone from it and from `home.roundSummary`). **Crew row** (64 px, `--glass-line`): crew name
  over Standings, your place in mono 32 ("2nd", or "1 of 3 rounds") → `#/season/<id>`; Start a crew with no crew; hidden
  while live or when the crew has no rounds; with zero cards and no crew rounds the slot is the **join field** and the
  foot is New round only. **Doors row**: All rounds (`#/rounds`), Add to Home Screen after its nudge; hidden while the
  nudge shows. **Foot**: Join with code + New round, or the live bar + two 48 px half buttons. Spare height goes between
  the stack and the crew row (§0). **Measured fit** in `mount` (`fitHome`): headline form → edges drop (farthest first) →
  the front narrows (`homeview.fitWidth`: min(content, leftover × 7/5), never under 300, a pass 336) → the doors row
  hides. **Motion**: one deal per page load (stack staggered, waits for the locker or 1.5 s), a late locker cross-fades,
  a return fades; `data-t0` + `ui.syncMotion`; `glb.seen.homeTop` = `card:` / `pack:` / `pass:CODE`, `member`, `blank`.
  **Standings** takes the crew's controls (`seasons.standingsHeader`): the `crew-pick` `.seg` (2+ crews; on Standings it
  routes to `#/season/<id>`), **Invite** (`crew-invite`), **Name your crew** while unnamed; ⋯ (`crew-settings`) stays top
  right. **038 · Full board on the card back:** `locker.boardChip` / `boardHref` (`#/e/CODE`), action `lk-board` (its own,
  so the card's `lk-card` flip never fires), drawn on every Locker / passport card back, not on the pack overlay's card or
  the share image; styles at the end of locker.css. Tests: `tests/home037.test.mjs` (ladder both forms, stack, edges per
  size, crew slot, nudge order, Standings header, 038 chip), `lobby025` (homeCard fields), `returning037` (What's new
  skip), `smoke037` (24 checks: passes in the stack, the nudge + sheet, Add to Home Screen nudge → door). `RELEASES`
  entry `2026-11-26` "Cards, packs and a Passport" (replaces the first pass's unreleased `2026-11-25`). Styles: the
  `/* 037 Home */` block at the end of styles.css; card / pack / edge / plain-card bits in locker.css.
- **039 · Home is the wallet (Nov 28, brief `docs/design/features/039-home-deck/SPEC.md`, approved on `prototype-v7.html`
  card A3; branch `claude/039-build`).** Replaces 037 v2's Home. No DB, sync, join, queue or engine change. **Home** =
  top bar · nudge strip (unchanged) · headline (PLAN §4 **set A**: kicker + one plain `ts-title` sentence, all `--text`;
  "You're playing the Team Ryder Cup." · "Justin gave your spot to Sean." · "You're riding with Sean." / "8 players are
  in." · "Your card from Friday is ready to open." · "You play in 9 days." · "You finished 2nd of 5 players." / "You and
  Sean won." / "Your side won the cup, 6½–5½." · "You're 2nd in the standings." · …; `homeview.COPY` / `GAME_PHRASE`) ·
  **the wallet** · "N of M". No crew row, doors row, pinned buttons or All rounds link (the dock has them); the join
  field replaces the wallet on a phone with no person. **Wallet items** (`homeview.walletItems`): the next round (live,
  else the soonest coming) → the newest sealed pack → opened cards newest first; zero cards + a person = the paper member
  card; a `loading` / `offline` box while the locker loads / failed. **Physics** ported from the prototype in
  `home.js` (`geo` = `homeview.walletFit`: full width at 7:5, 2 edges of 48 px in the app / 1 in Safari, edges drop
  before the card goes under 200 tall, the wallet only as tall as it needs; `pose` = `homeview.poseOne`; drag 170 px = one
  card back, rubber band, ≈ 200 ms fling projection `settleTo`, settle 420 ms ease-out; tap an edge → it animates to the
  front; tap the front → flip; pack in front → `lk-home-packs`; `dealIn` on the first open / a new front). Cards behind
  the front are flat finish plates (`.wel` over the whole card, no 3D edge layers or perspective) with course · date ·
  score, crossfading to the face as they come forward. Wallet state (position by item key, flip, motion) lives in the
  module; `keepContent` holds redraws while a finger is down or it moves and replays a missed one after (`missed`);
  entering Home resets it to the front, face up. **Card A3** (`.tk7.thy`, `.tv-hybrid` glass): mark + NEXT ROUND · TODAY /
  TOMORROW stamp, the tee time in mono 19cqw + day / date, course, **Game · Cart · With** + Open + share (`home-share`);
  no partners drawn: Game · Players · Partner "On the tee"; a game without partners: Game · Players · With ("Sean +2");
  live: the hole huge, Thru · Match · With (no partner: Thru · Place · Players), **Hole 7 ›**; called off / spot given:
  greyed, its stamp, **Text <host>**. Back = the tee sheet (`lobby.teeSheet`: every tee time → its carts or names, your
  row bold, cut at 14 rows) + `GAME_HOW` + Host · Players · Code. Fields from `homeview.nextFields`; data from
  `lobby.homeCard` (now also `pk` = playFor, `cart`, `with`, `sheet`) and, live, `roundSummary`'s `live.card` (thru,
  match from `matchState`, place, mate, tee sheet). **The dock** (`renderTabbar(el, set)`, `js/hub.js`: `HUB_TABS`,
  `hubTab`, `isHub`, `dockSet`, `needsRebuild`): on Home · Rounds (`#/locker`, both tabs) · Crew (`#/season` root),
  three labelled tabs (action `hub-tab`) + the 56 px **+** (`hub-plus` → sheet `plus`: New round on top, the code field +
  Join, focused synchronously in the tap). A round keeps its icons-only bar; `#tabbar[data-set]` rebuilds crossing hub ↔
  round. While a round is live, the green strip (`.hm-live`, 64) docks 8 above the dock on every hub tab. Tab roots have
  no back button; `.has-hub` content padding = dock + 16 (+ 72 live); `checkVersion` / `onReturn` treat every hub tab as
  Home. **Rounds** = the Locker renamed: title Rounds, seg **Rounds | Passport**, gallery (036 carousel, `cardone`) ↔
  **list** (`board` icon; `locker.listView`: Now = live / coming rows, then cards and sealed packs by month with a finish
  swatch + gross, tap → that card in the gallery (`lk-pick`), then Other rounds = watched / practice); the Packs pill
  leads; Add to Home Screen is a row at its top in iPhone Safari after the nudge's ✕; `#/rounds` redirects to the list.
  View-as / admin unchanged. **Crew** = Standings as a tab root (no crew: Start a crew). **‹ Home** before the name pill
  on every round tab (`.rd-home`), and in the hole header (`.ce-home`) when the GPS card hides the top bar. Retired:
  037's stack / pass / edges / crew row / doors / foot markup + CSS, `fitWidth`, `crewSlot`, `home-card`, `home-joinsheet`
  on Home, `roundsScreen`; `glb.seen.homeTop` now holds the wallet's front item key. Tests: `tests/home039.test.mjs`
  (wallet order, A3 fields, tee sheet, isHub + dock rebuild, fit + physics, set A ladder, results), `smoke037` (33 checks
  incl. the wallet, dock, + sheet, Rounds tab, ‹ Home). `RELEASES` `2026-11-28` "A new Home: your rounds as a wallet".
  Styles: `/* 039 */` blocks at the end of styles.css (dock, Home, list) and locker.css (wallet, card A3).
- **039 · sleeve pass (Nov 28, after Andrew's first look: "too empty", the drag "harshly cuts off the cards").** The wallet
  takes the spare height: `walletFit` shows as many 48 px edges as fit (app ≤ 4, Safari ≤ 2), the front stays ≥ 240 tall
  (`MIN_FRONT`) before an edge drops. Under it, **the sleeve** (`.hm-sleeve`, `--surface-1`, 1 px `--glass-line` top,
  `--radius-xl` top corners, a soft upward shadow) holds the front card's bottom 20 px (`TUCK`); the scroll pocket clips
  at its lip (`.wl.tuck`), and it runs on under the glass dock to the screen's edge. In it: "N of M", the crew standing
  (`homeview.sleeveCrew`, PLAN §7.4: the leader / runner-up when the headline already gives your place, else your place;
  → Crew) and **All rounds ›** (→ Rounds' list). No crew: All rounds only; no cards: no sleeve. Plates behind the front
  fade out from d = 1 to 0.7 (`poseOne`), so a card coming forward shows its real face early.
- **Home without the sleeve (Dec 5, Andrew: "the cards hide behind the drawer… that drawer for all rounds doesn't
  need to be there").** The 039 sleeve is gone (no crew standing / All rounds row under the wallet, no 20 px tuck, Home
  no longer runs on under the dock): the wallet shows its cards whole with "N of M" under them; All rounds = the dock's
  Rounds tab. `homeModel` has no `sleeve`; `sleeveCrew` / `TUCK` removed.
- **Spacing fixes (Dec 5, Andrew).** Rounds: a gap under the title row so the gallery ↔ list switcher no longer sits on
  the Rounds | Passport tabs. Passport: the book is sized to the height left above the dock (measured from where it
  starts; never under 264 px wide, then the page scrolls clear of the dock). Standings: "Your season" is no longer
  sticky over the table (rows and Start a new season slid under it while scrolling); it sits after the table.
- **040 · Bet Blitz (Dec 4–5, `docs/design/features/040-house-money/SPEC.md`).** A new game for exactly 4 (game id
  `betblitz`, only reachable from Setup's Game step; every other game unchanged). Rounds carry
  `settings.betblitz = { buyIn: 10|20|50|100, betsShown: 'before'|'after' }` with `game: 'none'`, `handicapMode: 'offLow'`;
  `playFor` = `'betblitz'`. **Engine** pure `js/betblitz.js` (BRIEF §1 "no house", §7): `run()` / `fromSnap(snap, acts)`
  derive every dollar from scores + acts: warm-up = the first hole played; rotation `ROT` (seats in roster order, every
  hole after the warm-up, cycled); the line from rating (typed handicap ÷ 18, spread 0.75 + 0.2 m), stroke on the hole,
  hole difficulty and today's form (t = 0.3, 2-stroke cap); exact American lines, paid from the shown line
  (`lineWin`); matchup $1 unit, one flat bet against the player in the other matchup; short stacks capped (matchup, then
  bets, then the call-out); one rebuy; out of money = matchups and bets void; back-nine call-out (alone last, $5+ behind
  the leader when the lines open, double the line, cap $5); `settleUp` = fewest payments. Test
  `tests/betblitz040.test.mjs` reproduces `model/mock.mjs` to the cent. **Data:** table `bet_acts` (one row per player,
  hole, slot: bet/pass · callout/nocall · rebuy; no anon access) + RPCs `bb_act` (own player only, refuses a closed /
  not-open hole, your own matchup, a second rebuy) and `bb_acts_for` (your rows, call-outs, rebuys, and the others'
  bets once the hole's lines closed — or once it's scored with "after" — plus who has decided), helper `_bb_closed`
  (previous hole fully scored and: 45 s after its last score, or all four decided, or the hole has a score). Migration
  `supabase/migrations/2026-12-05-bet-blitz.sql` (**applied live Dec 4** as `bet_blitz_040`, verified with a rolled-back
  test), mirrored in schema.sql and the mock. **Client:** `js/bbsync.js` (fetch on load / after every score / on a `bb`
  broadcast note / every 10 s; own acts queue in `glb.bbq.CODE`, shown at once; a bet refused as closed → "no bet" toast).
  **Screens:** Enter (`js/screens/bbenter.js`, hooks in enter.js guarded by `app.isBB()`): your card + your opponent's
  (green rail on yours), the quiet row = the other matchup ("· your $1"), match line `+190 vs Sean · win · risk`, bettor
  chips / the opponent's line on the labels, "called you out" in warn on the leader; the next hole's bet card takes Next
  hole's spot (call-out first when eligible; Pass; "· was +185"); last call 30 s from the hole's last score (ends when
  all four decided); status line + Change; out of money → Buy back in sheet (`bb-rebuy`) / "$0 Scores only from here".
  The turn (`js/screens/bbturn.js`, own root `#bb-turn`): what it paid (coins fly, total counts up), the bets are in
  (initials drop into tiles), what's riding (coin pills, best / worst case); hold to pause, tap skips. Board / Final /
  Matches / Watching block in `js/screens/bbboard.js`. Today's game: six slides (`todaysgame.betBlitz`). Home's summary
  ranks by money. Styles: `css/betblitz.css` (in index.html's CSS list). Smoke: `npm run test:smoke040` (29 checks, two
  phones). Not built yet: the 035 card / recap money text, the short-stack note ("all he had"), season standings for
  Bet Blitz rounds, the line learning from past rounds (the typed handicap is the rating for now).

- **042 · Skins (Dec 4, `docs/design/features/042-skins/SPEC.md`).** A new game for 2–8 (game id `skins`, Setup's
  Game step, listed before Everyone alone; every other game unchanged). Rounds carry `settings.skins = { stake: 1|2|5,
  net: bool }` with `game: 'none'`, `handicapMode: 'offLow'`, `allowancePct: 100`; `playFor` = `'skins'` (Bet Blitz still
  wins when both are set). **No table, no RPC, no migration:** money is derived from scores + settings on every phone.
  **Engine** pure `js/skins.js`: `run({ ids, holes, order, score, stake })` / `fromSnap(snap)` (net = `p.net`, gross =
  `p.gross`): a position settles when every player has a score and every earlier position settled; low alone takes
  `stake × worth` from each other player; a tie carries (worth + 1); a tied last hole is split by those tied (each
  player outside pays `stake × worth ÷ tied`, to the cent; everyone tied = nothing); riding skins at a finalize are void;
  `atLeast` = known carries while an earlier hole waits ("Skin $4+ · waiting on hole 4"). `settleUp` / `money` from
  betblitz.js. Test `tests/skins042.test.mjs` (SPEC §1 to the dollar, the split, two tee times, a snapshot).
  **App:** `app.isSkins()` / `app.sk()` (memo per snapshot). **Setup:** `skOf`, the `skins` branch of `gameSettings`
  (Each hole $1 · $2 · $5, the hint, Net · Gross only when someone has a handicap), action `setup-sk`; `skins` is
  stripped from other games' settings. **Enter** (`js/screens/skenter.js`, hooks in enter.js guarded by
  `app.isSkins()`): the match line = pot stack (`potStack`, one coin a skin, ×N past five) + `Skin $8 · 1 carry`
  (the newest coin drops in once on a hole a tie fed), the result once the last score lands (`Yours · +$6` green /
  `Sean takes it · $8` / `Tied · carries to hole 7`), `· skin` after the winner in the quiet row, the locked line adds
  `Sean · $8` / `carried`. **The turn** (`js/screens/skturn.js`, root `#sk-turn`, Bet Blitz's `.bb-turn` shell, one
  page): won (a coin from every other player to the winner, your money counts up, coin pills, "You're up $8 · 3 skins"),
  carries (every coin into the next hole's pot, `$4 → $8`), last-hole split; ends with `Win it` / `Lose it`; skipped
  when the hole hasn't settled. **Board / Final / Matches** (`js/screens/skboard.js`): Bet Blitz's rows (`skRows`,
  skins won under the name), what's riding, If it ended now / Who pays whom (`bbPays`); Matches = Won row (initial,
  `›` carry, `½` split) + `$` row + hole rows that grow (scores + your coins, action `sk-hole`). Today's game: four
  slides (`todaysgame.skins`). Home's summary ranks by money. Styles: the `/* 042 Skins */` block at the end of
  `css/betblitz.css`. Smoke: `npm run test:smoke042` (24 checks, two phones; `SHOTS=1` saves screenshots). Not built
  yet: the 035 card / recap money line (follows 040), season standings for Skins rounds, the two-tee-time states
  checked on `sim.html` (SPEC §6 step 8; the engine handles them and is unit-tested).

- **041 · Auto handicap (Dec 4, `docs/design/features/041-auto-handicap/SPEC.md`).** An **Auto** button wherever an
  organizer types a handicap, worked out from the person's finished rounds in the app (any game, any crew, not practice;
  `locker.personRounds` decides which count). **No DB change.** Pure `js/handicap.js`: `handicapOf(rounds)` (last 20;
  the tee from `course.tee`, else the nearest other round's tee name, else the rated tee nearest 6,300 yd, else par /
  113; adjusted gross in two passes, par + 5 then net double bogey from the pass-1 index; differential `(adj − rating) ×
  113 ÷ slope`; the WHS table 3–20 extended to 1–2 rounds = "rough"; 0–54), `strokesFor(index, course)` (whole strokes
  for today's tee, never below 0; no rating = the index rounded), `teeOf`. Test `tests/handicap041.test.mjs` = Andrew's
  five real rounds → 15.2 → 15 / 20 / 16 strokes. Loading: `db.fetchHandicapRounds(personIds)` (one events query per
  person, de-duplicated, one small scores query per round), `js/hcpload.js` (`loadAuto` fills `app.ui.autoHcp`,
  `autoFor` = the button's state; cache `glb.hcpx`, ≤ 60 people, refreshed after 6 h; not moved by Add to Home Screen).
  **Screens:** Setup's handicap sheet gets the `Auto · 15` row + "15.2 from 5 rounds" / "Rough: only 2 rounds so far" /
  "No finished rounds yet" (action `hcp-auto`, fills the stepper, never saves by itself; a check while it matches);
  the Players list's Hcp header gets an **Auto** link that fills blanks only (`setup-hcp-auto-all`, toast); the Team
  Ryder Cup lobby's Everyone's handicap rows get `Auto 15` links + Fill the blanks (`lh-hstep-auto`, `-auto-all`), and
  Host's player sheet (`lobby-hcp`) the same button (`lh-hcp-auto`). Offline / couldn't load = the row is hidden.
  Styles: the `/* 041 */` block at the end of styles.css. Browser check: `node tests/check041.mjs` (12 checks).
  Also fixed on the way: Setup's `playersView` now receives `app` (it reads `app.ui`).

- **Coyote Ridge built in (Dec 4, for the Dec 5 round).** OpenGolfAPI doesn't list Coyote Ridge Golf Club (Carrollton,
  TX), so it is now a built-in course (`coyote-ridge-carrollton-tx`: pars, handicaps, Black / Blue / White / Red yardages)
  with GPS greens for holes 1–9 and 13–18 traced from satellite imagery (OSM has no greens there). Holes 10–12 have no
  green on purpose (the card hides itself). How it was done and what's approximate: `docs/design/yardages/NOTES.md` §10.

## 13. V2 backlog (running list)

- **Carryovers (skins-style):** a tied point rolls onto the next hole instead of halving, so the next hole can be worth 3–4 points. Open design question: does an unresolved carry die at the end of a 6-hole rotation, or roll into the next opponent?
- **More courses:** ~~add a course~~ (built Oct 17 via OpenGolfAPI search, see 13a); still open: a shared `courses` table so one group's fixes reach every group (today fixes carry within your group via its past rounds), **scan the scorecard** (photo → AI) and **AI lookup** when OpenGolfAPI lacks a course, both behind a Supabase function holding the AI key; 9-hole courses
- **More teams:** generic N-cart rotations (6 or 8 carts, three-plus foursomes)
- **More games:** skins, Nassau, presses, scramble / alternate shot
- **Round history:** list of past rounds → tap one to see its final board and match cards
- **Deeper season stats:** average gross/net, best round, birdies, head-to-head records between players, crew name
- **Install:** add-to-home-screen (PWA) so it opens like an app
- **Lock-screen notifications** for scores and lead changes while the app is closed (needs add-to-home-screen; pairs with the PWA item)
- **Stronger security:** admin PIN attempt limits, personal accounts
- **GPS yardages (behind a setting, off by default):** `settings.gps` (default `false`, so old rounds are unaffected); the organizer turns it on per round. Ideas, in order:
  1. **Front / middle / back of the green** on Enter, from the phone's location (`navigator.geolocation.watchPosition`; works on iPhone Safari and Android Chrome over HTTPS after the player taps Allow; roughly 3–10 yd outdoors).
  2. **Auto-advance:** notice you're standing on the next tee and offer that hole.
  3. **Mark your ball** to measure a drive.
  - **Limits:** web pages get no location while the phone is locked or the app is in the background, so yardages update only while it's open; GPS costs battery. A PWA install doesn't change this.
  - **Course data is the real work**, not the GPS. Per hole: green outline (front / middle / back come from it), tees, optionally hazards. Three sources:
    - **OpenStreetMap** (free, ODbL — needs an attribution line): `golf=green`, `golf=tee`, `golf=hole` (tee → pin line), `golf=bunker`, `golf=water_hazard`. Coverage is patchy — many courses have only a boundary, few have hole-level detail — so **first check whether Twin Creeks is mapped** (Overpass query for `golf=*` inside the course). If not, we can map it in OSM ourselves (FairwayMapper / iD editor) and everyone benefits.
    - **Map it ourselves in the app:** an organizer-only "map the course" screen over satellite imagery — tap each green's front/back edge and each tee, saved to a `course_geo` table (or the course catalog → table item above). ~20 minutes per course.
    - **Paid data** (iGolf-style providers): tens of thousands of courses mapped by in-house teams, but licensing costs and terms.
  - **Front / back is relative to where you're standing:** draw the line from the player (or the `golf=hole` line) to the green's center; front = where it enters the green outline, back = where it leaves. Pin position isn't known (it moves daily) — same as Garmin, which gives front/middle/back of the green, not the flag; a draggable pin on a green view is the usual fix.
  - **How the big apps do it (Oct 2026 look):** Garmin — 40k+ preloaded courses with front/middle/back, hazard and layup distances; pin not tracked (you mark it on green view); paid Green Contour slopes on ~8.9k courses; users report map errors through Garmin's course page. 18Birdies — 43k+ courses on satellite imagery, a drag-anywhere yardage cursor, 3D greens in Premium; adds missing courses from user-sent scorecards/course maps or a shared Google Map with tee and green pins. Golf GameBook — ~48k courses largely kept up by user reports; GPS map shows distance to the center of the green plus a drag-to-measure target; missing GPS maps come from users sending a course layout. iGolf — 33k+ courses mapped by internal and external mapping staff, the kind of provider apps license from.
