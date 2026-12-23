// Draws panels and the hand wheel into canvases, which become textures on 3D surfaces.
import { PANELS, wheelSpots } from './layout.js';
import { art, state } from './paint.js';
import * as apps from './apps.js';
const PASTEL = ['#ffc9d2', '#c9e7ff', '#d4f5d0', '#e6d7ff', '#ffe3c2', '#fff3b8', '#c8f1ee', '#e4e8ee'];

function box(c, a, fill, radius = 16) { c.beginPath(); c.roundRect(a.x, a.y, a.w, a.h, radius); c.fillStyle = fill; c.fill(); }
function text(c, t, x, y, size = 28, colour = '#fff', align = 'center') { c.font = `${size}px system-ui, sans-serif`; c.fillStyle = colour; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(t, x, y); }

export function drawPanel(canvas, kind, hover) {
  const p = PANELS[kind], c = canvas.getContext('2d');
  canvas.width = p.w; canvas.height = p.h;
  box(c, { x: 2, y: 2, w: p.w - 4, h: p.card - 4 }, 'rgba(30,36,52,.82)', 36);
  c.lineWidth = 3; c.strokeStyle = 'rgba(255,255,255,.55)'; c.stroke();
  apps.draw(c, kind, (t, x, y, size, align) => text(c, t, x, y, size, '#fff', align));
  for (const a of p.regions) {
    if (a.pill) { // white grab bar, like a phone's
      box(c, { x: a.x + 20, y: a.y + 14, w: a.w - 40, h: hover === 'bar' ? 20 : 15 }, '#fff', 10);
      continue;
    }
    const hot = hover === a.k, cx = a.x + a.w / 2, cy = a.y + a.h / 2;
    if (a.k === 'art') { box(c, a, '#e9edf3', 18); c.drawImage(art, a.x, a.y, a.w, a.h); }
    else if (a.k === 'video') {
      box(c, a, '#05070c', 6);
      const words = state.message || 'Video is paused or loading';
      c.save(); c.beginPath(); c.rect(a.x, a.y, a.w, a.h); c.clip(); text(c, words, cx, cy, words.length > 46 ? 20 : 26, '#aab'); c.restore();
    } else {
      const colour = a.k[0] === '#';
      box(c, a, a.k === 'close' ? '#ff5f57' : colour ? a.k : hot ? 'rgba(255,255,255,.45)' : 'rgba(255,255,255,.18)', 14);
      const on = state.erasing ? a.k === 'Erase' : a.k === state.colour;
      if (on || +a.k === state.width || (hot && colour)) { c.lineWidth = 5; c.strokeStyle = '#fff'; c.stroke(); }
      const label = { bar: '☰ ' + p.title, close: '✕', grip: '◢', play: 'Play / Pause', 3: 'Thin', 8: 'Mid', 22: 'Thick' }[a.k] ?? a.label ?? (colour ? '' : a.k);
      if (label) text(c, label, cx, cy, a.k === 'grip' ? 24 : 28);
    }
  }
}

export function drawWheel(canvas, page, hover, pressed) {
  const S = 512, c = canvas.getContext('2d');
  canvas.width = canvas.height = S;
  wheelSpots(page).forEach((w, i) => {
    c.beginPath(); c.arc(w.u * S, w.v * S, w.r * S * (hover === i ? 0.98 : 0.86), 0, 7);
    c.fillStyle = PASTEL[i] + (hover === i ? 'ff' : 'e0'); c.fill();
    const lines = w.name === 'One / two eyes' ? ['One / two', 'eyes'] : [w.name];
    lines.forEach((l, j) => text(c, l, w.u * S, w.v * S + (j - (lines.length - 1) / 2) * 30, 29, '#1c2333'));
  });
}

export function drawOrb(canvas, hot, chosen) {
  const c = canvas.getContext('2d');
  canvas.width = canvas.height = 256;
  c.beginPath(); c.arc(128, 128, hot ? 124 : 112, 0, 7);
  c.fillStyle = chosen ? 'rgba(77,184,255,.75)' : 'rgba(255,255,255,.35)'; c.fill();
  c.lineWidth = 5; c.strokeStyle = 'rgba(255,255,255,.8)'; c.stroke();
  text(c, 'Drag me', 128, 128, 40);
}
