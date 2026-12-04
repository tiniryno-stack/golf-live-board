// handicap.js — PURE. Feature 041 "Auto handicap": a player's handicap worked out from the rounds they finished in
// the app, the World Handicap System's way, simplified (SPEC §3). An estimate, never called a "Handicap Index" in the UI.
//
//   handicapOf(rounds)            → null | { index, n, used, adjust, rough, rounds: [...] }
//                                   rounds = locker.personRounds() output (oldest first): { event, strokes, par, day }
//   strokesFor(index, course, hint) → whole strokes for that course's tee (what goes in the handicap box)
//   teeOf(course, hintName)       → { name, rating, slope } | null
// Left out on purpose: playing-conditions adjustment, soft / hard caps, exceptional scores, 9-hole rounds, plus handicaps.

export const MIN_ROUNDS = 1; // 1–2 rounds give a "rough" number (SPEC §7.1); 3 = the normal number
export const LAST = 20;
const NEAR_YARDS = 6300;

const round1 = (x) => Math.round(x * 10 + 1e-9 * Math.sign(x)) / 10;
const sum = (a) => a.reduce((s, x) => s + x, 0);
const rated = (t) => !!t && Number(t.rating) > 0 && Number(t.slope) > 0;
const pick = (t) => ({ name: t.name || '', rating: Number(t.rating), slope: Number(t.slope) });

/** The WHS table (3–20) extended down to 1 and 2 rounds: [lowest used, adjustment]. */
export function table(n) {
  if (n <= 3) return [1, -2];
  if (n === 4) return [1, -1];
  if (n === 5) return [1, 0];
  if (n === 6) return [2, -1];
  if (n <= 8) return [2, 0];
  if (n <= 11) return [3, 0];
  if (n <= 14) return [4, 0];
  if (n <= 16) return [5, 0];
  if (n <= 18) return [6, 0];
  if (n === 19) return [7, 0];
  return [8, 0];
}

/** The tee a round was played from: the saved tee, else the hinted name, else the rated tee nearest 6,300 yards. */
export function teeOf(course, hintName = null) {
  if (!course) return null;
  if (rated(course.tee)) return pick(course.tee);
  const tees = (course.tees || []).filter(rated);
  const named = hintName && tees.find((t) => String(t.name || '').toLowerCase() === String(hintName).toLowerCase());
  if (named) return pick(named);
  if (!tees.length) return null;
  const near = [...tees].sort((a, b) => Math.abs((Number(a.yards) || 0) - NEAR_YARDS) - Math.abs((Number(b.yards) || 0) - NEAR_YARDS))[0];
  return pick(near);
}

/** Strokes received on each hole for a course handicap, placed by stroke index (no index = hole order). */
function dots(ch, si) {
  const c = Math.max(0, ch);
  return Array.from({ length: 18 }, (_, i) => {
    const s = Number(si?.[i]) || i + 1;
    return Math.floor(c / 18) + (s <= c % 18 ? 1 : 0);
  });
}
const courseHcp = (index, t, par) => Math.round(index * t.slope / 113 + (t.rating - par));

/** Index from differentials (lowest k averaged + adjustment), one decimal, 0–54. */
function indexOf(diffs) {
  const n = diffs.length;
  const [used, adjust] = table(n);
  const low = [...diffs].sort((a, b) => a - b).slice(0, used);
  return { index: Math.min(54, Math.max(0, round1(sum(low) / used + adjust))), used, adjust };
}

/** A person's handicap from their finished rounds (oldest first). */
export function handicapOf(rounds) {
  const list = (rounds || []).filter((r) => r && Array.isArray(r.strokes) && r.strokes.length === 18 && r.strokes.every((x) => x >= 1)).slice(-LAST);
  if (list.length < MIN_ROUNDS) return null;
  // the tee each round was played from (rule 2b: the tee name of the nearest other round that saved one)
  const named = list.map((r) => (rated(r.event?.course?.tee) ? r.event.course.tee.name : null));
  const rows = list.map((r, i) => {
    let hint = null;
    for (let d = 1; d < list.length && !hint; d++) hint = named[i - d] || named[i + d] || null;
    const par = r.par.map(Number), parT = sum(par);
    const t = teeOf(r.event?.course, hint);
    const tee = t || { name: '', rating: parT, slope: 113 };
    return { r, par, parT, tee, rated: !!t, si: r.event?.course?.strokeIndex || null, gross: sum(r.strokes) };
  });
  const diff = (adj, t) => round1((adj - t.rating) * 113 / t.slope);
  // pass 1: each hole at most par + 5
  const adj1 = rows.map((x) => sum(x.r.strokes.map((s, i) => Math.min(s, x.par[i] + 5))));
  const first = indexOf(rows.map((x, i) => diff(adj1[i], x.tee)));
  // pass 2: each hole at most net double bogey from the pass-1 index
  const adj2 = rows.map((x) => {
    const d = dots(courseHcp(first.index, x.tee, x.parT), x.si);
    return sum(x.r.strokes.map((s, i) => Math.min(s, x.par[i] + 2 + d[i])));
  });
  const diffs = rows.map((x, i) => diff(adj2[i], x.tee));
  const res = indexOf(diffs);
  const counted = new Set([...diffs.map((d, i) => [d, i])].sort((a, b) => a[0] - b[0]).slice(0, res.used).map(([, i]) => i));
  return {
    index: res.index, n: rows.length, used: res.used, adjust: res.adjust, rough: rows.length < 3,
    rounds: rows.map((x, i) => ({
      code: x.r.event?.code || '', day: x.r.day || '', course: x.r.event?.course?.shortName || x.r.event?.course?.name || '',
      tee: x.tee.name, rated: x.rated, gross: x.gross, adjusted: adj2[i], diff: diffs[i], counted: counted.has(i),
    })),
  };
}

/** Whole strokes for today's course and tee (the handicap box). No rating = the index rounded. */
export function strokesFor(index, course, hintName = null) {
  if (index == null) return null;
  const t = teeOf(course, hintName);
  const par = sum((course?.par || []).slice(0, 18).map(Number));
  if (!t || !(par > 0)) return Math.max(0, Math.round(index));
  return Math.max(0, courseHcp(index, t, par));
}
