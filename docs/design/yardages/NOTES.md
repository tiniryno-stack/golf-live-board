# GPS yardages — architecture notes

Status: **decided Oct 22, 2026; spike done the same day (Twin Creeks greens from OSM, `geo-check.html`); features 011 + 013 built, `FLAGS.gps` on; stage 3 (§7) built and deployed Oct 22 evening** (table live, function `course-geo` v3, app `loadGeo`). Next: confirm the Supabase secrets exist and build Bridlewood + Indian Creek for real, stage 3b (§7b) built the same night; then stage 4 (§8).

Goal: on Enter, a green card above your score with front / middle / back yards from your phone to the green,
the green outline with a flag, and `GPS · ±N YD` in the hole header (designer mockup
`Green card E1`). No satellite map, no hazards, no tap-to-measure in V1. Must work on iPhone Safari and the
home screen app, mid-round, with spotty signal. Andrew: "if it's not a good golf app, people won't use it."

## 1. Known facts
- OpenGolfAPI has pars, handicaps, tees, course lat/lng — **no green or hole coordinates** (checked Oct 19).
- No backend besides Supabase (Postgres + Edge Functions). Static site on GitHub Pages.
- `navigator.geolocation.watchPosition` works in Safari over HTTPS; iPhone asks once per site (the home
  screen app is a separate site and asks again). Outdoors accuracy 3–10 m (≈3–11 yd).
- The distance math is trivial and proven (haversine, meters ÷ 0.9144): ~15 lines, no library, offline.
  Front/back = where the tee→green-center line enters and leaves the green outline; middle = outline center.
- The sandbox can't reach Overpass, Mapbox or any AI API; those steps need a session with network or
  run from Andrew's browser.

## 2. Where green coordinates come from — decided
One pipeline, one data shape (a tee point + a green **outline polygon** per hole, so front/back are measured
from day one, not estimated):

1. **OpenStreetMap first** (`way["golf"="green"]` via Overpass). Free, ODbL. An OSM green is already a
   polygon of lat/lng points. Coverage is course by course; not yet checked for Twin Creeks / Bridlewood /
   Indian Creek — paste this into https://overpass-turbo.eu to see:
   ```
   [out:json][timeout:60];
   (
     way["golf"="green"](around:1500,33.1084,-96.7181);  // Twin Creeks
     way["golf"="green"](around:1500,33.0215,-97.0855);  // Bridlewood
     way["golf"="green"](around:1500,32.9845,-96.9305);  // Indian Creek
   );
   out tags center;
   ```
2. **AI traces the rest off satellite imagery** (Andrew's idea). Mapbox satellite tiles (free tier) + a
   vision model trace each green's outline and tee box; chain tee→green from the clubhouse to number the
   holes. Risk: wrong hole numbers on tight layouts, wrong blob on double greens. Costs cents per course.
   Mapbox token + AI key live in **Supabase function secrets only**.
3. **Human fix, two places:** (a) **long-press the green card mid-round** → "Mark this as the middle of
   N?" → the outline slides so its center is where the phone is, saved for everyone (`source: 'fixed'`);
   (b) an **organizer map page** (the spike's check page, promoted), tucked under Host settings, to see all
   18 greens on satellite and drag a pin.

Rejected: walking every green before the first round (Andrew doesn't love it as the plan — it's only the fix
tool now); paid golf-data APIs (monthly cost + dependency; revisit only if the AI route is too inaccurate).

## 3. Phone side — decided
- **Permission:** never ask on open. Start the watch when Enter renders and GPS is on for the round. Denied
  → card shows "Turn on location for yardages" + the same iOS steps Near you shows. Most phones already said
  yes in Setup's Near you, but grants expire; handle it every time.
- **Accuracy:** show `±N YD` from `coords.accuracy`. Worse than ~25 yd → keep the card, hide the numbers,
  "Finding you…". A wrong number is worse than none.
- **Battery:** `enableHighAccuracy: true` only while Enter is the visible tab and the page is visible; stop
  the watch on other tabs / hidden. First fix 5–15 s → show the last known numbers greyed + "updating",
  never a spinner.
- **Weak signal:** GPS needs no cell signal; only the course data does. Download the course geo (a few KB)
  when the round loads, cache in `db.local` next to the scorecard → fully offline after that.
- **Which hole:** the hole Enter is on. No auto-detect in V1. Later nudge: within ~30 yd of a different
  green's center → "Looks like you're on 12" in the header, tap to jump.

## 4. Data model — decided
One new table, keyed by course (this is the V2 "shared courses table", arriving early):
```
course_geo
  course_key  text primary key   -- the key Setup saves: 'oga:<id>', 'oga:<id>#N', or a built-in id
  holes       jsonb              -- [{ hole, tee: [lat,lng], green: [[lat,lng],…], source: 'osm'|'ai'|'fixed' }] ×18
  source      text               -- osm / ai / mixed
  built_at, updated_at timestamptz
```
- RLS: anon `select` only. Writes via SECURITY DEFINER RPCs returning `{ok, error}`:
  `build_course_geo(course_key, holes)` (called by the Edge Function that does Overpass + Mapbox + AI) and
  `fix_green(course_key, hole, lat, lng)` (the long-press / organizer fix).
- Trigger: Setup picks a course → the app calls the Edge Function in the background (like the scorecard
  load, `s.courseStatus`). Never blocks Save; a round without geo picks it up on the next load.
- Mock: `tests/mock-supabase.mjs` gets a `course_geo` table seeded from `tests/fixtures/geo.json` (fake
  Twin Creeks: 18 made-up polygons near the real lat/lng) so fit + smoke tests render the card offline.
- Flags: `FLAGS.gps` (off until Andrew says go) · `settings.gps` default `true`, switch in Host → Rules.
  Card renders only when flag on **and** round setting on **and** a `course_geo` row exists. Old rounds and
  unmapped courses: no card, no gap. Mirror every DB change in `schema.sql` + the mock; no destructive SQL.

## 5. Enter — decided
- The card is a new block in the `hero`, between the hole row and the score sheet; nothing else moves.
- Height tiers, like the score tiles: tall screen = full mockup (outline + three numbers); iPhone 16 =
  smaller outline; **SE = collapses to one line in the hole header** `Par 3 · Hcp 16 · 156 yd`. One new
  fit check per size: Enter still fits with the card on.
- States, never blank: has geo + good fix → numbers · waiting → last numbers greyed + "updating" ·
  denied → "Turn on location" line · no geo → no card.
- New patterns to flag for the design system: green outline component, `±N YD` accuracy chip, long-press
  fix sheet.

## 6. Done so far (Oct 22)
- Spike: Twin Creeks' 18 greens + hole lines from OpenStreetMap (`twin-creeks.geo.json`, `geo-check.html`).
  **Lesson: OSM numbered Twin Creeks' nines the other way round from the card** — the pars matched 18/18 only
  after a +9 shift. Stage 3 must check pars against our scorecard and try the shift.
- Features 011 + 013 built and **live with `FLAGS.gps` on**: `js/geo.js` (math), `js/geodata.js` (built-in
  Twin Creeks), `js/gps.js` (watcher), `js/screens/greencard.js` (card), Enter wiring, Host → Rules pill.
  Andrew saw the card work on his phone (position + math + states). Real-green accuracy still unchecked.

## 7. Stage 3 — any course: `course_geo` + the `course-geo` Edge Function (BUILT Oct 22 evening)

**What landed** (commit on `main`, see CLAUDE.md): `course_geo` table (migration `supabase/migrations/2026-10-22-course-geo.sql`,
applied), `supabase/functions/course-geo/index.ts` (deployed, `verify_jwt` off; `geo.js` / `geobuild.js` are symlinks to the app's
files, `geodata.js` an empty stub), pure build helpers in `js/geobuild.js` (Overpass parsing, par matching + the +9 shift, a
**beam-search** numbering for AI-traced greens, pixel → lat/lng), `js/geoload.js` (`loadGeo`: built-in → `glb.geo.<key>` cache →
table → function, 20 s), `geo.js` `setGeo` / `geoKey`, Setup + round-load wiring, the Rules-sheet credit, mock + fixture
(`tests/fixtures/geo.json`), 11 unit + 12 smoke checks. Differences from the spec below: the model is asked to **number the holes
itself** from our pars + routing hints (the beam search only fills what it leaves), the overview image is 1024 px at zoom 16 (one
Mapbox request, ~2 km across) and the per-hole refine is 768 px at zoom 18; a `failed` row is retried after an hour, not on every
load. `POST …/course-geo?diag=1` (from our origin) reports which secrets the function can see and whether Overpass answers — no values.
**Found while testing:** overpass-api.de answers the Edge runtime with 406 and every public mirror timed out that evening (OSM is
best-effort, as planned); the function saw **no `MAPBOX_TOKEN` / `ANTHROPIC_API_KEY`** in the project — Andrew to re-check Supabase →
Edge Functions → Secrets, then the first real builds (Bridlewood `oga:e8640131-8678-4550-9c5c-4f240ca6bd60`, Indian Creek
`oga:aa01d8c5-7791-4a69-8cd1-821a63b1b851`) run on the next round load or Setup pick. Bridlewood currently has a `failed` row from
the test call (retried after an hour).

Original spec:

Goal: a round at any course gets green outlines without anyone mapping anything. OSM where traced, AI-traced
satellite imagery where not, stored once per course in Supabase, loaded with the round, cached on the phone.
Twin Creeks keeps working from `geodata.js` even if the table is empty.

### 7.1 Data: the `course_geo` table
```sql
create table public.course_geo (
  course_key  text primary key,          -- 'twin-creeks-allen-tx' | 'oga:<id>' | 'oga:<id>#N' (same key Setup saves as course.id)
  name        text not null,
  lat         double precision, lng double precision,   -- course point (OpenGolfAPI / built-in)
  holes       jsonb not null default '[]',  -- [{ hole, par, tee:[lat,lng], green:[[lat,lng],…], source:'osm'|'ai'|'fixed', confidence:0..1 }]
  source      text not null default 'none', -- 'osm' | 'ai' | 'mixed' | 'none'
  status      text not null default 'building', -- 'building' | 'ready' | 'partial' (some holes missing) | 'failed'
  built_at    timestamptz, updated_at timestamptz not null default now(), error text
);
alter table public.course_geo enable row level security;
create policy course_geo_read on public.course_geo for select to anon using (true);  -- read-only for phones
-- Writes: only the Edge Function (service role) in stage 3; stage 4 adds fix_green(course_key, hole, lat, lng) as a
-- SECURITY DEFINER RPC (anon) that slides one hole's outline so its center = the given point and sets source='fixed'.
```
Mirror in `schema.sql` **and** `tests/mock-supabase.mjs` (table + `from('course_geo').select` + the function route).
Phone cache: `glb.geo.<course_key>` = the row's `holes` + `updated_at` (via `db.local`); refreshed when the round
loads and the table's `updated_at` is newer.

### 7.2 The Edge Function `supabase/functions/course-geo/index.ts` (`verify_jwt` off, our origins only, like course-search)
`POST { course_key, name, lat, lng, holes: [{ hole, par }] }` → builds (or returns) the row. Steps:
1. **Return early** if the row is `ready` (or `partial` and younger than 7 days). Insert `building` otherwise
   (one build at a time per key: `insert … on conflict do nothing`, bail if someone else is building).
2. **OSM (Overpass):** `way[golf=green|hole|tee](around:1500, lat, lng)` with `out geom`, from
   `https://overpass-api.de/api/interpreter`, fallback `https://overpass.kumi.systems/api/interpreter`;
   POST form body (`data=`), 60 s timeout, one retry. Server-side, so no CORS; the public API is flaky at
   peak — treat failure as "no OSM", not an error.
3. **Match OSM to our card:**
   - Hole lines with `ref` → green = the one whose center is nearest the line's last point (≤ 30 yd), tee = the
     line's first point. Compare pars (`tags.par`) to our card: if < 15/18 match, try the +9 shift
     (Twin Creeks case) and keep the better; still < 15 → trust our hole numbers only where the par matches.
   - Greens but no hole lines → unnumbered: hand them to step 4's numbering with the AI tees.
   - Nothing → step 4 for all 18.
4. **AI tracing for missing holes (Mapbox + Claude):**
   - Imagery: Mapbox Static Images API, `mapbox/satellite-v9`, 1280×1280 @2x, zoom 16 (≈1.2 m/px), centered
     on the course; a second tile set at zoom 17 per missing hole once a rough green position is known.
     Secret `MAPBOX_TOKEN`.
   - Model: `claude-sonnet-4-5` (vision), secret `ANTHROPIC_API_KEY`. Prompt: the image + "This is a golf
     course. Return JSON: every putting green as a closed polygon of pixel points (8–20 points), every tee
     box as a point, and the clubhouse/first tee if visible. Pixel coordinates, origin top-left." Ask for
     `confidence` per green. Convert pixels → lat/lng with Web Mercator (`lon = cx + (px - w/2) * 360 /
     (256 * 2^z * scale)`, lat via `atan(sinh(…))`). Pure, unit-tested in `js/geo.js` (`pixelToLatLng`).
   - **Numbering:** known OSM/our greens are fixed; for the rest, chain tee → green greedily from the
     clubhouse (course point) in play order, scoring each assignment by distance to the par's expected
     length (par 3 ≈ 120–220 yd, par 4 ≈ 300–450, par 5 ≈ 450–600). `confidence` < 0.5 → mark the hole
     `source:'ai'`, keep it, status `partial` so the organizer page (stage 4) flags it.
   - Cost: ~2–4 model calls per course, cents. Cache the satellite tiles nowhere (fetch per build only).
5. **Save** the row (`ready` if 18 holes, else `partial` + `error` text), return it.
6. Budget: Edge Function 60 s wall clock → do OSM + one AI pass in the request; if AI needs more, save
   `partial` and let the next request (the round load) continue. Never leave `building` for > 2 min (stale
   `building` rows are retried).

### 7.3 App side
- `js/geo.js`: `geoFor(course)` stays sync (built-ins + an in-memory map); new `loadGeo(course)` (async):
  built-in → phone cache → `supabase.from('course_geo').select('*').eq('course_key', key)` → if missing /
  stale, POST the Edge Function (fire and forget, 20 s timeout) → put in the map + cache → `app.render()`.
- Kick off `loadGeo` **in Setup when a course is picked** (same moment as the scorecard load, so it's usually
  ready by Save) and **when a round loads** (covers old rounds + the second phone). Never blocks anything;
  `cardOn()` is simply false until the greens arrive.
- Attribution: "Greens © OpenStreetMap contributors (ODbL) · Imagery © Mapbox" in the Rules sheet / About.
- Mock: `tests/fixtures/geo.json` gains a fictional course row; `be.geo.osmDown` / `be.geo.aiDown` toggles.

### 7.4 Tests
- Unit: `pixelToLatLng` round-trip; par matching + the +9 shift; greedy numbering on a synthetic course.
- Smoke: a course with a `course_geo` row shows the card; a course without one calls the function once and
  stores the result; a `partial` row shows the card only on its holes.

### 7.5 What Andrew sets up before the session (keys never in the repo or in chat)
1. **Mapbox**: account → Tokens → a token with the `styles:tiles` / Static Images scope → Supabase →
   Edge Functions → Secrets → `MAPBOX_TOKEN`.
2. **Anthropic API key** (console.anthropic.com, billing on) → Supabase secret `ANTHROPIC_API_KEY`.
3. Nothing else: Edge Functions get `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` automatically.

## 7b. Stage 3b — the scorecard's yardages as the source of truth (Andrew, Oct 22 evening; BUILT Oct 22 night)

**As built:** `fromOpenGolf` keeps per-hole `yards` by tee (`course.yards[i] = { black: 428, … }`; Twin Creeks' built-in
card has them too); `loadGeo` sends them with the build request; `geobuild.fingerprint` / `fitFingerprint` /
`numberHoles` do the matching (tee boxes grouped per green by proximity ≤ 120 yd + bearing ±8°, longest → shortest vs
the card's lengths, 4 % slack for doglegs, 8 yd penalty per card tee with no box, fit > 25 yd → hole left off, 15–25 →
kept with confidence < 0.5 = "check hole N"); the function's prompt asks the model for greens + tee boxes only. Unit
test: Twin Creeks' 18 greens with synthetic boxes at the card's lengths (±12 yd, shuffled) → 18/18. Not yet run on a
real course (secrets + Overpass, see §7). Known weak spot: a course whose card lists 4 tee sets but whose imagery shows
only 2 boxes per hole — fits stay loose and confidence drops rather than mis-numbering.

**The idea (Andrew):** every scorecard says how long each hole is from each tee set ("hole 1, par 4, 403 from the
blues"). That's the ground truth we already trust for pars and handicaps. So instead of asking the model to guess
hole numbers from routing hints, and instead of our loose "par 4 ≈ 300–450 yd" bands: trace **tee boxes + greens**
off the imagery, pair them into 18 tee→green candidates, measure each one, and **match the measured lengths to the
card's per-tee yardages**. A traced pair that measures 428 / 403 / 391 / 354 from its back / middle / forward boxes
*is* Bridlewood's 1st. The par sequence (3 → 4 → 5 …) and the walk from each green to the next tee are secondary
checks. The same match also confirms the trace itself: if no pairing fits the card's numbers, the GPS coordinates
are off and the hole should be flagged, not shipped.

**Why it's better than §7.2 step 4:** per-tee yardages are far more specific than par bands (18 holes rarely share
a length within ±10 yd across 3–4 tees), they catch nines swapped / miscounted holes, and they double as an
accuracy check on the tracing. Cheaper too: one overview trace, then plain math.

**We already have the data.** OpenGolfAPI returns `holes_data[].yardages` keyed by tee (`black / blue / white /
red …`, checked on Bridlewood Oct 22: hole 1 = 428 / 403 / 391 / 354) and `fromOpenGolf` keeps it as each hole's
`yards`, so every round's saved course carries it; `tees[]` has each set's total yardage too. Twin Creeks' built-in
card has none yet (add from the GolfPass card). OSM's hole lines carry no yardages, so this applies to the AI path
(and as a sanity check on OSM holes).

**Sketch (pure, unit-testable, lives in `js/geobuild.js`):**
1. Trace: ask the model for **every tee box** (as small polygons or points, with "same hole" grouping if it can
   tell — boxes in a line) and **every green**, plus the clubhouse. No numbering asked for.
2. Candidates: for each green, the tee groups within 100–650 yd of it that "point at" it (the line tee→green doesn't
   cross another green; the boxes of a group lie roughly on that line). Measure tee box → green center for each box,
   sorted longest → shortest = back → forward.
3. Match: for each card hole, the card's yardages sorted the same way; score a candidate by the summed |measured −
   card| over the tees it has (allow one missing box; measured yardage is to the green **center**, cards measure to
   the center too, so expect ±10–15 yd incl. GPS/trace error). Solve the assignment (Hungarian / the beam search we
   have, with this score replacing the par-band score) so each green and tee group is used once; the par sequence and
   green→next-tee walk stay as small tie-breakers.
4. Confidence = how tight the fit is; a hole whose best fit is > 25 yd off on average → `partial` + "check hole N".
   A course whose fits are all loose → the trace is misregistered → `failed` with that reason rather than wrong greens.
5. For courses with a card but no tee yardages (manual cards), fall back to today's par bands.

**Refinements (Andrew, same evening):**
- **Fingerprints, not bands.** Each card hole's fingerprint = its yardages per tee set, longest → shortest (Bridlewood 1
  = 428 · 403 · 391 · 354). Each traced candidate's fingerprint = its tee boxes' distances to the green center, longest
  → shortest (so the back box is assumed black, then blue, then white — no need to read tee colors off the imagery).
  Match fingerprint to fingerprint; the fit error is the confidence.
- **AI is the last crutch, not the brain.** The only model call is "here are greens and tee boxes" (vision — the one
  thing code can't do). No numbering, no routing, no "which box is which tee" asked of it; those are code. Prefer
  tracing passes that are cheap and deterministic (one overview image, maybe one zoom per unsure green) and spend AI
  only where code can't get to confidence.
- **Sequence as a chain, not a global guess.** Find hole 1 as the best fingerprint match near the clubhouse, then ask
  "how well does hole 2's fingerprint match the candidates whose tees are near hole 1's green?", and so on. Doglegs and
  winding layouts don't matter: the tee→green length is measured straight-line on the card too, and the walk green →
  next tee is only a tie-breaker between candidates whose fingerprints both fit. Where the chain gets ambiguous, the
  beam search we already have keeps the few best partial chains alive instead of committing early.
- **Confidence from the fit.** A hole whose best candidate is within ~10–15 yd on every tee is `ai` with high
  confidence; 15–25 yd → keep but flag ("check hole N", stage 4's organizer page); worse → leave the hole missing
  rather than ship a wrong green. If most holes miss, the trace is misregistered → `failed` with that reason.

Tests: Twin Creeks' OSM greens + tees as the "trace", the GolfPass yardages as the card → 18/18 numbered, and still
18/18 with the nines' numbers shuffled; a trace shifted 40 yd → every hole flagged. Then try it for real on
Bridlewood and Indian Creek (Indian Creek is a 36-hole club: the yardage match should also tell the two courses apart).

## 8. Stage 4 — fixes (after stage 3)
- Long-press the green card → "Mark this as the middle of N?" → `fix_green` RPC (slides the outline).
- Organizer page under Host settings: `geo-check.html` promoted into the app (`#/geo/<course_key>`): every
  green numbered on satellite, drag to fix, "looks wrong" flags from `partial` rows.
- Then re-check accuracy at Twin Creeks against the markers before calling it done.

## 9. Adding a course's greens — what actually works (Firewheel Lakes, Nov 7, 2026)

**The playbook, in order. Stop at the first step that gives all 18 holes, and check every hole before shipping.**

1. **The scorecard first.** Pars, handicaps and every tee's yardage per hole, from the printed card (a photo from the
   owner beats any website: GolfPass/GolfAdvisor had the wrong handicaps and a hole-7 par conflict for Firewheel).
   Add it to `js/courses.js` as a built-in (`yards: [{ gold, blue, white, red } × 18]`), with the course's lat/lng.
   OpenGolfAPI is the app's usual source but was down (Cloudflare 522) all evening, and the course-search backup
   route calls it too.
2. **OpenStreetMap through the MAIN API, not Overpass.** `NODE_USE_ENV_PROXY=1 node tools/osm-greens.mjs <course id>`
   reads everything mapped around the course from `api.openstreetmap.org/api/0.6/map.json?bbox=…`. Many courses
   have greens and tee boxes drawn **with hole numbers (`ref` 1–18)**; the tool checks each hole against the card
   (green present, 12–50 yd deep, tee lengths within −20 % / +6 % of the card: straight lines run short on doglegs)
   and prints the block for `js/geodata.js`. Firewheel: 18 numbered greens + 71 tees, all 18 holes passed.
3. **Ship it as a built-in** (`js/geodata.js`, keyed by the course id): it beats the `course_geo` table, needs no
   network on the course, and `loadGeo` never calls the build function for it. Delete any half-built `course_geo`
   row for that key so nothing contradicts it. Stamp + push.
4. **Only if OSM has nothing:** the `course-geo` function's AI path (Mapbox + Claude). Treat its output as a draft:
   it saw 9 of Firewheel's 18 greens in one 2 km image and numbered 8 holes, 5 of them by guesswork. Don't ship
   holes with no `fit` (no tee boxes matched the card). Better next step: zoom-17/18 tiles over the course's real
   extent, then the same card check.

**What failed on the way (so the next session doesn't repeat it):**

| Tried | What happened | Lesson |
|---|---|---|
| OpenGolfAPI search from the sandbox | 403 from the proxy, then (host allowed) 522 from OpenGolfAPI itself | Outage on their side; the scorecard photo is the fallback |
| Web scorecard listings | Handicaps differed from the real card; par of hole 7 contradicted itself | Trust the printed card |
| Overpass (3 mirrors) | 406 / timeouts from the sandbox and from Supabase | Use the main OSM API (`map.json?bbox=`) instead |
| `course-geo` build #1 | Spent ~45 s waiting on dead Overpass mirrors; the AI step never ran (needs 20 s left) | OSM is now capped at 14 s in total (`OSM_BUDGET_MS`) |
| `course-geo` build #2 | Anthropic 400: the Mapbox satellite image is JPEG, the request said `image/png` | The function now sends the real type (magic bytes) |
| `course-geo` build #3 | Worked, but 9 greens seen, 8 holes, only 3 checked by yardage | AI output is a draft, never shipped as is |
| `geobuild.numberHoles` on the OSM greens without their refs | Holes 1–4 right, 5–18 shuffled (similar lengths) | When the mapper numbered the holes, use the refs; check every hole |
| A failed `course_geo` row | Blocks a rebuild for an hour (`FAILED_RETRY_MS`) | Delete the row to retry right away |

**Cloud session network:** the repo's environment ("golf-live-board") allows `api.opengolfapi.org`,
`api.openstreetmap.org`, `overpass-api.de`, `server.arcgisonline.com` (Esri satellite tiles, free, for looking at a
course) and the project's Supabase host (to call the functions). Node's `fetch` needs `NODE_USE_ENV_PROXY=1`.
Secrets `MAPBOX_TOKEN` and `ANTHROPIC_API_KEY` are set on the Supabase functions since Nov 7 (`?diag=1` shows them).

## 10. Coyote Ridge (Carrollton, TX) — no OSM, no OpenGolfAPI: traced from satellite (Dec 4, 2026)

For the Dec 5 round. What the app had before: nothing. No built-in, no past round there, no `course_geo` row, and
**OpenGolfAPI doesn't list the course at all** (name search and a 6-mile radius search around Carrollton both miss it), so
Setup's search could not find it. Now it is a built-in (`coyote-ridge-carrollton-tx` in `js/courses.js`), so it shows under
**Your courses** / **Looks like you're at** in Setup.

- **Scorecard:** pars + handicap row from the club's own scorecard page (coyoteridgegolfclub.com, read through search
  snippets; the cloud sandbox can't open golf sites directly); per-hole yardages from GolfPass (Black), GolfLink (Blue,
  White front), Golfify (White back, Red). Every nine sums to the club's totals: Black 7003, Blue 6344, White 5861, Red 5096.
  Hole 14 Black is 211 (one site says 221; 211 is the one that sums to 3464).
- **Greens:** OpenStreetMap has the course outline only (no greens, tees or holes; the greens with refs near it belong
  to Indian Creek). So: Esri World Imagery tiles (`server.arcgisonline.com`, zoom 19) → every green found by eye, outline by
  a smooth-turf flood fill from its center (two hand ellipses: 8 and 18). Routing worked out from the card: clubhouse →
  1 (lane west of the range) → 2 (east, the long north lane of the middle band) → 3 (par 3 north to the green west of the
  pond) → 4 (par 5 up the west lane of the north corridor) → 5 (back down the east lane) → 6 → 7 (par 3 by the pond east of
  the road) → 8 (west down the band's south lane) → 9 (dogleg left around the clubhouse lake). Back: 13 (top lane, west → east)
  → 14 (par 3 back west, 209 yd green-to-green vs the card's 211) → 15 (par 5 down the river-side lane) → 16 / 17 (the two
  lanes by the river) → 18 (to the clubhouse).
- **Left out: 10, 11, 12.** Four greens in the middle of the back nine (around the creek and the small pond) fit those three
  holes in more than one order; the card hides itself on a hole with no green, which beats a wrong number.
- **Approximate:** every tee (only used before the first GPS fix), and the outlines (±3–4 yd at the front / back edge).
  `tests/geo.test.mjs` checks each hole's tee → middle against the card.
- **To finish it:** someone on the course (or the printed yardage book) tells us which greens 10, 11 and 12 are; then add
  three entries to `COYOTE_RIDGE` in `js/geodata.js`. The four candidate greens (center [lat, lng]): [33.03097, -96.94333]
  (C, west of the creek bend), [33.03022, -96.94282] (D, long green south of the creek), [33.02879, -96.94273] (F, bunker on
  its right, by the townhomes), [33.03248, -96.94323] (U, north end of the small pond, five pot bunkers short of it).
