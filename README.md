# best-racing-game-01

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/OxSugX/best-racing-game-01/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/OxSugX/best-racing-game-01/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

**Velocity Rush** — an original 2D top-down circuit racer. Three laps against four rivals on three hand-designed tracks: Sunset Oval (fast), Harbor Twist (tight streets), Ridge Hairpins (mountain switchbacks). Three cars with genuinely different handling: Comet (balanced), Falcon (top speed, loose rear), Badger (grip, slower straight). Countdown lights, lap counter, speed readout, positions, best laps, minimap, drift smoke, skid marks, rubber-band AI that keeps the field close, and fully synthesised WebAudio sound — no audio files, no network, no dependencies.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

Play with keyboard (arrows/WASD, Space handbrake, P pause, R restart, M mute) or mouse (menus). Pick a track and a car, hit START RACE, brake early for the corners.

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22, stdlib only) copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with the vendored make.fun library. Deterministic: two runs write identical bytes.

## Layout

- `game/index.html` — page, HUD and menus
- `game/src/config.js` — tracks, cars, seeded RNG, spline builder
- `game/src/physics.js` — arcade car physics, lap/progress tracking
- `game/src/ai.js` — rival drivers + rubber-banding
- `game/src/render.js` — canvas world, cars, minimap
- `game/src/audio.js` — synthesised engine, skid, beeps
- `game/src/input.js` — keyboard + mouse
- `game/src/main.js` — race state machine, game loop, HUD
- `game/src/shots.js` — deterministic `?shot=` staging for screenshots
- `screenshots/` — four real renders of the game (start, hairpin drift, pack battle, finish)

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
