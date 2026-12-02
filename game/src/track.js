// track.js — closed-loop circuits built from Catmull-Rom splines.
// A Track owns its sampled centreline, curvature profile, start line and
// the decorations that make each circuit recognisable at a glance.
// All three circuits are original shapes drawn for this game.

export class Track {
  constructor(def) {
    this.name = def.name;
    this.tagline = def.tagline;
    this.laps = 3;
    this.width = def.width;
    this.surface = def.surface;
    this.edge = def.edge;
    this.grass = def.grass;
    this.samples = buildCentreline(def.points, def.closed !== false);
    this.length = this.samples.length;
    this.totalLength = 0;
    for (let i = 0; i < this.length; i++) {
      const next = this.samples[(i + 1) % this.length];
      this.samples[i].seg = distance(this.samples[i], next);
      this.totalLength += this.samples[i].seg;
    }
    // Curvature at each sample, smoothed over a small window so the AI and
    // the kerb painter see corners, not sampling noise.
    for (let i = 0; i < this.length; i++) {
      const a = this.samples[(i - 6 + this.length) % this.length];
      const b = this.samples[(i + 6) % this.length];
      const turn = angleDelta(Math.atan2(b.y - this.samples[i].y, b.x - this.samples[i].x),
        Math.atan2(this.samples[i].y - a.y, this.samples[i].x - a.x));
      this.samples[i].curve = turn;
    }
    this.bounds = computeBounds(this.samples, this.width);
    this.decor = scatterDecor(this);
    this.startIndex = 0;
  }

  // Position + heading of the centreline at sample index i.
  pointAt(i) {
    const s = this.samples[((i % this.length) + this.length) % this.length];
    return s;
  }

  // Heading (radians) of the centreline at sample i.
  headingAt(i) {
    const a = this.pointAt(i - 2);
    const b = this.pointAt(i + 2);
    return Math.atan2(b.y - a.y, b.x - a.x);
  }

  // Fast nearest-sample search around a hint index (cars move continuously,
  // so the nearest sample is always near the last one found).
  nearestIndex(x, y, hint) {
    let best = hint;
    let bestDist = Infinity;
    for (let d = -24; d <= 24; d++) {
      const i = ((hint + d) % this.length + this.length) % this.length;
      const s = this.samples[i];
      const dd = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
      if (dd < bestDist) { bestDist = dd; best = i; }
    }
    // If the car is far off the hinted window (a respawn, a big shunt),
    // fall back to a coarse full scan.
    if (bestDist > (this.width * 3) * (this.width * 3)) {
      for (let i = 0; i < this.length; i += 4) {
        const s = this.samples[i];
        const dd = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
        if (dd < bestDist) { bestDist = dd; best = i; }
      }
    }
    return { index: best, dist: Math.sqrt(bestDist) };
  }

  // Signed lateral offset from the centreline at sample i (positive = left).
  lateralOffset(x, y, i) {
    const s = this.samples[i];
    const h = this.headingAt(i);
    const dx = x - s.x;
    const dy = y - s.y;
    return -dx * Math.sin(h) + dy * Math.cos(h);
  }

  // The corner severity a car will meet `ahead` samples from index i:
  // the largest absolute curvature in that window.
  cornerAhead(i, ahead) {
    let worst = 0;
    for (let k = 0; k < ahead; k++) {
      const c = Math.abs(this.samples[(i + k) % this.length].curve);
      if (c > worst) worst = c;
    }
    return worst;
  }

  // Grid slot for car `slot` (0 = pole): two columns behind the start line.
  gridSlot(slot) {
    const row = Math.floor(slot / 2);
    const side = slot % 2 === 0 ? -1 : 1;
    const i = this.startIndex - (row + 1) * 14;
    const s = this.pointAt(i);
    const h = this.headingAt(i);
    const lat = side * this.width * 0.22;
    return {
      x: s.x - Math.sin(h) * lat,
      y: s.y + Math.cos(h) * lat,
      heading: h,
      index: ((i % this.length) + this.length) % this.length,
    };
  }
}

function distance(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function angleDelta(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

function buildCentreline(points, closed) {
  const raw = [];
  const n = points.length;
  const stepsPerSegment = 14;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let s = 0; s < stepsPerSegment; s++) {
      raw.push(catmullRom(p0, p1, p2, p3, s / stepsPerSegment));
    }
  }
  // Resample to roughly even spacing so speed and lap math stay honest.
  const spaced = [];
  let acc = 0;
  let target = 0;
  const step = 16;
  for (let i = 0; i < raw.length; i++) {
    const next = raw[(i + 1) % raw.length];
    const d = distance(raw[i], next);
    acc += d;
    while (acc >= target + step) {
      const t = (target + step - (acc - d)) / d;
      spaced.push({
        x: raw[i].x + (next.x - raw[i].x) * t,
        y: raw[i].y + (next.y - raw[i].y) * t,
      });
      target += step;
    }
  }
  if (spaced.length < 50) return raw;
  return spaced;
}

function computeBounds(samples, width) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of samples) {
    if (s.x < minX) minX = s.x;
    if (s.y < minY) minY = s.y;
    if (s.x > maxX) maxX = s.x;
    if (s.y > maxY) maxY = s.y;
  }
  const m = width * 2 + 160;
  return { minX: minX - m, minY: minY - m, maxX: maxX + m, maxY: maxY + m };
}

// Deterministic decoration: seeded so the track looks the same every run.
function scatterDecor(track) {
  let seed = 1234567 + track.name.length * 7919;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const trees = [];
  const stands = [];
  const stacks = [];
  for (let i = 0; i < track.length; i += 9) {
    const s = track.samples[i];
    const h = track.headingAt(i);
    const side = rnd() > 0.5 ? 1 : -1;
    const off = track.width * 0.5 + 60 + rnd() * 320;
    const x = s.x - Math.sin(h) * side * off;
    const y = s.y + Math.cos(h) * side * off;
    const r = rnd();
    if (r < 0.55) trees.push({ x, y, r: 10 + rnd() * 14 });
    else if (r < 0.7) stacks.push({ x, y });
    else if (r < 0.78) stands.push({ x, y, heading: h + Math.PI / 2, w: 120 + rnd() * 60 });
  }
  return { trees, stands, stacks };
}

// ---------------------------------------------------------------------------
// The three circuits. Coordinates are in world units; the start/finish line
// sits at sample 0, on the longest straight of each track.
// ---------------------------------------------------------------------------

export const TRACKS = [
  new Track({
    name: 'Ember Ridge Loop',
    tagline: 'Flowing S-curves and one late-braking hairpin',
    width: 96,
    surface: '#3d3d46',
    edge: '#e8e4d8',
    grass: '#4a7c3a',
    points: [
      { x: 0, y: -620 }, { x: 420, y: -600 }, { x: 760, y: -480 },
      { x: 900, y: -220 }, { x: 820, y: 60 }, { x: 560, y: 180 },
      { x: 640, y: 420 }, { x: 420, y: 620 }, { x: 60, y: 640 },
      { x: -320, y: 520 }, { x: -520, y: 300 }, { x: -420, y: 40 },
      { x: -700, y: -180 }, { x: -640, y: -460 }, { x: -320, y: -580 },
    ],
  }),
  new Track({
    name: 'Harbor Hairpins',
    tagline: 'Two hairpins, a tunnel of walls, no room to breathe',
    width: 88,
    surface: '#41414e',
    edge: '#e8e4d8',
    grass: '#3f6d4f',
    points: [
      { x: -100, y: -560 }, { x: 300, y: -540 }, { x: 620, y: -420 },
      { x: 700, y: -140 }, { x: 480, y: 40 }, { x: 520, y: 300 },
      { x: 300, y: 480 }, { x: -40, y: 420 }, { x: -180, y: 180 },
      { x: -480, y: 260 }, { x: -700, y: 80 }, { x: -620, y: -240 },
      { x: -420, y: -420 },
    ],
  }),
  new Track({
    name: 'Canyon Switchbacks',
    tagline: 'A flat-out straight, then stairs of switchbacks',
    width: 92,
    surface: '#3a3a40',
    edge: '#e8e4d8',
    grass: '#7a6a42',
    points: [
      { x: -700, y: -300 }, { x: -200, y: -320 }, { x: 300, y: -300 },
      { x: 700, y: -280 }, { x: 860, y: -60 }, { x: 700, y: 160 },
      { x: 420, y: 120 }, { x: 300, y: 340 }, { x: 520, y: 520 },
      { x: 180, y: 620 }, { x: -160, y: 480 }, { x: -120, y: 220 },
      { x: -460, y: 180 }, { x: -780, y: 40 },
    ],
  }),
];
