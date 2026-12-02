// race.js — the race itself: grid, countdown lights, laps, timing and
// positions. A lap only counts when the car has genuinely covered the
// circuit (progress gates), so cutting a corner cannot fake a lap.

import { Car, CAR_MODELS, RIVAL_MODELS } from './car.js';
import { RivalDriver } from './ai.js';

export const RACE_STATES = {
  MENU: 'menu',
  COUNTDOWN: 'countdown',
  RACING: 'racing',
  FINISHED: 'finished',
};

const LAP_GATES = [0.25, 0.5, 0.75]; // fractions of the circuit to pass

export class Race {
  constructor(track, playerModelIndex) {
    this.track = track;
    this.state = RACE_STATES.MENU;
    this.stateTime = 0;
    this.raceTime = 0;
    this.countdown = 0; // seconds remaining on the lights
    this.cars = [];
    this.drivers = [];
    this.playerIndex = 0;
    this.playerModelIndex = playerModelIndex;
    this.results = [];
    this.lapTimes = [];
    this.bestLap = null;
    this.lastLap = null;
    this.lapStartTime = 0;
    this.message = '';
    this.messageTime = 0;
    this.player = null;
    this.buildGrid();
  }

  buildGrid() {
    const track = this.track;
    this.cars = [];
    this.drivers = [];
    const playerModel = CAR_MODELS[this.playerModelIndex];
    // Player starts last (P6) so the race is a fight forward.
    const order = [];
    for (let i = 0; i < 5; i++) order.push({ model: RIVAL_MODELS[i], isPlayer: false });
    order.push({ model: playerModel, isPlayer: true });
    // Shuffle the rivals' grid order a little for variety.
    const rivals = order.slice(0, 5);
    for (let i = rivals.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rivals[i], rivals[j]] = [rivals[j], rivals[i]];
    }
    const grid = [...rivals, order[5]];
    grid.forEach((entry, slot) => {
      const pos = track.gridSlot(slot);
      const car = new Car(entry.model, pos.x, pos.y, pos.heading, pos.index);
      car.slot = slot;
      car.number = slot + 1;
      car.isPlayer = entry.isPlayer;
      car.lap = 1;
      car.progress = 0;
      car.gatesPassed = new Set();
      car.totalProgress = 0;
      car.lastLapTime = 0;
      if (entry.isPlayer) {
        this.player = car;
        this.playerIndex = this.cars.length;
      } else {
        const skills = [0.93, 0.95, 0.96, 0.98, 0.94];
        const lanes = [-22, 18, -8, 24, 0];
        this.drivers.push(new RivalDriver(car, skills[this.drivers.length], lanes[this.drivers.length], 0.5));
      }
      this.cars.push(car);
    });
  }

  startCountdown() {
    this.state = RACE_STATES.COUNTDOWN;
    this.stateTime = 0;
    this.countdown = 3.6;
    this.raceTime = 0;
    this.lapStartTime = 0;
    this.lapTimes = [];
    this.bestLap = null;
    this.lastLap = null;
    this.results = [];
    this.resultsStamped = false;
    for (const car of this.cars) {
      car.finished = false;
      car.finishTime = 0;
      car.lap = 1;
      car.totalProgress = 0;
      car.gatesPassed = new Set();
      car.vx = 0; car.vy = 0; car.speed = 0;
    }
  }

  get lightsOn() {
    // 3 red lights, one per second, then green at zero.
    if (this.state !== RACE_STATES.COUNTDOWN) return 0;
    return Math.min(3, Math.max(0, Math.ceil(this.countdown)));
  }

  get go() {
    return this.state === RACE_STATES.RACING;
  }

  // Advance one tick. `playerInput` is the player's drive intent (or null
  // while the race is not running). Returns per-car event bags.
  update(dt, playerInput) {
    this.stateTime += dt;
    if (this.state === RACE_STATES.COUNTDOWN) {
      this.countdown -= dt;
      if (this.countdown <= 0) {
        this.state = RACE_STATES.RACING;
        this.stateTime = 0;
        this.raceTime = 0;
      }
      return [];
    }
    if (this.state !== RACE_STATES.RACING) return [];
    this.raceTime += dt;

    // Rubber-band, computed from the gap to the leader, before driving.
    const leader = this.leaderCar();
    for (const d of this.drivers) {
      const gap = leader.totalProgress - d.car.totalProgress;
      d.rubberBand = gap > 900 ? 1.06 : gap < -900 ? 0.96 : 1.0;
    }

    const events = [];
    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      if (car.finished) continue;
      const prevNearest = car.nearest; // step() moves it; lap math needs the before
      let input;
      if (car.isPlayer) {
        input = playerInput || { throttle: 0, brake: 0, steer: 0, handbrake: false };
      } else {
        const driver = this.drivers.find((d) => d.car === car);
        input = driver.decide(this.track, this.cars, dt);
        if (input.reverse) {
          input = { throttle: 0, brake: 1, steer: input.steer, handbrake: false };
        }
      }
      const ev = car.step(input, dt, this.track);
      events.push({ car, ...ev });
      this.updateProgress(car, prevNearest);
      // Anti-stuck: a car that makes no progress for 6 seconds while
      // crawling gets put back on the centreline instead of grinding a wall.
      if (car.totalProgress - (car.lastMark || 0) > 30) {
        car.lastMark = car.totalProgress;
        car.stallTime = 0;
      } else if (car.speed < 20) {
        car.stallTime = (car.stallTime || 0) + dt;
        if (car.stallTime > 6) {
          car.respawn(this.track);
          car.stallTime = 0;
          car.lastMark = car.totalProgress;
        }
      } else {
        car.stallTime = 0;
      }
      if (car.lap > this.track.laps && !car.finished) {
        car.finished = true;
        car.finishTime = this.raceTime;
        this.results.push({ car, time: this.raceTime });
        if (car.isPlayer) {
          this.state = RACE_STATES.FINISHED;
          this.stateTime = 0;
          this.messageTime = 0; // no flash text over the results table
        }
      }
    }
    // Once the player finishes, the race is over for the table: rank
    // everyone by progress and stamp the results.
    if (this.state === RACE_STATES.FINISHED && !this.resultsStamped) {
      this.resultsStamped = true;
      const ranked = [...this.cars].sort((a, b) => rankKey(b) - rankKey(a));
      for (const car of ranked) {
        if (!car.finished) {
          car.finished = true;
          car.finishTime = this.raceTime + (ranked.indexOf(car) + 1) * 0.8;
          this.results.push({ car, time: car.finishTime, behind: true });
        }
      }
      this.results.sort((a, b) => a.time - b.time);
    }
    if (this.messageTime > 0) this.messageTime -= dt;
    return events;
  }

  // Progress along the circuit, lap gates, and lap timing. `prevNearest`
  // is the car's nearest sample before this tick's step.
  updateProgress(car, prevNearest) {
    const track = this.track;
    // Monotonic progress: how far the nearest sample moved forward.
    let delta = car.nearest - prevNearest;
    if (delta > track.length / 2) delta -= track.length;
    if (delta < -track.length / 2) delta += track.length;
    // Only count forward motion; spinning backwards does not add progress.
    if (delta > 0 && delta < 40) {
      car.totalProgress += delta * 16; // samples are ~16 units apart
      car.progress = (car.progress + delta) % track.length;
    }
    const frac = ((car.progress / track.length) + 1) % 1;
    for (const gate of LAP_GATES) {
      if (frac >= gate) car.gatesPassed.add(gate);
    }
    // Crossed the line with every gate passed: a real lap.
    if (car.progress < 30 && car.gatesPassed.size === LAP_GATES.length && car.totalProgress > track.totalLength * 0.6) {
      car.gatesPassed.clear();
      car.progress = 0;
      const lapTime = this.raceTime - this.lapStartTime;
      if (car.isPlayer) {
        this.lastLap = lapTime;
        this.lapTimes.push(lapTime);
        if (!this.bestLap || lapTime < this.bestLap) this.bestLap = lapTime;
        this.lapStartTime = this.raceTime;
        this.flash(car.lap >= this.track.laps ? 'FINAL LAP' : `LAP ${car.lap + 1}`);
      }
      car.lap += 1;
    }
  }

  flash(text) {
    this.message = text;
    this.messageTime = 2.2;
  }

  leaderCar() {
    return [...this.cars].sort((a, b) => rankKey(b) - rankKey(a))[0];
  }

  positionOf(car) {
    const ranked = [...this.cars].sort((a, b) => rankKey(b) - rankKey(a));
    return ranked.indexOf(car) + 1;
  }

  gapToLeader(car) {
    const leader = this.leaderCar();
    if (leader === car) return 0;
    return (leader.totalProgress - car.totalProgress) / 16;
  }
}

function rankKey(car) {
  // Finished cars first (by finish time), then by lap, then by progress.
  if (car.finished) return 1e9 - car.finishTime;
  return car.lap * 1e6 + car.totalProgress;
}

export function formatTime(seconds) {
  if (seconds == null || !isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export function formatSpeed(unitsPerSecond) {
  // World units map to km/h at ~0.55 so the speedo reads like a real car.
  return Math.round(Math.abs(unitsPerSecond) * 0.55);
}
