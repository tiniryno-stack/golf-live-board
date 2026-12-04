// whatsnew.js — PURE. The one-time "What's new" card on Home (Nov 24). Newest release first. Add one entry per release
// worth telling friends about (a new id = everyone sees it once); keep it to a title and up to three short lines.
// Seen key: glb.seen.whatsnew = the id last shown on this phone (moves with Add to Home Screen, like every glb.seen.*).

export const RELEASES = [
  {
    id: '2026-12-05-skins',
    title: 'New game: Skins',
    lines: [
      'Everyone puts up $1 a hole. Low score alone takes it; a tie carries to the next hole.',
      'Two to eight players, net off the low man (or gross). The app keeps the tab; it never moves money.',
      'Pick it on the Game step.',
    ],
  },
  {
    id: '2026-12-05',
    title: 'New game: Bet Blitz',
    lines: [
      'For a foursome. Every hole after the warm-up you play one of the other three at a line, like Vegas.',
      'Bet $1 on the other matchup, against the player in it. Pick a buy-in in Setup; the app keeps the tab.',
      'Pick it on the Game step with exactly 4 players (everyone needs a handicap).',
    ],
  },
  {
    id: '2026-11-28',
    title: 'A new Home: your rounds as a wallet',
    lines: [
      'Your next round is the card in front: tee time, course, who you ride with. Tap it for the tee sheet.',
      'Drag down to flip back through your cards, newest first. Tap one to bring it forward.',
      'Home, Rounds and Crew are along the bottom now, and the + starts or joins a round.',
    ],
  },
  {
    id: '2026-11-26',
    title: 'Cards, packs and a Passport',
    lines: [
      'Every finished 18 is a card now. It arrives as a pack: swipe across the top to tear it open.',
      'Home is your wallet: your next round, your newest card and where you stand in your crew.',
      'Your Passport collects a stamp for every course you finish. Tap your picture to see it.',
    ],
  },
  {
    id: '2026-11-24',
    title: 'Round links find your app',
    lines: [
      'Tap a round link and it sends you to Golf Board on your home screen. Your round is waiting there.',
      'Rounds you’re added to show up on Home by themselves.',
      'Wrong name at the top? Tap it to fix who this phone is.',
    ],
  },
];

/**
 * What Home shows: the newest release this phone hasn't seen, or null.
 * A phone with nothing to compare (a brand-new phone: no rounds yet) sees nothing; Home marks it seen instead,
 * so the card is only ever news to someone who used the app before. 037 v2: nor does anyone whose first round
 * (`firstRound`, 'YYYY-MM-DD') is after the release: it was never new to them.
 * Returns { show: release | null, markSeen: id | null }.
 */
export function whatsNew({ seen = null, hasRounds = false, firstRound = null, releases = RELEASES } = {}) {
  const latest = releases[0];
  if (!latest || seen === latest.id) return { show: null, markSeen: null };
  if (!hasRounds || (firstRound && String(firstRound) > latest.id)) return { show: null, markSeen: latest.id };
  return { show: latest, markSeen: null };
}
