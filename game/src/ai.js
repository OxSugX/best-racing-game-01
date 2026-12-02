// Velocity Rush — rival AI.
//
// Each rival chases a point ahead on the racing line, brakes for corners it
// can see coming, and drifts the hairpins when it has to. Rubber-banding
// keeps the field close for a whole race: a rival behind the player runs a
// touch quicker, one ahead a touch slower, so nobody ever disappears up
// the road — and a mistake always costs a place, never the race.

import { pointAtDistance } from './config.js';
import { angleDiff, clamp, nearestOnTrack } from './physics.js';

/** How sharply the centreline turns `ahead` units past `along`. */
function cornerAhead(track, along, ahead) {
  const now = pointAtDistance(track, along);
  const later = pointAtDistance(track, along + ahead);
  return Math.abs(angleDiff(now.angle, later.angle));
}

/** One AI tick: returns { throttle, brake, steer, handbrake }. */
export function aiDrive(car, track, race, dt, rng) {
  const along = ((car.prevAlong % track.length) + track.length) % track.length;
  const speed = Math.abs(car.speed);

  // Aim at a point ahead on the line; faster cars look further ahead.
  const lookAhead = 70 + speed * 0.42;
  const target = pointAtDistance(track, along + lookAhead);
  const desired = Math.atan2(target.y - car.y, target.x - car.x);
  let steer = clamp(angleDiff(car.heading, desired) * 2.4, -1, 1);

  // Read the corner: brake before it, not in it.
  const sharpness = Math.max(
    cornerAhead(track, along, 90 + speed * 0.55),
    cornerAhead(track, along + 60, 90 + speed * 0.55),
  );
  let targetSpeed = car.topSpeed;
  if (sharpness > 0.35) targetSpeed = car.topSpeed * 0.62;
  if (sharpness > 0.7) targetSpeed = car.topSpeed * 0.45;
  if (sharpness > 1.1) targetSpeed = car.topSpeed * 0.34;

  // Rubber-band: the field stays close. Behind the player = quicker,
  // ahead of the player = a little generous. Never more than +/-6%.
  const player = race.cars[0];
  if (player && car !== player && !car.finished) {
    const gap = player.totalProgress - car.totalProgress;
    const band = clamp(gap / 900, -1, 1);
    targetSpeed *= 1 + band * 0.06;
  }

  // A stuck rival (wedged on a barrier) reverses out, then carries on.
  if (car.stalled > 0.9) {
    return { throttle: 0, brake: 1, steer: -steer, handbrake: false };
  }

  // Drift the hairpins: handbrake when the corner is sharp and we carry speed.
  const handbrake = sharpness > 1.05 && speed > car.topSpeed * 0.55 && Math.abs(steer) > 0.55;

  let throttle = 1;
  let brake = 0;
  if (speed > targetSpeed) {
    throttle = 0;
    brake = clamp((speed - targetSpeed) / 120, 0.25, 1);
  }
  // Ease off when badly off-line so the car rejoins instead of sawing.
  const near = nearestOnTrack(track, car.x, car.y);
  if (near.dist > track.halfWidth * 0.85 && speed > car.topSpeed * 0.5) {
    throttle = 0.4;
  }

  // A little human wobble, seeded per race so replays match.
  steer += (rng() - 0.5) * 0.05;

  return { throttle, brake, steer: clamp(steer, -1, 1), handbrake };
}

/** Starting skill spread: rivals run near the player's pace, not identical. */
export function rivalSkill(rng) {
  return 0.96 + rng() * 0.07;
}
