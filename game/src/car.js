// car.js — arcade car physics and the three car models.
// One Car holds position, heading and velocity; step() moves it one tick
// against a Track, handling grip, drift, grass and wall scrapes.
// The models differ in silhouette and in how they drive, not just colour.

export const CAR_MODELS = [
  {
    id: 'comet',
    name: 'Vela Comet',
    blurb: 'Balanced — quick everywhere, forgiving in the corners',
    color: '#ffcf3d',
    dark: '#c79a12',
    topSpeed: 335,
    accel: 235,
    brake: 420,
    grip: 5.2,
    steer: 2.55,
    length: 46,
    width: 24,
    nose: 'rounded',
    spoiler: true,
  },
  {
    id: 'kestrel',
    name: 'Kestrel GT',
    blurb: 'Flat-out fast, loose tail — brake early, trust the draft',
    color: '#e8443a',
    dark: '#a3241d',
    topSpeed: 375,
    accel: 205,
    brake: 380,
    grip: 4.1,
    steer: 2.85,
    length: 52,
    width: 22,
    nose: 'pointed',
    spoiler: true,
  },
  {
    id: 'badger',
    name: 'Badger Works',
    blurb: 'A brick with grip — slow on the straight, glued in corners',
    color: '#3f9e58',
    dark: '#26703c',
    topSpeed: 305,
    accel: 265,
    brake: 470,
    grip: 6.4,
    steer: 2.3,
    length: 42,
    width: 26,
    nose: 'flat',
    spoiler: false,
  },
];

// Rival liveries: same physics family, their own silhouettes, colours and
// driving characters — each one needs the full stat block the physics
// step reads, or its velocity goes NaN.
export const RIVAL_MODELS = [
  { name: 'Mira Solano', color: '#4aa3ff', dark: '#2266bb', length: 48, width: 23, nose: 'rounded', spoiler: true, topSpeed: 330, accel: 225, brake: 410, grip: 5.0, steer: 2.5 },
  { name: 'Pip Anders', color: '#ff7ad9', dark: '#b33d92', length: 44, width: 25, nose: 'flat', spoiler: false, topSpeed: 315, accel: 250, brake: 450, grip: 5.8, steer: 2.4 },
  { name: 'Juno Park', color: '#8a5cff', dark: '#5a2ec2', length: 50, width: 22, nose: 'pointed', spoiler: true, topSpeed: 360, accel: 210, brake: 390, grip: 4.4, steer: 2.7 },
  { name: 'Rook Tanaka', color: '#ff8c2e', dark: '#b25a10', length: 46, width: 24, nose: 'rounded', spoiler: true, topSpeed: 340, accel: 230, brake: 420, grip: 5.1, steer: 2.55 },
  { name: 'Astra Lind', color: '#2ed3c6', dark: '#178a80', length: 47, width: 23, nose: 'pointed', spoiler: false, topSpeed: 325, accel: 240, brake: 430, grip: 5.4, steer: 2.45 },
];

const WORLD_MAX_SPEED = 420;

export class Car {
  constructor(model, x, y, heading, index) {
    this.model = model;
    this.x = x;
    this.y = y;
    this.heading = heading;
    this.vx = 0;
    this.vy = 0;
    this.speed = 0;
    this.nearest = index;
    this.offTrack = false;
    this.drifting = false;
    this.scraping = false;
    this.slipAngle = 0;
    this.steerVisual = 0;
    this.distance = 0;
    this.finished = false;
    this.finishTime = 0;
  }

  forwardSpeed() {
    return this.vx * Math.cos(this.heading) + this.vy * Math.sin(this.heading);
  }

  lateralSpeed() {
    return -this.vx * Math.sin(this.heading) + this.vy * Math.cos(this.heading);
  }

  // inputs: { throttle 0..1, brake 0..1, steer -1..1, handbrake bool }
  // dt in seconds. Returns an event bag the race layer turns into
  // particles, sound and shake.
  step(input, dt, track) {
    const events = { skid: false, scrape: false, grass: false };
    const m = this.model;
    const fwd = this.forwardSpeed();
    const lat = this.lateralSpeed();

    // Steering bites harder at low speed, less at the top end.
    const steerAuthority = m.steer * Math.min(1, Math.abs(fwd) / 60 + 0.35) * (fwd < 0 ? -1 : 1);
    this.heading += input.steer * steerAuthority * dt * (1 - Math.min(0.45, Math.abs(fwd) / WORLD_MAX_SPEED * 0.6));
    this.steerVisual += (input.steer - this.steerVisual) * Math.min(1, dt * 10);

    // Rebuild velocity from the new heading, keeping the split between
    // forward motion and sideways slide.
    let f = fwd;
    let l = lat;

    // Longitudinal forces.
    if (input.throttle > 0 && f < m.topSpeed) f += m.accel * input.throttle * dt * (1 - f / (m.topSpeed * 1.25));
    if (input.brake > 0) {
      f -= m.brake * input.brake * dt * Math.sign(f || 1);
      if (Math.abs(f) < 8 && input.brake > 0.5) f -= 60 * dt; // creep into reverse
      if (f < -90) f = -90;
    }
    // Rolling drag and air drag.
    f -= f * 0.22 * dt + Math.sign(f) * f * f * 0.00012 * dt;

    // Lateral grip: the tyres eat sideways slide, unless the driver is
    // drifting (hard steer at speed, or handbrake), when the car slides
    // and leaves marks.
    const hardSteer = Math.abs(input.steer) > 0.75 && Math.abs(f) > 170;
    this.drifting = hardSteer || input.handbrake;
    const grip = this.drifting ? m.grip * 0.32 : m.grip;
    l -= l * grip * dt;
    this.slipAngle = Math.atan2(l, Math.abs(f) + 1);
    if (this.drifting && Math.abs(f) > 120) events.skid = true;

    this.vx = Math.cos(this.heading) * f - Math.sin(this.heading) * l;
    this.vy = Math.sin(this.heading) * f + Math.cos(this.heading) * l;

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.speed = Math.hypot(this.vx, this.vy);
    this.distance += Math.abs(f) * dt;

    // Where are we relative to the track?
    const near = track.nearestIndex(this.x, this.y, this.nearest);
    this.nearest = near.index;
    const latOff = track.lateralOffset(this.x, this.y, this.nearest);
    const halfW = track.width / 2;
    this.offTrack = Math.abs(latOff) > halfW;
    if (this.offTrack) {
      // Grass and gravel: heavy drag, weak grip, dust.
      this.vx *= 1 - 1.4 * dt;
      this.vy *= 1 - 1.4 * dt;
      this.speed = Math.hypot(this.vx, this.vy);
      if (this.speed > 60) events.grass = true;
    }
    // Wall: the track edge is a hard wall with a scrape, not a void.
    const carHalf = Math.max(m.length, m.width) / 2 + 4;
    if (Math.abs(latOff) > halfW + carHalf - 6) {
      const h = track.headingAt(this.nearest);
      const nx = -Math.sin(h) * Math.sign(latOff);
      const ny = Math.cos(h) * Math.sign(latOff);
      // Push back inside and kill the into-wall velocity.
      const push = Math.abs(latOff) - (halfW + carHalf - 6);
      this.x -= nx * push;
      this.y -= ny * push;
      const intoWall = this.vx * nx + this.vy * ny;
      if (intoWall > 0) {
        this.vx -= nx * intoWall * 1.4;
        this.vy -= ny * intoWall * 1.4;
        this.vx *= 0.82;
        this.vy *= 0.82;
      }
      this.scraping = this.speed > 80;
      if (this.scraping) events.scrape = true;
    } else {
      this.scraping = false;
    }
    return events;
  }

  // Teleport back onto the centreline (after a bad shunt, or a reset key).
  respawn(track) {
    const s = track.pointAt(this.nearest);
    const h = track.headingAt(this.nearest);
    this.x = s.x;
    this.y = s.y;
    this.heading = h;
    this.vx = 0;
    this.vy = 0;
    this.speed = 0;
  }
}

// Draw one car, top-down, facing +x before rotation. The silhouette is
// the model: nose shape, body length, spoiler, number roundel.
export function drawCar(ctx, car, number, isPlayer) {
  const m = car.model;
  const L = m.length;
  const W = m.width;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.heading);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  roundRect(ctx, -L / 2 + 3, -W / 2 + 3, L, W, 8);
  ctx.fill();
  // Body.
  ctx.fillStyle = m.color;
  ctx.strokeStyle = m.dark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (m.nose === 'pointed') {
    ctx.moveTo(L / 2 + 4, 0);
    ctx.lineTo(L / 2 - 8, -W / 2 + 2);
    ctx.lineTo(-L / 2 + 4, -W / 2);
    ctx.lineTo(-L / 2, -W / 2 + 6);
    ctx.lineTo(-L / 2, W / 2 - 6);
    ctx.lineTo(-L / 2 + 4, W / 2);
    ctx.lineTo(L / 2 - 8, W / 2 - 2);
    ctx.closePath();
  } else if (m.nose === 'flat') {
    roundRect(ctx, -L / 2, -W / 2, L, W, 5);
  } else {
    roundRect(ctx, -L / 2, -W / 2, L, W, 11);
  }
  ctx.fill();
  ctx.stroke();
  // Nose stripe.
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillRect(L / 2 - 12, -W / 2 + 5, 8, W - 10);
  // Cockpit / windscreen.
  ctx.fillStyle = '#1b2436';
  ctx.beginPath();
  ctx.ellipse(-L * 0.05, 0, L * 0.16, W * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
  // Spoiler.
  if (m.spoiler) {
    ctx.fillStyle = m.dark;
    ctx.fillRect(-L / 2 - 3, -W / 2 - 1, 7, W + 2);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(-L / 2 - 3, -W / 2 - 1, 7, 3);
  }
  // Wheels: front pair steers visually.
  ctx.fillStyle = '#141414';
  const wy = W / 2 + 1;
  const wxF = L * 0.28;
  const wxR = -L * 0.28;
  wheel(ctx, wxF, -wy, car.steerVisual * 0.35);
  wheel(ctx, wxF, wy, car.steerVisual * 0.35);
  wheel(ctx, wxR, -wy, 0);
  wheel(ctx, wxR, wy, 0);
  // Number roundel on the roof.
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-L * 0.05, 0, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#111111';
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(number), -L * 0.05, 0.5);
  if (isPlayer) {
    // A thin gold ring so the player's car is findable in a crowd.
    ctx.strokeStyle = 'rgba(255,207,61,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, L / 2 + 7, W / 2 + 7, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function wheel(ctx, x, y, steer) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(steer);
  ctx.fillRect(-6, -3.5, 12, 7);
  ctx.restore();
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
