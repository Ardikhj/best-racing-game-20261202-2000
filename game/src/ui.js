// ui.js — clickable menu widgets drawn on the canvas: cards and buttons.
// Hit areas are registered during render and tested against the last click.

import { roundRect } from './car.js';
import { CAR_MODELS } from './car.js';

export class Ui {
  constructor() {
    this.hits = []; // {kind, index, x, y, w, h}
    this.carChoices = CAR_MODELS;
  }

  register(kind, index, x, y, w, h) {
    this.hits.push({ kind, index, x, y, w, h });
  }

  clearHits() {
    this.hits = [];
  }

  hitAt(px, py) {
    for (const h of this.hits) {
      if (px >= h.x && px <= h.x + h.w && py >= h.y && py <= h.y + h.h) return h;
    }
    return null;
  }

  card(ctx, x, y, w, h, selected, title, blurb, tag) {
    ctx.fillStyle = selected ? 'rgba(255,207,61,0.18)' : 'rgba(12,14,20,0.66)';
    roundRect(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffcf3d' : 'rgba(255,255,255,0.22)';
    ctx.lineWidth = selected ? 3 : 1;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffcf3d';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText(tag, x + w / 2, y + 24);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText(title, x + w / 2, y + 52);
    ctx.fillStyle = '#cfcab9';
    ctx.font = '14px system-ui, sans-serif';
    wrapText(ctx, blurb, x + w / 2, y + 74, w - 28, 18);
  }

  button(ctx, label, x, y, w, h, kind) {
    ctx.fillStyle = '#ffcf3d';
    roundRect(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.fillStyle = '#1a1a12';
    ctx.font = 'bold 21px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + h / 2 + 1);
    ctx.textBaseline = 'alphabetic';
    this.register('button', kind, x, y, w, h);
  }
}

function wrapText(ctx, text, cx, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let ly = y;
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, cx, ly);
      line = word;
      ly += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, cx, ly);
}
