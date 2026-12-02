// Velocity Rush — arcade car physics.
//
// One model for player and AI alike: a velocity vector split into forward and
// lateral parts, so a car can slide. Grip bleeds the lateral part away; the
// handbrake cuts grip hard and lets the tail step out. The track is a ribbon
// around the centreline: leave it and you lose speed and grip, scrape the
// barrier and you lose more.

import { pointAtDistance } from './config.js';

const TWO_PI = Math.PI * 2;

/** Smallest signed angle from `from` to `to`, in (-PI, PI]. */
export function angleDiff(from, to) {
  let d = (to - from) % TWO_PI;
  if (d > Math.PI) d -= TWO_PI;
  if (d <= -Math.PI) d += TWO_PI;
  return d;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Closest point on the track ribbon to (x, y): distance off the centreline,
 * the centreline sample it sits by, and the distance along the lap.
 */
export function nearestOnTrack(track, x, y) {
  const pts = track.points;
  const n = pts.length;
  let best = -1;
  let bestD2 = Infinity;
  for (let i = 0; i < n; i++) {
    const dx = pts[i][0] - x;
    const dy = pts[i][1] - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = i;
    }
  }
  // Refine against the two segments touching the nearest sample point.
  let bestSeg = best;
  let bestT = 0;
  let bestDist2 = bestD2;
  let bestPx = pts[best][0];
  let bestPy = pts[best][1];
  for (const s of [best, (best - 1 + n) % n]) {
    const a = pts[s];
    const b = pts[(s + 1) % n];
    const abx = b[0] - a[0];
    const aby = b[1] - a[1];
    const len2 = abx * abx + aby * aby;
    let t = len2 > 0 ? ((x - a[0]) * abx + (y - a[1]) * aby) / len2 : 0;
    t = clamp(t, 0, 1);
    const px = a[0] + abx * t;
    const py = a[1] + aby * t;
    const d2 = (x - px) * (x - px) + (y - py) * (y - py);
    if (d2 < bestDist2) {
      bestDist2 = d2;
      bestSeg = s;
      bestT = t;
      bestPx = px;
      bestPy = py;
    }
  }
  const along = track.cumLen[bestSeg] + track.segLen[bestSeg] * bestT;
  return {
    dist: Math.sqrt(bestDist2),
    signedDist: signedSide(track, bestSeg, x, y, bestPx, bestPy),
    seg: bestSeg,
    along,
    px: bestPx,
    py: bestPy,
  };
}

/** Which side of the centreline the car is on (positive = left of travel). */
function signedSide(track, seg, x, y, px, py) {
  const a = track.angles[seg];
  const nx = -Math.sin(a);
  const ny = Math.cos(a);
  const d = (x - px) * nx + (y - py) * ny;
  return d;
}

/** A fresh car state, placed on the grid behind the start line. */
export function createCar(track, def, color, dark, name, slot, isPlayer) {
  const back = 26 + slot * 34;
  const lateral = slot % 2 === 0 ? -track.halfWidth * 0.38 : track.halfWidth * 0.38;
  const spot = pointAtDistance(track, -back);
  const nx = -Math.sin(spot.angle);
  const ny = Math.cos(spot.angle);
  return {
    name,
    color,
    dark,
    body: def.body,
    topSpeed: def.topSpeed,
    accel: def.accel,
    brake: def.brake,
    grip: def.grip,
    steerRate: def.steer,
    isPlayer: !!isPlayer,
    x: spot.x + nx * lateral,
    y: spot.y + ny * lateral,
    heading: spot.angle,
    vx: 0,
    vy: 0,
    speed: 0,
    steer: 0,
    drifting: false,
    offTrack: false,
    scraping: false,
    slip: 0,
    totalProgress: -back,
    lap: 1,
    lapStart: 0,
    lastLapMs: 0,
    bestLapMs: 0,
    finished: false,
    finishMs: 0,
    finishPosition: 0,
    wrongWay: false,
    prevAlong: -back,
    stalled: 0,
  };
}

/**
 * One physics tick. `input` is { throttle 0..1, brake 0..1, steer -1..1,
 * handbrake bool }. `fx` collects per-frame events (scrapes, smoke, skids).
 */
export function stepCar(car, input, dt, track, fx) {
  const fxHeading = Math.cos(car.heading);
  const fyHeading = Math.sin(car.heading);
  // Split velocity into forward (along the car) and lateral (sideways) parts.
  let forward = car.vx * fxHeading + car.vy * fyHeading;
  let lateral = -car.vx * fyHeading + car.vy * fxHeading;

  const onTrack = nearestOnTrack(track, car.x, car.y);
  const offTrack = onTrack.dist > track.halfWidth - 8;
  const scrapeLimit = track.halfWidth + 16;
  car.offTrack = offTrack;

  const gripNow = car.grip * (offTrack ? 0.5 : 1) * (input.handbrake ? 0.32 : 1);
  const topNow = car.topSpeed * (offTrack ? 0.58 : 1);

  // Steering: sharper at low speed, calmer flat-out. Reversing flips it.
  const speedFactor = clamp(Math.abs(forward) / 240, 0, 1);
  const steerAuthority = 1.15 - 0.62 * speedFactor;
  const steerTarget = clamp(input.steer, -1, 1);
  car.steer += (steerTarget - car.steer) * Math.min(1, dt * 11);
  const dirSign = forward >= 0 ? 1 : -1;
  car.heading +=
    car.steer * car.steerRate * steerAuthority * clamp(Math.abs(forward) / 120, 0, 1) * dirSign * dt;

  // Engine, brakes, drag.
  if (input.throttle > 0 && forward < topNow) {
    forward += car.accel * input.throttle * dt * (1 - Math.max(0, forward) / (topNow * 1.12));
  }
  if (input.brake > 0) {
    const decel = car.brake * input.brake;
    forward -= Math.sign(forward) * Math.min(Math.abs(forward), decel * dt);
    if (Math.abs(forward) < 4 && input.brake > 0.5) forward -= 26 * dt; // creep backwards
  }
  forward -= forward * 0.22 * dt; // rolling drag
  if (offTrack) forward -= forward * 0.9 * dt; // grass and gravel eat speed

  // Lateral grip: the tail follows the nose, unless the handbrake says otherwise.
  const gripDecay = Math.exp(-gripNow * 6.2 * dt);
  lateral *= gripDecay;
  if (input.handbrake && Math.abs(forward) > 120) {
    lateral += car.steer * 260 * dt;
    forward *= 1 - 0.35 * dt;
  }

  car.slip = Math.abs(lateral) / Math.max(60, Math.abs(forward));
  car.drifting = input.handbrake || car.slip > 0.42;
  if (car.drifting && Math.abs(forward) > 140 && fx) {
    fx.skid(car, dt);
    // Deterministic smoke puffs: a fixed-rate accumulator, no Math.random,
    // so a seeded race always replays the same.
    car.smokeAcc = (car.smokeAcc || 0) + dt;
    if (car.smokeAcc > 0.045) {
      car.smokeAcc = 0;
      fx.smoke(car);
    }
  }

  const nhx = Math.cos(car.heading);
  const nhy = Math.sin(car.heading);
  car.vx = nhx * forward + -nhy * lateral;
  car.vy = nhy * forward + nhx * lateral;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);

  // Barrier: a soft wall at the ribbon's edge. Touching it kills the outward
  // part of the velocity so the car slides along it; a first impact also
  // costs speed. (Only the impact costs speed — grinding along the wall
  // must not drain the car to a standstill every tick.)
  const after = nearestOnTrack(track, car.x, car.y);
  const wasScraping = car.scraping;
  car.scraping = false;
  if (after.dist > scrapeLimit) {
    const push = after.dist - scrapeLimit;
    const dx = car.x - after.px;
    const dy = car.y - after.py;
    const len = Math.hypot(dx, dy) || 1;
    car.x -= (dx / len) * push;
    car.y -= (dy / len) * push;
    // Kill the outward part of the velocity.
    const outward = (car.vx * dx + car.vy * dy) / len;
    if (outward > 0) {
      car.vx -= (dx / len) * outward * 1.4;
      car.vy -= (dy / len) * outward * 1.4;
    }
    if (!wasScraping) {
      car.vx *= 0.82;
      car.vy *= 0.82;
    }
    car.speed = Math.hypot(car.vx, car.vy);
    car.scraping = true;
    if (fx) fx.scrape(car);
  }

  // Lap progress: nearest centreline distance, unwrapped across the start line.
  let delta = after.along - car.prevAlong;
  if (delta < -track.length / 2) delta += track.length;
  if (delta > track.length / 2) delta -= track.length;
  car.totalProgress += delta;
  car.prevAlong = after.along;
  car.wrongWay = delta < -0.5 && Math.abs(forward) > 60;

  // Stuck detection (for the AI: if it stops moving, it needs a nudge).
  if (car.speed < 25) car.stalled += dt;
  else car.stalled = 0;

  return car;
}

/** Separate two overlapping cars: push apart, trade a little speed. */
export function resolveCarCollision(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = 30;
  if (d >= min || d === 0) return;
  const nx = dx / d;
  const ny = dy / d;
  const push = (min - d) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const impulse = -rel * 0.45;
    a.vx -= nx * impulse;
    a.vy -= ny * impulse;
    b.vx += nx * impulse;
    b.vy += ny * impulse;
  }
}
