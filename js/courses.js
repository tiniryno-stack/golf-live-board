// Built-in courses: scorecards already checked against the real card. Any other course comes
// from course search (js/coursedata.js, OpenGolfAPI). `ogaId` links a built-in course to its
// OpenGolfAPI listing so search results use this checked copy instead.
// A round stores its own copy of the course, so editing this list never changes past rounds.
// Twin Creeks: GolfPass scorecard listing, matched OpenGolfAPI and the Oct 16 round exactly.
// The organizer can correct any hole's par or handicap mid-round from Host.

export const COURSES = [
  {
    id: 'twin-creeks-allen-tx',
    ogaId: '45bc4e3e-1174-4dac-b3c8-6d58a3be2116',
    source: 'builtin',
    name: 'The Golf Club at Twin Creeks',
    shortName: 'Twin Creeks',
    location: 'Allen, TX',
    lat: 33.1083737,
    lng: -96.7180757,
    tees: [
      { name: 'Gold', yards: 6840, rating: 73.2, slope: 131 },
      { name: 'Blue', yards: 6288, rating: 70.5, slope: 123 },
      { name: 'White', yards: 5651, rating: 67.3, slope: 111 },
      { name: 'Red', yards: 4602, rating: 66.5, slope: 107 },
    ],
    par: [5, 4, 3, 4, 4, 5, 3, 4, 4, 4, 3, 4, 5, 4, 3, 5, 4, 4],
    strokeIndex: [5, 9, 15, 1, 17, 11, 3, 7, 13, 18, 16, 6, 14, 10, 12, 4, 8, 2],
    // yards per hole by tee: the scorecard fingerprint used to tell greens apart (GPS yardages stage 3b)
    yards: [
      { gold: 555, blue: 516, white: 463, red: 388 }, { gold: 383, blue: 349, white: 309, red: 252 }, { gold: 189, blue: 176, white: 156, red: 121 },
      { gold: 470, blue: 437, white: 396, red: 304 }, { gold: 346, blue: 315, white: 272, red: 237 }, { gold: 530, blue: 485, white: 436, red: 369 },
      { gold: 215, blue: 190, white: 170, red: 116 }, { gold: 413, blue: 378, white: 357, red: 303 }, { gold: 407, blue: 374, white: 331, red: 259 },
      { gold: 336, blue: 313, white: 274, red: 218 }, { gold: 162, blue: 149, white: 136, red: 96 }, { gold: 439, blue: 405, white: 384, red: 303 },
      { gold: 505, blue: 458, white: 405, red: 366 }, { gold: 352, blue: 330, white: 277, red: 232 }, { gold: 157, blue: 133, white: 116, red: 89 },
      { gold: 548, blue: 514, white: 491, red: 369 }, { gold: 412, blue: 381, white: 348, red: 291 }, { gold: 421, blue: 385, white: 330, red: 289 },
    ],
  },
  // Firewheel Golf Park · Lakes (Garland, TX): from the printed scorecard (owner's photo, Nov 7). Hole 10 is printed
  // "4/5"; par 4 here (the men's card totals 72). Location: the Lakes/Old clubhouse, 600 W Campbell Rd (approximate).
  {
    id: 'firewheel-lakes-garland-tx',
    source: 'builtin',
    name: 'Firewheel Golf Park · Lakes',
    shortName: 'Firewheel Lakes',
    location: 'Garland, TX',
    lat: 32.9765,
    lng: -96.6291,
    tees: [
      { name: 'Gold', yards: 7134, rating: 75.5, slope: 139 },
      { name: 'Blue', yards: 6680, rating: 73.6, slope: 134 },
      { name: 'White', yards: 6141, rating: 70.7, slope: 125 },
      { name: 'Red', yards: 5502, rating: 73.6, slope: 126 },
    ],
    par: [4, 4, 3, 5, 4, 4, 4, 3, 5, 4, 3, 4, 5, 4, 3, 4, 5, 4],
    strokeIndex: [12, 10, 18, 4, 8, 6, 14, 16, 2, 5, 11, 7, 1, 9, 17, 15, 3, 13],
    yards: [
      { gold: 414, blue: 387, white: 372, red: 337 }, { gold: 431, blue: 413, white: 373, red: 335 }, { gold: 184, blue: 166, white: 141, red: 94 },
      { gold: 512, blue: 497, white: 466, red: 438 }, { gold: 447, blue: 437, white: 424, red: 342 }, { gold: 468, blue: 437, white: 400, red: 354 },
      { gold: 414, blue: 390, white: 350, red: 322 }, { gold: 189, blue: 168, white: 130, red: 85 }, { gold: 558, blue: 536, white: 502, red: 452 },
      { gold: 440, blue: 400, white: 365, red: 335 }, { gold: 183, blue: 167, white: 134, red: 127 }, { gold: 426, blue: 403, white: 374, red: 318 },
      { gold: 554, blue: 530, white: 488, red: 456 }, { gold: 418, blue: 384, white: 343, red: 315 }, { gold: 165, blue: 145, white: 135, red: 116 },
      { gold: 393, blue: 359, white: 331, red: 319 }, { gold: 532, blue: 482, white: 457, red: 433 }, { gold: 406, blue: 379, white: 356, red: 324 },
    ],
  },
  // Coyote Ridge Golf Club (Carrollton, TX), Dec 4, 2026. Not in OpenGolfAPI (search finds nothing), so this is the only
  // way to pick it in Setup. Pars + handicaps = the club's own scorecard page (coyoteridgegolfclub.com, front 9
  // 4-5-3-5-4-4-3-4-4, back 5-3-4-4-3-5-4-4-4; handicaps odd out / even in); per-hole yardages from GolfPass / GolfLink /
  // Golfify, every nine summing to the club's totals (7003 / 6344 / 5861 / 5096). Location: the clubhouse, 1640 W Hebron Pkwy.
  {
    id: 'coyote-ridge-carrollton-tx',
    source: 'builtin',
    name: 'Coyote Ridge Golf Club',
    shortName: 'Coyote Ridge',
    location: 'Carrollton, TX',
    lat: 33.0259,
    lng: -96.9392,
    tees: [
      { name: 'Black', yards: 7003, rating: 75.2, slope: 141 },
      { name: 'Blue', yards: 6344, rating: 72.0, slope: 135 },
      { name: 'White', yards: 5861, rating: 69.3, slope: 131 },
      { name: 'Red', yards: 5096, rating: 71.4, slope: 123 },
    ],
    par: [4, 5, 3, 5, 4, 4, 3, 4, 4, 5, 3, 4, 4, 3, 5, 4, 4, 4],
    strokeIndex: [17, 11, 5, 13, 3, 7, 9, 15, 1, 2, 4, 16, 6, 18, 10, 8, 12, 14],
    yards: [
      { black: 356, blue: 326, white: 305, red: 275 }, { black: 536, blue: 491, white: 470, red: 415 }, { black: 259, blue: 211, white: 175, red: 145 },
      { black: 546, blue: 522, white: 486, red: 406 }, { black: 441, blue: 406, white: 370, red: 340 }, { black: 388, blue: 351, white: 320, red: 300 },
      { black: 173, blue: 151, white: 135, red: 105 }, { black: 403, blue: 371, white: 350, red: 300 }, { black: 437, blue: 411, white: 380, red: 340 },
      { black: 591, blue: 561, white: 540, red: 485 }, { black: 231, blue: 186, white: 160, red: 110 }, { black: 406, blue: 366, white: 345, red: 300 },
      { black: 376, blue: 351, white: 330, red: 275 }, { black: 211, blue: 176, white: 150, red: 130 }, { black: 501, blue: 456, white: 410, red: 375 },
      { black: 416, blue: 376, white: 350, red: 300 }, { black: 361, blue: 321, white: 300, red: 255 }, { black: 371, blue: 311, white: 285, red: 240 },
    ],
  },
];
