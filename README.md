# Sunset Ridge Grand Prix

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/Ardikhj/best-racing-game-20261202-2000/rank.svg)](https://make.fun/c/best-racing-game-20261202-2000/leaderboard)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/Ardikhj/best-racing-game-20261202-2000/reward.svg)](https://make.fun/c/best-racing-game-20261202-2000)

An original top-down arcade racing game, built from scratch for the
[make.fun "Make the best racing game" bounty](https://make.fun/c/best-racing-game-20261202-2000).
No libraries, no network, no build step — plain canvas, vanilla JavaScript,
and sounds synthesised live with WebAudio.

## The game

- **Three original circuits** — Ember Ridge Loop (flowing S-curves + hairpin),
  Harbor Hairpins (two hairpins, no room to breathe), Canyon Switchbacks
  (flat-out straight, then stairs of switchbacks).
- **Three cars that play differently** — Vela Comet (balanced), Kestrel GT
  (fast, loose tail), Badger Works (slow on the straight, glued in corners).
- **A real race** — 3-lap grand prix against five AI rivals with their own
  skill, racing lines and rubber-banding; countdown lights, lap counter,
  speed readout, position, lap times, minimap, and a results table.
- **Feel** — drift with smoke and skid marks, wall scrapes with sparks and
  screen shake, grass that drags you down, speed-sensitive camera zoom.
- **Controls** — Arrow keys / WASD to drive, Space handbrake, R respawn,
  M mute. Mouse works too: hold to accelerate, steer with the pointer.

## Play it

```sh
node serve.ts
# open http://localhost:8080
```

## Hand it in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22, stdlib only) copies `game/` and `screenshots/` to the
output directory and writes `dossier.json` with the vendored make.fun
library in `vendor/makefun-game.ts`.

## Layout

- `game/index.html` — the page; `game/style.css` — page chrome
- `game/src/track.js` — spline circuits, curvature, grid slots
- `game/src/car.js` — arcade physics and the car models
- `game/src/ai.js` — rival drivers and the autopilot
- `game/src/race.js` — countdown, laps, timing, positions
- `game/src/render.js` — track, cars, particles, HUD, menus
- `game/src/audio.js` — synthesised engine, skid and fanfare sounds
- `game/src/input.js` — keyboard + mouse
- `game/src/ui.js` — clickable menu cards and buttons
- `game/src/main.js` — bootstrap, fixed-step loop, screenshot hooks
- `screenshots/` — real renders of the game's own code
- `main.ts`, `serve.ts`, `LICENSE` (MIT)
