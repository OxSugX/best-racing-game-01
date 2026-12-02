// Velocity Rush — game loop and race state.
//
// States: menu -> countdown -> race -> results (with pause overlaying race).
// A fixed 1/60 s step keeps the race deterministic for a given seed; the
// wall clock only drives the frame loop, never the race logic. Lap times,
// positions and the finish order all come from total progress along the
// centreline, so a lap only counts after a full tour of the track.

import {
  LAP_COUNT,
  RACE_CARS,
  TRACK_DEFS,
  CAR_DEFS,
  RIVALS,
  GAME_TITLE,
  buildTrack,
  pointAtDistance,
  mulberry32,
} from './config.js';
import { createCar, stepCar, resolveCarCollision, clamp } from './physics.js';
import { aiDrive, rivalSkill } from './ai.js';
import { buildBackdrop, drawScene, drawMinimap, worldBounds } from './render.js';
import { SoundEngine } from './audio.js';
import { Input, bindButton } from './input.js';
import { stageShot } from './shots.js';

const STEP = 1 / 60;
const COUNTDOWN_STEP = 0.7;

export function formatTime(ms) {
  if (!ms || ms <= 0) return '--:--.---';
  const total = Math.floor(ms);
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const millis = total % 1000;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

export class Race {
  constructor(canvas, hud, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.hud = hud;
    this.sound = new SoundEngine();
    this.input = new Input();
    this.input.onFirstGesture = () => this.sound.unlock();
    this.seed = opts.seed ?? 20261203;
    this.rng = mulberry32(this.seed);
    this.phase = 'menu';
    this.trackDef = TRACK_DEFS[0];
    this.carDef = CAR_DEFS[0];
    this.track = null;
    this.backdrop = null;
    this.cars = [];
    this.skids = [];
    this.smoke = [];
    this.raceTime = 0;
    this.countdownT = 0;
    this.countdownLights = 0;
    this.frame = 0;
    this.shake = 0;
    this.banner = '';
    this.bannerT = 0;
    this.resultsT = 0;
    this.fanfarePlayed = false;
    this.camera = { x: 1200, y: 800, zoom: 0.5 };
    this.menuTrackIndex = 0;
    this.menuCarIndex = 0;
    this.accumulator = 0;
    this.lastTs = 0;
    this.shotMode = null;
    this.shotTicks = 0;
    this.destroyed = false;

    this._buildMenu();
    this._loadTrack(this.trackDef);
    this._setupRace();
    this._bindKeys();
  }

  _loadTrack(def) {
    this.trackDef = def;
    this.track = buildTrack(def);
    this.backdrop = buildBackdrop(this.track, 1234 + TRACK_DEFS.indexOf(def) * 777);
  }

  _setupRace() {
    const track = this.track;
    const cars = [];
    // Player starts at the back of the grid: five cars, four rivals ahead.
    const playerCar = createCar(
      track, this.carDef, this.carDef.color, this.carDef.dark, 'YOU',
      RACE_CARS - 1, true,
    );
    cars.push(playerCar);
    const rng = mulberry32(this.seed + 99);
    RIVALS.forEach((rival, i) => {
      const def = CAR_DEFS.find((c) => c.id === rival.car) || CAR_DEFS[0];
      const skill = rivalSkill(rng);
      const scaled = {
        ...def,
        topSpeed: def.topSpeed * skill,
        accel: def.accel * skill,
      };
      cars.push(createCar(track, scaled, rival.color, rival.dark, rival.name, i, false));
    });
    this.cars = cars;
    this.skids = [];
    this.smoke = [];
    this.raceTime = 0;
    this.countdownT = COUNTDOWN_STEP * 3;
    this.countdownLights = 0;
    this.shake = 0;
    this.banner = '';
    this.bannerT = 0;
    this.resultsT = 0;
    this.fanfarePlayed = false;
    this.rng = mulberry32(this.seed);
    this._updateStandings();
  }

  // ---- menu ---------------------------------------------------------------

  _buildMenu() {
    const trackList = document.getElementById('track-list');
    const carList = document.getElementById('car-list');
    if (trackList) {
      TRACK_DEFS.forEach((t, i) => {
        const card = document.createElement('button');
        card.className = 'card track-card' + (i === 0 ? ' selected' : '');
        card.innerHTML = `<b>${t.name}</b><span>${t.tagline}</span><em>${t.difficulty} · ${t.bestFor}</em>`;
        card.addEventListener('click', () => {
          this.menuTrackIndex = i;
          this._loadTrack(t);
          this._setupRace();
          trackList.querySelectorAll('.card').forEach((c) => c.classList.remove('selected'));
          card.classList.add('selected');
          this.sound.unlock();
        });
        trackList.appendChild(card);
      });
    }
    if (carList) {
      CAR_DEFS.forEach((c, i) => {
        const card = document.createElement('button');
        card.className = 'card car-card' + (i === 0 ? ' selected' : '');
        card.innerHTML =
          `<b><i class="swatch" style="background:${c.color}"></i>${c.name}</b>` +
          `<span>${c.blurb}</span><em>Top ${Math.round(c.topSpeed * 0.32)} km/h · ` +
          `Grip ${c.grip.toFixed(2)}</em>`;
        card.addEventListener('click', () => {
          this.menuCarIndex = i;
          this.carDef = c;
          this._setupRace();
          carList.querySelectorAll('.card').forEach((el) => el.classList.remove('selected'));
          card.classList.add('selected');
          this.sound.unlock();
        });
        carList.appendChild(card);
      });
    }
    bindButton('start-button', () => this.startCountdown());
    bindButton('resume-button', () => this.togglePause());
    bindButton('restart-button', () => this.restart());
    bindButton('quit-button', () => this.toMenu());
    bindButton('again-button', () => this.restart());
    bindButton('change-button', () => this.toMenu());
    bindButton('mute-button', () => {
      const muted = this.sound.toggleMute();
      const btn = document.getElementById('mute-button');
      if (btn) btn.textContent = muted ? '🔇 Sound off' : '🔊 Sound on';
    });
  }

  _bindKeys() {
    this._keyHandler = () => {
      if (this.input.wasPressed('enter')) {
        if (this.phase === 'menu') this.startCountdown();
        else if (this.phase === 'results') this.restart();
      }
      if (this.input.wasPressed('p') || this.input.wasPressed('escape')) {
        if (this.phase === 'race' || this.phase === 'paused') this.togglePause();
      }
      if (this.input.wasPressed('r')) {
        if (this.phase === 'race' || this.phase === 'paused' || this.phase === 'results') this.restart();
      }
      if (this.input.wasPressed('m')) this.sound.toggleMute();
    };
  }

  toMenu() {
    this.phase = 'menu';
    this._setupRace();
    this._show('menu');
  }

  startCountdown() {
    this._loadTrack(this.trackDef);
    this._setupRace();
    this.phase = 'countdown';
    this.countdownT = COUNTDOWN_STEP * 3;
    this.countdownLights = 0;
    this.sound.unlock();
    this.sound.beep(440, 0.14);
    this._show('game');
  }

  restart() {
    this.startCountdown();
  }

  togglePause() {
    if (this.phase === 'race') {
      this.phase = 'paused';
      this._show('pause');
    } else if (this.phase === 'paused') {
      this.phase = 'race';
      this._show('game');
    }
  }

  _show(which) {
    for (const id of ['menu', 'pause', 'results']) {
      const el = document.getElementById(`${id}-overlay`);
      if (el) el.classList.toggle('hidden', id !== which);
    }
    const hud = document.getElementById('hud');
    if (hud) hud.classList.toggle('hidden', which === 'menu');
  }

  // ---- race ---------------------------------------------------------------

  _fx() {
    return {
      skid: (car) => this._addSkid(car),
      smoke: (car) => this._addSmoke(car),
      scrape: (car) => {
        if (car.isPlayer) this.shake = Math.max(this.shake, 7);
      },
    };
  }

  _rearWheels(car) {
    const hx = Math.cos(car.heading);
    const hy = Math.sin(car.heading);
    const nx = -hy;
    const ny = hx;
    return [
      { x: car.x - hx * 13 + nx * 8, y: car.y - hy * 13 + ny * 8 },
      { x: car.x - hx * 13 - nx * 8, y: car.y - hy * 13 - ny * 8 },
    ];
  }

  _addSkid(car) {
    const wheels = this._rearWheels(car);
    for (let w = 0; w < 2; w++) {
      const prev = car._prevWheel ? car._prevWheel[w] : null;
      if (prev) {
        this.skids.push({
          x1: prev.x, y1: prev.y, x2: wheels[w].x, y2: wheels[w].y, alpha: 1,
        });
      }
    }
    car._prevWheel = wheels;
    if (this.skids.length > 800) this.skids.splice(0, this.skids.length - 800);
  }

  _addSmoke(car) {
    const wheels = this._rearWheels(car);
    const w = wheels[car.isPlayer ? 0 : 1];
    this.smoke.push({ x: w.x, y: w.y, r: 5, alpha: 1, life: 0 });
    if (this.smoke.length > 140) this.smoke.shift();
  }

  _updateStandings() {
    const ranked = [...this.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishMs - b.finishMs;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
    ranked.forEach((car, i) => {
      car.position = i + 1;
    });
  }

  _stepRace(dt) {
    this.raceTime += dt * 1000;
    const fx = this._fx();
    const player = this.cars[0];
    const playerInput = this.input.drive();
    for (const car of this.cars) {
      const input = car.isPlayer ? playerInput : aiDrive(car, this.track, this, dt, this.rng);
      if (car.finished) {
        // Finished cars cruise home at half pace.
        stepCar(car, { throttle: 0.4, brake: 0, steer: input.steer, handbrake: false }, dt, this.track, fx);
      } else {
        stepCar(car, input, dt, this.track, fx);
      }
    }
    for (let i = 0; i < this.cars.length; i++) {
      for (let j = i + 1; j < this.cars.length; j++) {
        resolveCarCollision(this.cars[i], this.cars[j]);
      }
    }

    // Laps and finishes.
    for (const car of this.cars) {
      const lap = Math.min(LAP_COUNT, Math.floor(car.totalProgress / this.track.length) + 1);
      if (lap > car.lap && !car.finished) {
        const lapMs = this.raceTime - car.lapStart;
        car.lastLapMs = lapMs;
        if (!car.bestLapMs || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
        car.lap = lap;
        car.lapStart = this.raceTime;
        if (car.isPlayer) {
          if (lap > LAP_COUNT) {
            // Unreachable: finish is handled below; kept for clarity.
          } else if (lap === LAP_COUNT) {
            this._setBanner('FINAL LAP', 2.5);
          } else {
            this.sound.lapChime();
            this._setBanner(`LAP ${lap}`, 1.6);
          }
        }
      }
      if (!car.finished && car.totalProgress >= LAP_COUNT * this.track.length) {
        car.finished = true;
        car.finishMs = this.raceTime;
        const done = this.cars.filter((c) => c.finished).length;
        car.finishPosition = done;
        if (car.isPlayer) {
          this.sound.finishFanfare();
          this._setBanner(car.finishPosition === 1 ? 'YOU WIN!' : `FINISH — P${car.finishPosition}`, 4);
        }
      }
    }
    this._updateStandings();

    // Skid + smoke decay.
    for (const mark of this.skids) mark.alpha -= dt / 6;
    this.skids = this.skids.filter((m) => m.alpha > 0);
    for (const puff of this.smoke) {
      puff.life += dt;
      puff.r += 26 * dt;
      puff.alpha = Math.max(0, 1 - puff.life / 1.1);
    }
    this.smoke = this.smoke.filter((p) => p.alpha > 0);
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 26);

    // Results once the player is home and the field has settled.
    const playerFinished = player.finished;
    if (playerFinished) {
      this.resultsT += dt;
      const allDone = this.cars.every((c) => c.finished);
      if (allDone || this.resultsT > 4) this._finishRace();
    }

    // Audio follows the player.
    const speedRatio = clamp(Math.abs(player.speed) / player.topSpeed, 0, 1);
    this.sound.update(speedRatio, player.drifting, true);
  }

  _setBanner(text, seconds) {
    this.banner = text;
    this.bannerT = seconds;
    const el = document.getElementById('banner');
    if (el) {
      el.textContent = text;
      el.classList.remove('hidden');
    }
  }

  _finishRace() {
    if (this.phase !== 'race') return;
    this.phase = 'results';
    this.sound.update(0, false, false);
    const winnerMs = Math.min(...this.cars.filter((c) => c.finished).map((c) => c.finishMs));
    const rows = [...this.cars]
      .sort((a, b) => {
        if (a.finished && b.finished) return a.finishPosition - b.finishPosition;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return b.totalProgress - a.totalProgress;
      })
      .map((car) => {
        const gap = car.finished
          ? (car.finishPosition === 1 ? formatTime(car.finishMs) : `+${formatTime(car.finishMs - winnerMs)}`)
          : 'DNF';
        return `<tr class="${car.isPlayer ? 'you' : ''}"><td>P${car.finishPosition || car.position}</td>` +
          `<td>${car.name}</td><td>${formatTime(car.bestLapMs)}</td><td>${gap}</td></tr>`;
      })
      .join('');
    const table = document.getElementById('results-table');
    if (table) table.innerHTML = rows;
    const title = document.getElementById('results-title');
    const player = this.cars[0];
    if (title) {
      title.textContent = player.finishPosition === 1
        ? '🏆 You win the Grand Prix!'
        : `P${player.finishPosition} — ${this.trackDef.name}`;
    }
    // The player's own best lap, labelled clearly under the title: the
    // standings table lists every driver's best lap, but the player's own
    // headline number deserves its own line on the results screen.
    const sub = document.getElementById('results-sub');
    if (sub) {
      sub.textContent = player.bestLapMs
        ? `Your best lap: ${formatTime(player.bestLapMs)} · ${this.trackDef.name} · ${LAP_COUNT} laps`
        : 'No full lap completed — finish a lap to set your best time.';
    }
    this._show('results');
  }

  // ---- frame --------------------------------------------------------------

  _updateCamera(dt) {
    const player = this.cars[0];
    const bounds = this.backdrop.bounds;
    if (this.phase === 'menu') {
      const zoom = Math.min(this.canvas.width / bounds.w, this.canvas.height / bounds.h) * 0.96;
      this.camera.zoom += (zoom - this.camera.zoom) * Math.min(1, dt * 2);
      this.camera.x += (bounds.x + bounds.w / 2 - this.camera.x) * Math.min(1, dt * 2);
      this.camera.y += (bounds.y + bounds.h / 2 - this.camera.y) * Math.min(1, dt * 2);
      return;
    }
    const speedRatio = clamp(Math.abs(player.speed) / player.topSpeed, 0, 1);
    const targetZoom = 0.92 - speedRatio * 0.26;
    this.camera.zoom += (targetZoom - this.camera.zoom) * Math.min(1, dt * 3);
    // Look a little ahead of the car, so corners arrive before the car does.
    const lookX = player.x + Math.cos(player.heading) * 60;
    const lookY = player.y + Math.sin(player.heading) * 60;
    this.camera.x += (lookX - this.camera.x) * Math.min(1, dt * 5);
    this.camera.y += (lookY - this.camera.y) * Math.min(1, dt * 5);
  }

  _updateHud() {
    const h = this.hud;
    if (!h) return;
    const player = this.cars[0];
    const setText = (el, text) => {
      if (el && el.textContent !== text) el.textContent = text;
    };
    setText(h.lap, `${Math.min(player.lap, LAP_COUNT)}/${LAP_COUNT}`);
    setText(h.pos, `P${player.position}/${this.cars.length}`);
    setText(h.time, formatTime(this.raceTime));
    setText(h.best, formatTime(player.bestLapMs));
    setText(h.track, this.trackDef.name.toUpperCase());
    setText(h.speed, String(Math.round(Math.abs(player.speed) * 0.32)));
    setText(h.wrongWay, player.wrongWay && this.phase === 'race' ? '⚠ WRONG WAY — TURN AROUND' : '');
    const lights = document.querySelectorAll('#countdown .light');
    lights.forEach((light, i) => {
      light.classList.toggle('on', this.phase === 'countdown' && i < this.countdownLights);
    });
    const countdown = document.getElementById('countdown');
    if (countdown) countdown.classList.toggle('hidden', this.phase !== 'countdown');
    if (this.bannerT > 0) {
      this.bannerT -= STEP;
      if (this.bannerT <= 0) {
        const el = document.getElementById('banner');
        if (el) el.classList.add('hidden');
      }
    }
    drawMinimap(h.minimap, this);
  }

  _tick(ts) {
    if (this.destroyed) return;
    requestAnimationFrame((t) => this._tick(t));
    if (!this.lastTs) this.lastTs = ts;
    let dt = (ts - this.lastTs) / 1000;
    this.lastTs = ts;
    if (dt > 0.25) dt = 0.25;
    this.frame++;
    this._keyHandler();

    if (this.shotMode) {
      // Staged screenshots: settle a few fixed ticks, then hold the frame.
      // Countdown shots hold still (the lights are the picture).
      if (this.shotTicks < 24 && this.phase === 'race') {
        this._stepRace(STEP);
        this.shotTicks++;
      }
    } else if (this.phase === 'countdown') {
      const prevLights = this.countdownLights;
      this.countdownT -= dt;
      this.countdownLights = Math.min(3, Math.floor((COUNTDOWN_STEP * 3 - this.countdownT) / COUNTDOWN_STEP));
      if (this.countdownLights > prevLights && this.countdownLights < 3) this.sound.countdownBeep(false);
      if (this.countdownT <= 0) {
        this.phase = 'race';
        this.sound.countdownBeep(true);
        this._setBanner('GO!', 1.2);
      }
    } else if (this.phase === 'race') {
      this.accumulator += dt;
      let guard = 0;
      while (this.accumulator >= STEP && guard < 5) {
        this._stepRace(STEP);
        this.accumulator -= STEP;
        guard++;
      }
      if (guard === 5) this.accumulator = 0;
    }

    this._updateCamera(dt);
    drawScene(this.ctx, this, this.camera, this.canvas.width, this.canvas.height);
    this._updateHud();
    this.input.endFrame();
  }

  start() {
    const params = new URLSearchParams(window.location.search);
    if (params.has('shot')) this._applyShot();
    this._show('menu');
    if (this.shotMode) this._show('game');
    requestAnimationFrame((t) => this._tick(t));
    window.__velocityRush = {
      race: this,
      ready: true,
      phase: () => this.phase,
      player: () => this.cars[0],
    };
  }

  _applyShot() {
    const params = new URLSearchParams(window.location.search);
    const shot = params.get('shot') || 'start';
    const seed = Number(params.get('seed') || 1);
    this.seed = 1000 + seed;
    // Each shot shows the track it reads best on: hairpins for the drift,
    // streets for the pack, the oval for the start and the finish.
    const trackIndex = shot === 'corner' ? 2 : shot === 'pack' ? 1 : 0;
    this.menuTrackIndex = trackIndex;
    this._loadTrack(TRACK_DEFS[trackIndex]);
    this._setupRace();
    stageShot(this, shot);
    this.shotMode = shot;
    this.shotTicks = 0;
    this._show('game');
  }

  destroy() {
    this.destroyed = true;
    this.input.destroy();
  }
}
