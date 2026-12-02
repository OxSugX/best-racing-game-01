// Velocity Rush — track and car definitions.
//
// Original content for the make.fun best-racing-game bounty. Three hand-designed
// circuits and three cars with distinct handling. A track is a closed loop of
// control points; the racing line is a Catmull-Rom spline sampled into a dense
// centreline the physics, AI and renderer all share.

/** Deterministic RNG (mulberry32) so a race with a given seed always plays the same. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Sample one Catmull-Rom segment between p1 and p2 (closed loop, so p0/p3 wrap). */
function catmullPoint(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const x =
    0.5 *
    (2 * p1[0] +
      (-p0[0] + p2[0]) * t +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
  const y =
    0.5 *
    (2 * p1[1] +
      (-p0[1] + p2[1]) * t +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
  return [x, y];
}

/**
 * Turn a track definition into race-ready data: a dense centreline, per-point
 * tangent angles, cumulative lengths and the total lap length.
 */
export function buildTrack(def) {
  const control = def.control;
  const perSeg = 48;
  const points = [];
  for (let i = 0; i < control.length; i++) {
    const p0 = control[(i - 1 + control.length) % control.length];
    const p1 = control[i];
    const p2 = control[(i + 1) % control.length];
    const p3 = control[(i + 2) % control.length];
    for (let s = 0; s < perSeg; s++) {
      points.push(catmullPoint(p0, p1, p2, p3, s / perSeg));
    }
  }
  const count = points.length;
  const segLen = new Float64Array(count);
  const cumLen = new Float64Array(count + 1);
  let total = 0;
  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[(i + 1) % count];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    segLen[i] = d;
    cumLen[i] = total;
    total += d;
  }
  cumLen[count] = total;
  const angles = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[(i + 1) % count];
    angles[i] = Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  return {
    ...def,
    points,
    segLen,
    cumLen,
    angles,
    length: total,
    halfWidth: def.width / 2,
  };
}

/** Point on the centreline `distance` (world units) past sample index `i`. */
export function pointAtDistance(track, distance) {
  const total = track.length;
  let d = ((distance % total) + total) % total;
  let lo = 0;
  let hi = track.points.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.cumLen[mid + 1] <= d) lo = mid + 1;
    else hi = mid;
  }
  const i = Math.min(lo, track.points.length - 1);
  const a = track.points[i];
  const b = track.points[(i + 1) % track.points.length];
  const segD = d - track.cumLen[i];
  const t = track.segLen[i] > 0 ? segD / track.segLen[i] : 0;
  return {
    x: a[0] + (b[0] - a[0]) * t,
    y: a[1] + (b[1] - a[1]) * t,
    angle: track.angles[i],
    index: i,
  };
}

export const LAP_COUNT = 3;
export const RACE_CARS = 5; // player + 4 rivals

export const TRACK_DEFS = [
  {
    id: 'sunset-oval',
    name: 'Sunset Oval',
    tagline: 'A fast banked oval. Flat out, lap after lap.',
    width: 170,
    ground: '#5d7a3a',
    groundDark: '#54703a',
    asphalt: '#41454f',
    asphaltEdge: '#e8e4d8',
    difficulty: 'Easy',
    bestFor: 'Top speed',
    control: [
      [320, 800],
      [520, 320],
      [1200, 210],
      [1880, 320],
      [2080, 800],
      [1880, 1280],
      [1200, 1390],
      [520, 1280],
    ],
  },
  {
    id: 'harbor-twist',
    name: 'Harbor Twist',
    tagline: 'A tight street circuit. Brake late, or brake into the wall.',
    width: 132,
    ground: '#6b6f75',
    groundDark: '#60646a',
    asphalt: '#3c4048',
    asphaltEdge: '#f2c14e',
    difficulty: 'Medium',
    bestFor: 'Braking zones',
    control: [
      [420, 420],
      [1350, 360],
      [1780, 520],
      [1830, 880],
      [1520, 940],
      [1470, 1240],
      [900, 1290],
      [860, 960],
      [520, 900],
      [360, 640],
    ],
  },
  {
    id: 'ridge-hairpins',
    name: 'Ridge Hairpins',
    tagline: 'Mountain switchbacks. Drift the hairpins or lose a second each.',
    width: 124,
    ground: '#4a6b4f',
    groundDark: '#426146',
    asphalt: '#43474f',
    asphaltEdge: '#e8e4d8',
    difficulty: 'Hard',
    bestFor: 'Drifters',
    control: [
      [320, 330],
      [950, 300],
      [1560, 360],
      [1740, 620],
      [1240, 670],
      [720, 720],
      [520, 960],
      [1010, 1010],
      [1520, 1060],
      [1720, 1300],
      [1180, 1350],
      [620, 1300],
      [380, 1020],
      [280, 640],
    ],
  },
];

/** Cars: same top speed is boring — each one trades speed for grip or braking. */
export const CAR_DEFS = [
  {
    id: 'comet',
    name: 'Comet',
    blurb: 'Balanced all-rounder. Forgiving, quick everywhere.',
    color: '#e84142',
    dark: '#a8232a',
    topSpeed: 545,
    accel: 410,
    brake: 720,
    grip: 1.0,
    steer: 2.7,
    body: 'coupe',
  },
  {
    id: 'falcon',
    name: 'Falcon',
    blurb: 'Top speed monster with a loose rear. Brake early.',
    color: '#f9ca24',
    dark: '#b98a0a',
    topSpeed: 605,
    accel: 345,
    brake: 640,
    grip: 0.84,
    steer: 3.0,
    body: 'openwheel',
  },
  {
    id: 'badger',
    name: 'Badger',
    blurb: 'Grippy hatchback. Slow on the straight, glued in corners.',
    color: '#3498db',
    dark: '#1d6ea8',
    topSpeed: 500,
    accel: 440,
    brake: 820,
    grip: 1.18,
    steer: 2.45,
    body: 'hatch',
  },
];

/** Rival drivers: names, colours and the car each one drives. */
export const RIVALS = [
  { name: 'Nova', color: '#2ed573', dark: '#1d9e52', car: 'falcon' },
  { name: 'Vex', color: '#a55eea', dark: '#7a3fc0', car: 'comet' },
  { name: 'Poppy', color: '#fd79a8', dark: '#d14e7e', car: 'badger' },
  { name: 'Ghost', color: '#dfe4ea', dark: '#9aa5b1', car: 'comet' },
];

export const GAME_TITLE = 'Velocity Rush';
export const GAME_TAGLINE = 'Three laps. Four rivals. One finish line that matters.';
