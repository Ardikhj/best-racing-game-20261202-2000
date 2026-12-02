// main.js — bootstrap and game loop for Sunset Ridge Grand Prix.
// Wires the track, race, renderer, input and sound together, runs the
// fixed-step simulation, and hosts the two headless hooks the maker uses
// to prove the game works: ?shot=… renders a staged frame for a
// screenshot, and ?selftest=1 runs a full race without a human and
// reports the result in the DOM.

import { TRACKS } from './track.js';
import { CAR_MODELS } from './car.js';
import { Race, RACE_STATES, formatSpeed } from './race.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { SoundEngine } from './audio.js';
import { Ui } from './ui.js';
import { autopilotInput } from './ai.js';

const canvas = document.getElementById('game');
const params = new URLSearchParams(window.location.search);
const shotMode = params.get('shot');
const selfTest = params.get('selftest') === '1';

const input = new Input(canvas);
const sound = new SoundEngine();
const ui = new Ui();
const renderer = new Renderer(canvas);

let trackIndex = 0;
let playerModelIndex = 0;
let race = new Race(TRACKS[trackIndex], playerModelIndex);
race.trackChoices = TRACKS;
race.trackIndex = trackIndex;
race.playerModelIndex = playerModelIndex;

let lastTime = performance.now();
let accumulator = 0;
const STEP = 1 / 60;
let lastLights = 0;
let demoMode = false; // attract mode: the game drives itself on the menu

input.onKey = (code) => {
  sound.unlock();
  if (race.state === RACE_STATES.MENU) {
    if (code === 'Enter') startRace();
    if (code === 'ArrowLeft' || code === 'KeyA') cycleTrack(-1);
    if (code === 'ArrowRight' || code === 'KeyD') cycleTrack(1);
  } else if (race.state === RACE_STATES.FINISHED) {
    if (code === 'Enter') backToMenu();
  }
  if (code === 'KeyR' && race.state === RACE_STATES.RACING) {
    race.player.respawn(race.track);
  }
  if (code === 'KeyM') sound.enabled = !sound.enabled;
};

function cycleTrack(dir) {
  trackIndex = (trackIndex + dir + TRACKS.length) % TRACKS.length;
  race = new Race(TRACKS[trackIndex], playerModelIndex);
  race.trackChoices = TRACKS;
  race.trackIndex = trackIndex;
  race.playerModelIndex = playerModelIndex;
}

function cycleCar(dir) {
  playerModelIndex = (playerModelIndex + dir + CAR_MODELS.length) % CAR_MODELS.length;
  race.playerModelIndex = playerModelIndex;
}

function startRace() {
  sound.unlock();
  race.startCountdown();
  lastLights = 3;
  sound.countdownBeep(1);
}

function backToMenu() {
  race = new Race(TRACKS[trackIndex], playerModelIndex);
  race.trackChoices = TRACKS;
  race.trackIndex = trackIndex;
  race.playerModelIndex = playerModelIndex;
}

// One simulation tick: drive the cars, collect feedback effects.
function tick(dt) {
  let playerInput = null;
  if (race.state === RACE_STATES.RACING) {
    playerInput = demoMode || shotMode === 'race' || shotMode === 'finish'
      ? autopilotInput(race.player, race.track, race.cars)
      : input.driveIntent(race.player, canvas);
  }
  const events = race.update(dt, playerInput);
  for (const ev of events) {
    if (!ev.car) continue;
    const car = ev.car;
    if (ev.skid) {
      const bx = car.x - Math.cos(car.heading) * car.model.length * 0.4;
      const by = car.y - Math.sin(car.heading) * car.model.length * 0.4;
      renderer.addSkid(bx, by, car.heading);
      renderer.addParticle(bx, by, 0, 0, 'rgba(220,220,225,0.5)', 5, 0.6);
    }
    if (ev.grass) {
      renderer.addParticle(car.x, car.y, 0, 0, 'rgba(150,130,80,0.6)', 4, 0.5);
    }
    if (ev.scrape) {
      const side = car.x - race.track.pointAt(car.nearest).x;
      renderer.burst(car.x, car.y, '#ffcf3d', 3, 90);
      if (car.isPlayer) renderer.shake = Math.min(1, renderer.shake + 0.35);
    }
  }
  // Countdown beeps on each light.
  if (race.state === RACE_STATES.COUNTDOWN) {
    const lights = race.lightsOn;
    if (lights < lastLights && lights > 0) sound.countdownBeep(1);
    lastLights = lights;
  }
  if (race.state === RACE_STATES.RACING && race.raceTime === 0) {
    sound.countdownBeep(0); // green light
  }
  // Sound follows the player's speed and slides.
  const p = race.player;
  sound.update(
    Math.min(1, p.speed / 380),
    p.drifting && p.speed > 120,
    p.scraping,
    race.state === RACE_STATES.RACING,
  );
  renderer.updateCamera(p, dt);
  renderer.updateParticles(dt);
}

function frame(now) {
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  accumulator += dt;
  let guard = 0;
  while (accumulator >= STEP && guard < 5) {
    tick(STEP);
    accumulator -= STEP;
    guard++;
  }
  // Menu clicks.
  const click = input.takeClick();
  if (click) {
    sound.unlock();
    const hit = ui.hitAt(click.x, click.y);
    if (hit) {
      if (hit.kind === 'track') {
        trackIndex = hit.index;
        race = new Race(TRACKS[trackIndex], playerModelIndex);
        race.trackChoices = TRACKS;
        race.trackIndex = trackIndex;
        race.playerModelIndex = playerModelIndex;
      } else if (hit.kind === 'car') {
        playerModelIndex = hit.index;
        race.playerModelIndex = playerModelIndex;
      } else if (hit.kind === 'button' && hit.index === 'start') {
        startRace();
      } else if (hit.kind === 'button' && hit.index === 'again') {
        backToMenu();
      }
    }
  }
  // Keyboard car cycling on the menu.
  if (race.state === RACE_STATES.MENU) {
    if (input.keys.has('KeyQ')) { cycleCar(-1); input.keys.delete('KeyQ'); }
    if (input.keys.has('KeyE')) { cycleCar(1); input.keys.delete('KeyE'); }
  }
  ui.clearHits();
  renderer.render(race, ui, now / 1000);
  if (!shotMode && !selfTest) requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------
// Headless hooks (?shot= / ?selftest=): stage a frame, then draw it once.
// The screenshot tool captures the page after load, so a single staged
// render is enough. These paths never run during normal play.
// ---------------------------------------------------------------------------

function stageShot(kind) {
  if (kind === 'menu') {
    demoMode = true;
    renderer.camX = race.player.x;
    renderer.camY = race.player.y;
    renderer.render(race, ui, 4);
    return;
  }
  if (kind === 'grid') {
    startRace();
    // Hold the lights at two reds for the shot.
    race.countdown = 2.4;
    renderer.camX = race.player.x;
    renderer.camY = race.player.y;
    renderer.render(race, ui, 1);
    return;
  }
  if (kind === 'race' || kind === 'finish') {
    startRace();
    race.countdown = 0;
    race.state = RACE_STATES.RACING;
    race.stateTime = 0;
    // Fast-forward the race so the shot catches real mid-race action:
    // 32 seconds of wheel-to-wheel racing for 'race', and for 'finish'
    // keep going until the player crosses the line on the final lap.
    let steps = 0;
    const maxSteps = kind === 'race' ? 32 * 60 : 60 * 60 * 6;
    while (steps < maxSteps && race.state === RACE_STATES.RACING) {
      const savedDemo = demoMode;
      demoMode = true;
      tick(STEP);
      demoMode = savedDemo;
      steps++;
      if (kind === 'finish' && race.player.lap > race.track.laps) break;
    }
    renderer.camX = race.player.x;
    renderer.camY = race.player.y;
    renderer.render(race, ui, steps / 60);
    return;
  }
}

function runSelfTest() {
  const lines = [];
  const fail = (msg) => lines.push(`FAIL ${msg}`);
  try {
    // Fresh race on each track, autopilot everywhere, 240 simulated seconds.
    for (let t = 0; t < TRACKS.length; t++) {
      const r = new Race(TRACKS[t], t % CAR_MODELS.length);
      r.startCountdown();
      r.countdown = 0;
      r.state = RACE_STATES.RACING;
      let steps = 0;
      let nanSeen = false;
      while (steps < 240 * 60 && r.state === RACE_STATES.RACING) {
        const evs = r.update(STEP, autopilotInput(r.player, r.track, r.cars));
        for (const c of r.cars) {
          if (!isFinite(c.x) || !isFinite(c.y) || !isFinite(c.speed)) nanSeen = true;
        }
        steps++;
      }
      const finished = r.cars.filter((c) => c.finished).length;
      const playerPos = r.results.findIndex((x) => x.car.isPlayer) + 1;
      lines.push(`TRACK ${TRACKS[t].name}: state=${r.state} steps=${steps} finished=${finished}/6 player=P${playerPos} bestLap=${r.bestLap ? r.bestLap.toFixed(2) : 'none'}`);
      if (nanSeen) fail(`NaN in car state on ${TRACKS[t].name}`);
      if (r.state !== RACE_STATES.FINISHED) fail(`race did not finish on ${TRACKS[t].name}`);
      if (finished < 6) fail(`only ${finished}/6 cars finished on ${TRACKS[t].name}`);
      if (!r.bestLap) fail(`no lap timed on ${TRACKS[t].name}`);
    }
    // Spot-check the physics helpers.
    const probe = new Race(TRACKS[0], 0);
    const s0 = probe.track.pointAt(0);
    const near = probe.track.nearestIndex(s0.x, s0.y, 0);
    if (near.index !== 0 || near.dist > 1) fail('nearestIndex wrong at start line');
    if (formatSpeed(200) <= 0) fail('speed formatting broken');
    lines.push(lines.some((l) => l.startsWith('FAIL')) ? 'SELFTEST FAIL' : 'SELFTEST OK');
  } catch (err) {
    lines.push(`FAIL exception: ${err.message}`);
    lines.push('SELFTEST FAIL');
  }
  const div = document.createElement('div');
  div.id = 'selftest';
  div.textContent = lines.join(' | ');
  document.body.appendChild(div);
  document.title = lines[lines.length - 1];
}

if (selfTest) {
  runSelfTest();
} else if (shotMode) {
  stageShot(shotMode);
  // Keep one rAF alive so the canvas is presented before the capture.
  requestAnimationFrame(() => renderer.render(race, ui, 5));
} else {
  requestAnimationFrame(frame);
}
