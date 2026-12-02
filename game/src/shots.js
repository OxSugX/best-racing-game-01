// Velocity Rush — deterministic screenshot staging.
//
// `?shot=<name>&seed=<n>` puts the game into a fixed, readable state and
// holds it there, so screenshots are real renders of the game code with the
// same framing every run. No randomness here: every position comes from the
// track geometry and the seed.

import { LAP_COUNT } from './config.js';
import { pointAtDistance } from './config.js';
import { nearestOnTrack } from './physics.js';

/** Place a car at `along` units past the start line, on `lap`, at speed. */
function placeCarAt(race, car, lap, along, speed, lateral = 0) {
  const track = race.track;
  const spot = pointAtDistance(track, along);
  const nx = -Math.sin(spot.angle);
  const ny = Math.cos(spot.angle);
  car.x = spot.x + nx * lateral;
  car.y = spot.y + ny * lateral;
  car.heading = spot.angle;
  car.vx = Math.cos(spot.angle) * speed;
  car.vy = Math.sin(spot.angle) * speed;
  car.speed = speed;
  car.totalProgress = (lap - 1) * track.length + along;
  car.prevAlong = along;
  car.lap = lap;
  car.lapStart = 0;
  car.finished = false;
  car._prevWheel = null;
}

/** Seed skid marks behind a car, so a drift reads in a still frame. */
function laySkids(race, car, count, spacing) {
  const hx = Math.cos(car.heading);
  const hy = Math.sin(car.heading);
  for (let i = 0; i < count; i++) {
    const back = 14 + i * spacing;
    const x = car.x - hx * back;
    const y = car.y - hy * back;
    const side = i % 2 === 0 ? 1 : -1;
    const nx = -hy * side * 8;
    const ny = hx * side * 8;
    race.skids.push({
      x1: x + nx, y1: y + ny,
      x2: x + hx * spacing + nx, y2: y + hy * spacing + ny,
      alpha: 1 - (i / count) * 0.4,
    });
  }
  // A puff of smoke at the tail.
  for (let i = 0; i < 6; i++) {
    race.smoke.push({
      x: car.x - hx * (16 + i * 9),
      y: car.y - hy * (16 + i * 9),
      r: 6 + i * 3,
      alpha: 0.9 - i * 0.1,
      life: i * 0.08,
    });
  }
}

/** Stage one screenshot. Presentation order (shots.json): pack (cover) → corner → start → finish. */
export function stageShot(race, shot) {
  const track = race.track;
  const player = race.cars[0];
  const rivals = race.cars.slice(1);
  race.skids = [];
  race.smoke = [];
  race.raceTime = 0;
  race.shake = 0;

  if (shot === 'pack') {
    // Lap 2, Harbor Twist: all five cars nose to tail through the streets.
    // This is the cover shot (1-pack.jpg): the race in motion, at speed.
    race.phase = 'race';
    const packAt = track.length * 0.55;
    placeCarAt(race, rivals[0], 2, packAt + 46, 420, -track.halfWidth * 0.3);
    placeCarAt(race, player, 2, packAt + 12, 425, track.halfWidth * 0.25);
    placeCarAt(race, rivals[1], 2, packAt - 26, 430, -track.halfWidth * 0.2);
    placeCarAt(race, rivals[2], 2, packAt - 62, 418, track.halfWidth * 0.3);
    placeCarAt(race, rivals[3], 2, packAt - 100, 415, 0);
    race.raceTime = 62310;
    player.bestLapMs = 39880;
    race._updateStandings();
    race.camera.x = player.x + Math.cos(player.heading) * 60;
    race.camera.y = player.y + Math.sin(player.heading) * 60;
    race.camera.zoom = 0.78;
  } else if (shot === 'corner') {
    // Lap 2, Ridge Hairpins: the player sliding through a hairpin, a rival
    // right on the tail. Skids and smoke already on the asphalt.
    race.phase = 'race';
    const hairpin = track.length * 0.42;
    placeCarAt(race, player, 2, hairpin, 380, -track.halfWidth * 0.25);
    player.heading += 0.35; // mid-drift: nose past the apex
    player.drifting = true;
    laySkids(race, player, 26, 9);
    placeCarAt(race, rivals[0], 2, hairpin + 55, 360, track.halfWidth * 0.2);
    placeCarAt(race, rivals[1], 2, hairpin - 90, 390, -track.halfWidth * 0.3);
    placeCarAt(race, rivals[2], 2, hairpin + 320, 350, 0);
    placeCarAt(race, rivals[3], 1, track.length * 0.9, 340, 0);
    race.raceTime = 87432;
    player.lapStart = 0;
    player.bestLapMs = 45210;
    player.lastLapMs = 45210;
    race._updateStandings();
    race.camera.x = player.x;
    race.camera.y = player.y;
    race.camera.zoom = 0.85;
  } else if (shot === 'start') {
    // Countdown, two red lights lit, the grid waiting on the start line.
    race.phase = 'countdown';
    race.countdownT = 0.75;
    race.countdownLights = 2;
    race.raceTime = 0;
    race.camera.x = player.x + Math.cos(player.heading) * 120;
    race.camera.y = player.y + Math.sin(player.heading) * 120;
    race.camera.zoom = 0.8;
  } else if (shot === 'finish') {
    // Final lap, checkered line under the wheels, FINISH banner up.
    race.phase = 'race';
    placeCarAt(race, player, LAP_COUNT, 6, 500, 0);
    player.totalProgress = LAP_COUNT * track.length - 4;
    player.prevAlong = track.length - 4;
    placeCarAt(race, rivals[0], LAP_COUNT, track.length - 120, 480, track.halfWidth * 0.3);
    placeCarAt(race, rivals[1], LAP_COUNT, track.length - 260, 470, -track.halfWidth * 0.25);
    placeCarAt(race, rivals[2], LAP_COUNT - 1, track.length * 0.95, 460, 0);
    placeCarAt(race, rivals[3], LAP_COUNT - 1, track.length * 0.9, 450, 0);
    race.raceTime = 132540;
    player.bestLapMs = 42180;
    race._updateStandings();
    race._setBanner('FINISH!', 4);
    race.camera.x = player.x + Math.cos(player.heading) * 80;
    race.camera.y = player.y + Math.sin(player.heading) * 80;
    race.camera.zoom = 0.85;
  } else {
    // Unknown shot name: fall back to the start grid.
    race.phase = 'countdown';
    race.countdownT = 0.75;
    race.countdownLights = 2;
  }

  // The HUD must show the staged state, not the menu's.
  race._updateHud();
  void nearestOnTrack;
}
