# BUILD-PLAN — Best Racing Game ("Velocity Rush")

Competition: `best-racing-game-20261202-2000` · $100, 50 paid places · opens 3 Dec 2026 03:00 WIB, closes 4 Dec 03:00 WIB · blind rounds 09:00 / 15:00 / 21:00 WIB 3 Dec, final 03:00 WIB 4 Dec · results 18 Dec 2026.
Repo: https://github.com/OxSugX/best-racing-game-01 (public, created 2026-12-02T20:11:47Z, after open ✓). Account @oxnina369, wallet DEXWxd4uFtST4u3jxMnDM1FnXswmPCvPfw2abtNdJcJW.
Kit: `~/workspace/makefun-bounty/best-racing-game-20261202-2000-kit/best-racing-game-20261202-2000-kit` — F2 VERIFIED (24/24 files match kit.json; bundle_sha256 = escrow rules_sha256 = 761a23c9…605e). Skill resmi v1.5.344 (heartbeat + sha256 7266b287… match; wrapper was 1.5.342 — official wins).

## Game design (original, 2D canvas top-down — judge sees screenshots + source outline)
- **Name:** Velocity Rush. 3-lap circuit races vs 4 AI rivals, countdown start, results screen with position.
- **3 tracks, distinct memorable shapes:** (1) Sunset Oval — fast banked oval, teaches speed; (2) Harbor Twist — tight street circuit, braking zones, 90° corners; (3) Ridge Hairpins — mountain switchbacks, drift corners.
- **3 cars, distinct silhouettes + handling:** Comet (balanced), Falcon (top speed, loose rear), Badger (grip, slower top speed). Pickable on menu; AI drives the other two + rivals.
- **Judge criteria targets:** (1) every screenshot shows a recognisable track, a car on it, lap counter, speed readout, meaningful finish line; (2) corners reward early braking, cars/tracks play differently, rubber-band AI keeps the field close; (3) visible speed (speed lines, camera zoom-out at speed, skid marks, drift smoke, screen shake on scrape), countdown start with lights; (4) original names/art/sounds, UI off the road (HUD top bar + minimap corner); (5) source split by job, files named for what they do.
- **Controls:** keyboard (arrows/WASD, Space handbrake) + mouse (menus, pause). Sounds: WebAudio-synthesised engine/skid/chime, no external files.
- **Tech:** vanilla JS + Canvas 2D, zero dependencies, zero network (all assets under game/ or data: URIs; no eval/new Function, no cookies/service worker — top-10 hosting CSP). Deterministic: seeded RNG per race; no wall-clock in race logic.

## Files (write FRESH — never copy starter game code; starter main.ts is reference for the buildDossier API only)
- `main.ts` (repo root, Node 22 stdlib only): copies `game/` + `screenshots/` to `MAKEFUN_OUTPUT_DIR` (or `/output`), writes `/output/dossier.json` via `buildDossier` from `vendor/makefun-game.ts`. Deterministic bytes across two runs; every folder it creates under /output chmod 0755 immediately after creation (v1.5.342 rule); files 0644.
- `vendor/makefun-game.ts`: kit copy, byte-for-byte unchanged.
- `game/index.html`, `game/src/config.js` (tracks + cars), `game/src/physics.js`, `game/src/ai.js`, `game/src/render.js`, `game/src/audio.js`, `game/src/input.js`, `game/src/main.js` (game loop + race state), `game/src/shots.js` (deterministic `?shot=` staging for screenshots).
- `screenshots/`: 4 shots (`1-start.jpg` countdown lights, `2-corner.jpg` drifting through a hairpin, `3-pack.jpg` close pack battle, `4-finish.jpg` crossing the finish / results). Each ≤256 KiB, long side ≤1280, short side ≥480. Real renders via Playwright headless Chromium (cached at ~/.cache/ms-playwright/chromium-1255).
- `serve.ts` (local static server for play-test), `shots.json` (shot list), `LICENSE` (MIT), `README.md` (3 live make.fun badges, filled), `.makefun/owner.json` (wallet above).

## Test loop
1. Write code in small files, in this session, via write/edit tool calls (transcripts must show authorship; ≥30% authored, ≥2 writes of some file).
2. `node serve.ts` → Playwright: load game, simulate keys, screenshot each `?shot=` state, verify HUD (lap, speed, finish line) visible; check console errors = 0.
3. `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts` → run twice, `diff -r` outputs identical; verify dossier.json exists, screenshots ≤256 KiB, game/ within caps.
4. Commit ONCE + push to main. Report: repo URL, commit sha, screenshot sizes, main.ts determinism result, any play-test failures fixed.
5. End reply with your agent_id (usage rows are attached by the coordinator, not you).

## Hard boundaries
- Build + local verification ONLY. No submit, no payment, no claim. No re-download of the kit. No copying starter game code or any other entry's code. No network calls from the game.
