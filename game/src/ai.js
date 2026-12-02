// ai.js — rival drivers. Each one chases a point on the racing line ahead
// of it, brakes for the corner it is about to meet, and holds its own
// lateral line so the field spreads out instead of queueing. A little
// rubber-banding keeps the race close for a whole race without ever
// handing anyone a win.

export class RivalDriver {
  constructor(car, skill, laneOffset, aggression) {
    this.car = car;
    this.skill = skill; // 0.90 .. 1.00, multiplies target speed
    this.lane = laneOffset; // preferred lateral offset from the centreline
    this.aggression = aggression;
    this.targetSpeed = 0;
    this.stuckTimer = 0;
    this.lastProgress = 0;
  }

  // Decide throttle / brake / steer for this tick.
  decide(track, cars, dt) {
    const car = this.car;
    const m = car.model;
    // Off the road, the only job is getting back on it: aim at a point
    // just ahead on the centreline so the car turns hard for the road
    // instead of chasing a distant point past a wall.
    const offTrack = car.offTrack;
    const lookAhead = offTrack ? 6 : 14 + Math.floor(car.speed / 22);
    const aimIndex = (car.nearest + lookAhead) % track.length;
    const aim = track.pointAt(aimIndex);
    const aimHeading = track.headingAt(aimIndex);

    // Aim slightly off the centreline: each driver owns a lane.
    const lane = offTrack ? 0 : this.lane;
    const ax = aim.x - Math.sin(aimHeading) * lane;
    const ay = aim.y + Math.cos(aimHeading) * lane;

    // Steering: turn toward the aim point.
    const dx = ax - car.x;
    const dy = ay - car.y;
    const want = Math.atan2(dy, dx);
    let steerErr = want - car.heading;
    while (steerErr > Math.PI) steerErr -= Math.PI * 2;
    while (steerErr < -Math.PI) steerErr += Math.PI * 2;
    let steer = Math.max(-1, Math.min(1, steerErr * 2.4));
    if (offTrack) {
      // Full-lock recovery: point the nose at the road itself.
      steer = Math.max(-1, Math.min(1, steerErr * 4));
    }

    // Target speed: the corner ahead sets it, the straight lets it run.
    // `curve` is the turn angle over about 190 units of road, so a gentle
    // sweeper reads ~0.2 and a hairpin reads over 1.0. The window reaches
    // well past the braking distance so the car is slow BEFORE the corner,
    // not in it.
    const corner = track.cornerAhead(car.nearest, lookAhead + 40);
    let cornerSpeed = m.topSpeed;
    if (corner > 0.9) cornerSpeed = 150;
    else if (corner > 0.55) cornerSpeed = 195;
    else if (corner > 0.35) cornerSpeed = 245;
    else if (corner > 0.22) cornerSpeed = 295;
    this.targetSpeed = cornerSpeed * this.skill;
    if (offTrack) this.targetSpeed = Math.min(this.targetSpeed, 200);

    // Lift off when a car is right in front, instead of ramming it.
    let carAhead = null;
    let carAheadDist = Infinity;
    for (const other of cars) {
      if (other === car) continue;
      const d = Math.hypot(other.x - car.x, other.y - car.y);
      if (d < carAheadDist) { carAheadDist = d; carAhead = other; }
    }
    if (carAhead && carAheadDist < 70) {
      // Is it actually in front of us?
      const fx = Math.cos(car.heading);
      const fy = Math.sin(car.heading);
      const dot = (carAhead.x - car.x) * fx + (carAhead.y - car.y) * fy;
      if (dot > 0) {
        const aheadSpeed = carAhead.speed;
        if (aheadSpeed < car.speed) this.targetSpeed = Math.min(this.targetSpeed, aheadSpeed * 0.92);
        // Swerve gently around a much slower car.
        if (carAheadDist < 46) {
          const side = (carAhead.y - car.y) * Math.cos(car.heading) - (carAhead.x - car.x) * Math.sin(car.heading);
          const dodge = side > 0 ? -0.55 : 0.55;
          return {
            throttle: car.speed < this.targetSpeed ? 1 : 0.15,
            brake: 0,
            steer: Math.max(-1, Math.min(1, steer + dodge)),
            handbrake: false,
          };
        }
      }
    }

    // Rubber-band: a straggler gets a nudge, a runaway leader gets reined in.
    // Both are small; the skill gap still decides the race.
    const rubber = this.rubberBand ?? 1;
    const fwd = car.forwardSpeed();
    let throttle = 0;
    let brake = 0;
    if (fwd < this.targetSpeed * rubber) throttle = 1;
    else if (fwd > this.targetSpeed * rubber + 25) brake = 0.85;

    // Stuck detection: if we barely moved, reverse out for a moment.
    if (car.speed < 12) this.stuckTimer += dt;
    else this.stuckTimer = 0;
    if (this.stuckTimer > 1.2) {
      this.stuckTimer = 0;
      return { throttle: 0, brake: 1, steer: -steer, handbrake: false, reverse: true };
    }

    return { throttle, brake, steer, handbrake: false };
  }
}

// An autopilot for the player's car, used by the demo/attract mode and by
// the screenshot harness. Same brain, full skill, no rubber-band.
export function autopilotInput(car, track, cars) {
  const driver = car._autopilot || (car._autopilot = new RivalDriver(car, 0.97, 0, 0.5));
  return driver.decide(track, cars, 1 / 60);
}
