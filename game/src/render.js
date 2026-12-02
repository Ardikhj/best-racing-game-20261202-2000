// render.js — everything the player sees: the track, the cars, the smoke
// and sparks, the HUD and the menus. The camera follows the player with a
// speed-sensitive zoom; the HUD is drawn on the canvas so it is part of
// every screenshot.

import { drawCar, roundRect } from './car.js';
import { formatTime, formatSpeed, RACE_STATES } from './race.js';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.W = canvas.width;
    this.H = canvas.height;
    this.camX = 0;
    this.camY = 0;
    this.zoom = 0.85;
    this.shake = 0;
    this.skids = []; // {x,y,heading,life}
    this.particles = []; // {x,y,vx,vy,life,maxLife,color,size}
    this.minimap = null;
  }

  addSkid(x, y, heading) {
    this.skids.push({ x, y, heading, life: 1 });
    if (this.skids.length > 900) this.skids.splice(0, this.skids.length - 900);
  }

  addParticle(x, y, vx, vy, color, size, life) {
    this.particles.push({ x, y, vx, vy, color, size, life, maxLife: life });
    if (this.particles.length > 500) this.particles.splice(0, this.particles.length - 500);
  }

  burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      this.addParticle(x, y, Math.cos(a) * s, Math.sin(a) * s, color, 2 + Math.random() * 3, 0.3 + Math.random() * 0.4);
    }
  }

  updateCamera(player, dt) {
    if (!player) return;
    const targetZoom = 0.92 - Math.min(0.22, player.speed / 420 * 0.22);
    this.zoom += (targetZoom - this.zoom) * Math.min(1, dt * 2);
    this.camX += (player.x - this.camX) * Math.min(1, dt * 5);
    this.camY += (player.y - this.camY) * Math.min(1, dt * 5);
  }

  updateParticles(dt) {
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - 2 * dt;
      p.vy *= 1 - 2 * dt;
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const s of this.skids) s.life -= dt * 0.12;
    this.skids = this.skids.filter((s) => s.life > 0);
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 3);
  }

  render(race, ui, time) {
    const ctx = this.ctx;
    const track = race.track;
    ctx.save();
    ctx.clearRect(0, 0, this.W, this.H);

    if (race.state === RACE_STATES.MENU) {
      this.renderMenuBackdrop(race, time);
      this.renderMenu(race, ui);
      ctx.restore();
      return;
    }

    // Camera transform. Paint the whole canvas grass first so no black
    // band shows where the camera looks past the track's bounds.
    ctx.fillStyle = track.grass;
    ctx.fillRect(0, 0, this.W, this.H);
    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * this.shake * 14 : 0;
    const shakeY = this.shake > 0 ? (Math.random() - 0.5) * this.shake * 14 : 0;
    ctx.translate(this.W / 2, this.H / 2);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.camX + shakeX, -this.camY + shakeY);

    this.drawGround(ctx, track);
    this.drawTrack(ctx, track);
    this.drawSkids(ctx);
    this.drawParticles(ctx);
    // Cars, furthest first so overlaps read correctly.
    const ordered = [...race.cars].sort((a, b) => a.y - b.y);
    for (const car of ordered) drawCar(ctx, car, car.number, car.isPlayer);
    ctx.restore();

    this.drawHud(ctx, race, ui);
    if (race.state === RACE_STATES.COUNTDOWN) this.drawCountdown(ctx, race);
    if (race.state === RACE_STATES.FINISHED) this.drawResults(ctx, race, ui);
    if (race.messageTime > 0) this.drawFlash(ctx, race);
  }

  drawGround(ctx, track) {
    const b = track.bounds;
    ctx.fillStyle = track.grass;
    ctx.fillRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
    // Mown grass bands for texture.
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    const band = 140;
    for (let y = Math.floor(b.minY / band) * band; y < b.maxY; y += band * 2) {
      ctx.fillRect(b.minX, y, b.maxX - b.minX, band);
    }
    for (const t of track.decor.trees) {
      ctx.fillStyle = '#2c5a26';
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3a7a33';
      ctx.beginPath();
      ctx.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const s of track.decor.stacks) {
      ctx.fillStyle = '#22242a';
      ctx.beginPath();
      ctx.arc(s.x, s.y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e8e4d8';
      ctx.beginPath();
      ctx.arc(s.x, s.y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22242a';
      ctx.beginPath();
      ctx.arc(s.x, s.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const s of track.decor.stands) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.heading);
      ctx.fillStyle = '#5a5f6e';
      ctx.fillRect(-s.w / 2, -16, s.w, 32);
      ctx.fillStyle = '#7c8296';
      for (let i = 0; i < 5; i++) ctx.fillRect(-s.w / 2 + 8 + i * (s.w - 16) / 5, -12, 6, 24);
      ctx.restore();
    }
  }

  drawTrack(ctx, track) {
    const n = track.length;
    const w = track.width;
    // Asphalt: a wide dark stroke along the centreline.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const s = track.samples[i % n];
      if (i === 0) ctx.moveTo(s.x, s.y);
      else ctx.lineTo(s.x, s.y);
    }
    ctx.strokeStyle = track.surface;
    ctx.lineWidth = w;
    ctx.stroke();
    // Edge lines.
    ctx.strokeStyle = track.edge;
    ctx.lineWidth = 3;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const s = track.samples[i % n];
        const h = track.headingAt(i % n);
        const x = s.x - Math.sin(h) * side * (w / 2 - 4);
        const y = s.y + Math.cos(h) * side * (w / 2 - 4);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Centre dashes.
    ctx.strokeStyle = 'rgba(232,228,216,0.55)';
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 34]);
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const s = track.samples[i % n];
      if (i === 0) ctx.moveTo(s.x, s.y);
      else ctx.lineTo(s.x, s.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    // Kerbs on the outside of the sharpest corners: red/white blocks.
    for (let i = 0; i < n; i += 2) {
      if (Math.abs(track.samples[i].curve) < 0.028) continue;
      const s = track.samples[i];
      const h = track.headingAt(i);
      const side = track.samples[i].curve > 0 ? 1 : -1;
      const kx = s.x - Math.sin(h) * side * (w / 2 + 7);
      const ky = s.y + Math.cos(h) * side * (w / 2 + 7);
      ctx.fillStyle = (Math.floor(i / 2) % 2 === 0) ? '#d33' : '#f4f1e6';
      ctx.save();
      ctx.translate(kx, ky);
      ctx.rotate(h);
      ctx.fillRect(-8, -5, 16, 10);
      ctx.restore();
    }
    // Start / finish line: a chequered band across the road at sample 0.
    const s0 = track.samples[0];
    const h0 = track.headingAt(0);
    ctx.save();
    ctx.translate(s0.x, s0.y);
    ctx.rotate(h0);
    const cell = 9;
    for (let r = -2; r < 2; r++) {
      for (let c = 0; c < Math.floor(w / cell); c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#fff';
        ctx.fillRect(r * cell, -w / 2 + c * cell, cell, cell);
      }
    }
    ctx.restore();
    // "START" painted on the road just past the line.
    ctx.save();
    ctx.translate(s0.x + Math.cos(h0) * 78, s0.y + Math.sin(h0) * 78);
    ctx.rotate(h0);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('START', 0, 0);
    ctx.restore();
  }

  drawSkids(ctx) {
    for (const s of this.skids) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.heading);
      ctx.fillStyle = `rgba(15,15,18,${0.45 * s.life})`;
      ctx.fillRect(-7, -2, 14, 4);
      ctx.restore();
    }
  }

  drawParticles(ctx) {
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawHud(ctx, race, ui) {
    const player = race.player;
    const pos = race.positionOf(player);
    const speed = formatSpeed(player.speed);
    // Top-left: lap + position.
    this.hudPanel(ctx, 16, 14, 210, 86);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`LAP ${Math.min(player.lap, race.track.laps)}/${race.track.laps}`, 30, 48);
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillStyle = pos === 1 ? '#ffcf3d' : '#e8e4d8';
    ctx.fillText(`P${pos} / ${race.cars.length}`, 30, 82);
    // Top-right: speed.
    this.hudPanel(ctx, this.W - 226, 14, 210, 86);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${speed}`, this.W - 66, 52);
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillStyle = '#b9b4a6';
    ctx.fillText('km/h', this.W - 30, 52);
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillStyle = '#e8e4d8';
    ctx.fillText(formatTime(race.raceTime), this.W - 30, 82);
    // Bottom-left: lap times.
    this.hudPanel(ctx, 16, this.H - 96, 250, 82);
    ctx.font = '15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#b9b4a6';
    ctx.fillText('LAST LAP', 30, this.H - 68);
    ctx.fillText('BEST LAP', 30, this.H - 40);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(formatTime(race.lastLap), 130, this.H - 68);
    ctx.fillText(formatTime(race.bestLap), 130, this.H - 40);
    // Bottom-right: minimap.
    this.drawMinimap(ctx, race, this.W - 196, this.H - 176, 180, 160);
    // Off-track warning.
    if (player.offTrack && race.state === RACE_STATES.RACING) {
      ctx.fillStyle = 'rgba(214,51,51,0.9)';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('OFF TRACK — SLOWING', this.W / 2, 128);
    }
    // Track name, small, under the lap panel.
    ctx.fillStyle = 'rgba(232,228,216,0.85)';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(race.track.name.toUpperCase(), 30, 122);
  }

  hudPanel(ctx, x, y, w, h) {
    ctx.fillStyle = 'rgba(12,14,20,0.62)';
    roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  drawMinimap(ctx, race, x, y, w, h) {
    const track = race.track;
    const b = track.bounds;
    const scale = Math.min(w / (b.maxX - b.minX), h / (b.maxY - b.minY));
    const ox = x + (w - (b.maxX - b.minX) * scale) / 2;
    const oy = y + (h - (b.maxY - b.minY) * scale) / 2;
    this.hudPanel(ctx, x - 8, y - 8, w + 16, h + 16);
    const px = (wx) => ox + (wx - b.minX) * scale;
    const py = (wy) => oy + (wy - b.minY) * scale;
    ctx.beginPath();
    for (let i = 0; i <= track.length; i++) {
      const s = track.samples[i % track.length];
      if (i === 0) ctx.moveTo(px(s.x), py(s.y));
      else ctx.lineTo(px(s.x), py(s.y));
    }
    ctx.strokeStyle = 'rgba(232,228,216,0.9)';
    ctx.lineWidth = 4;
    ctx.stroke();
    for (const car of race.cars) {
      ctx.fillStyle = car.isPlayer ? '#ffcf3d' : car.model.color;
      ctx.beginPath();
      ctx.arc(px(car.x), py(car.y), car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  drawCountdown(ctx, race) {
    const lights = race.lightsOn;
    const cx = this.W / 2;
    const cy = 190;
    ctx.fillStyle = 'rgba(12,14,20,0.72)';
    roundRect(ctx, cx - 130, cy - 42, 260, 84, 12);
    ctx.fill();
    for (let i = 0; i < 3; i++) {
      const lx = cx - 80 + i * 80;
      ctx.beginPath();
      ctx.arc(lx, cy, 26, 0, Math.PI * 2);
      ctx.fillStyle = i < lights ? '#ff2e2e' : '#3a1d1d';
      ctx.fill();
      if (i < lights) {
        ctx.fillStyle = 'rgba(255,46,46,0.35)';
        ctx.beginPath();
        ctx.arc(lx, cy, 34, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('LIGHTS OUT — GO ON GREEN', cx, cy + 70);
  }

  drawFlash(ctx, race) {
    ctx.fillStyle = '#ffcf3d';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.globalAlpha = Math.min(1, race.messageTime);
    ctx.fillText(race.message, this.W / 2, 220);
    ctx.globalAlpha = 1;
  }

  drawResults(ctx, race, ui) {
    ctx.fillStyle = 'rgba(8,10,16,0.78)';
    ctx.fillRect(0, 0, this.W, this.H);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 46px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const pos = race.results.findIndex((r) => r.car.isPlayer) + 1;
    const title = pos === 1 ? 'YOU WIN — SUNSET RIDGE CHAMPION' : `RACE OVER — YOU FINISHED P${pos}`;
    ctx.fillText(title, this.W / 2, 92);
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillStyle = '#e8e4d8';
    ctx.fillText(`${race.track.name}  ·  ${race.track.laps} laps  ·  Best lap ${formatTime(race.bestLap)}`, this.W / 2, 128);
    // Results table.
    const x0 = this.W / 2 - 300;
    let y = 180;
    ctx.textAlign = 'left';
    race.results.forEach((r, i) => {
      const isPlayer = r.car.isPlayer;
      if (isPlayer) {
        ctx.fillStyle = 'rgba(255,207,61,0.16)';
        roundRect(ctx, x0 - 12, y - 26, 624, 40, 8);
        ctx.fill();
      }
      ctx.fillStyle = isPlayer ? '#ffcf3d' : '#ffffff';
      ctx.font = 'bold 22px system-ui, sans-serif';
      ctx.fillText(`P${i + 1}`, x0, y);
      ctx.fillStyle = r.car.model.color;
      ctx.fillRect(x0 + 56, y - 18, 22, 22);
      ctx.fillStyle = '#ffffff';
      ctx.font = '20px system-ui, sans-serif';
      ctx.fillText(isPlayer ? `${r.car.model.name}  (YOU)` : r.car.model.name, x0 + 92, y);
      ctx.textAlign = 'right';
      ctx.fillText(formatTime(r.time), x0 + 600, y);
      ctx.textAlign = 'left';
      y += 42;
    });
    // Buttons.
    ui.button(ctx, 'RACE AGAIN  (Enter)', this.W / 2 - 150, y + 18, 300, 52, 'again');
    ctx.fillStyle = 'rgba(232,228,216,0.8)';
    ctx.font = '16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Arrows / WASD to drive · Space to handbrake · R to respawn', this.W / 2, y + 108);
  }

  renderMenuBackdrop(race, time) {
    const ctx = this.ctx;
    const track = race.track;
    // Fit the whole track on screen, slowly panning.
    const b = track.bounds;
    const scale = Math.min(this.W / (b.maxX - b.minX), (this.H - 40) / (b.maxY - b.minY)) * 0.96;
    const cx = (b.minX + b.maxX) / 2 + Math.sin(time * 0.05) * 40;
    const cy = (b.minY + b.maxY) / 2;
    ctx.save();
    ctx.translate(this.W / 2, this.H / 2);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);
    this.drawGround(ctx, track);
    this.drawTrack(ctx, track);
    // A few cars parked on the grid for life.
    const demoCars = race.cars.slice(0, 3);
    for (const car of demoCars) drawCar(ctx, car, car.number, false);
    ctx.restore();
    ctx.fillStyle = 'rgba(8,10,16,0.55)';
    ctx.fillRect(0, 0, this.W, this.H);
  }

  renderMenu(race, ui) {
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffcf3d';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.fillText('SUNSET RIDGE', this.W / 2, 108);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText('G R A N D   P R I X', this.W / 2, 148);
    ctx.fillStyle = '#e8e4d8';
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText('Three circuits. Six cars. Three laps. One champion.', this.W / 2, 180);

    // Track picker.
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.fillText('CHOOSE YOUR CIRCUIT', this.W / 2, 232);
    const tw = 300;
    const gap = 18;
    const totalW = tw * 3 + gap * 2;
    let x = (this.W - totalW) / 2;
    race.trackChoices.forEach((t, i) => {
      const selected = race.trackIndex === i;
      ui.card(ctx, x, 246, tw, 108, selected, t.name, t.tagline, `TRACK ${i + 1}`);
      ui.register('track', i, x, 246, tw, 108);
      x += tw + gap;
    });

    // Car picker.
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.fillText('CHOOSE YOUR CAR', this.W / 2, 402);
    x = (this.W - totalW) / 2;
    ui.carChoices.forEach((c, i) => {
      const selected = race.playerModelIndex === i;
      ui.card(ctx, x, 416, tw, 108, selected, c.name, c.blurb, `TOP ${Math.round(c.topSpeed * 0.55)} KM/H`);
      ui.register('car', i, x, 416, tw, 108);
      x += tw + gap;
    });

    ui.button(ctx, 'START RACE  (Enter)', this.W / 2 - 160, 552, 320, 58, 'start');
    ctx.fillStyle = 'rgba(232,228,216,0.85)';
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText('Drive: Arrow keys or WASD · Handbrake: Space · Mouse: hold to accelerate, steer with the pointer', this.W / 2, 648);
    ctx.fillText('A free original game — no sign-in, no downloads, no network.', this.W / 2, 674);
  }
}
