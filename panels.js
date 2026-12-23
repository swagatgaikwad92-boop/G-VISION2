// Draws panels and the hand wheel into canvases, which become textures on 3D surfaces.
import { PANELS, wheelSpots } from './layout.js';
import { art, state } from './paint.js';
import * as apps from './apps.js';
import { APPS } from './webapps.js';
const ICONS = {
  YouTube: ['▶', '#ff5d5d'], Wiki: ['📖', '#f4f4f4'], Maps: ['🗺️', '#7fdc8c'], Weather: ['⛅', '#7cc8ff'], Radio: ['📻', '#ffb347'], Photos: ['🖼️', '#ff8fc7'],
  Paint: ['🎨', '#c9a6ff'], More: ['⋯', '#dfe4ee'], Notes: ['📝', '#ffe066'], Calc: ['🧮', '#8fe3dc'], Clock: ['🕒', '#b8ccff'], Recenter: ['🎯', '#ffc2a1'],
  Settings: ['⚙️', '#d5dae6'], Exit: ['🚪', '#ff9a9a'], Back: ['↩', '#dfe4ee'], 'One / two eyes': ['👓', '#b8ccff'], Smaller: ['➖', '#dfe4ee'],
  Bigger: ['➕', '#dfe4ee'], Closer: ['⇥⇤', '#dfe4ee'], Apart: ['⇤⇥', '#dfe4ee'], 'Hand lines': ['🖐️', '#ffe3c2']
};

function box(c, a, fill, radius = 16) { c.beginPath(); c.roundRect(a.x, a.y, a.w, a.h, radius); c.fillStyle = fill; c.fill(); }
function text(c, t, x, y, size = 28, colour = '#fff', align = 'center') { c.font = `${size}px system-ui, sans-serif`; c.fillStyle = colour; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(t, x, y); }

export function drawPanel(canvas, kind, hover) {
  const p = PANELS[kind], c = canvas.getContext('2d');
  canvas.width = p.w; canvas.height = p.h;
  box(c, { x: 2, y: 2, w: p.w - 4, h: p.card - 4 }, 'rgba(30,36,52,.82)', 36);
  c.lineWidth = 3; c.strokeStyle = 'rgba(255,255,255,.55)'; c.stroke();
  const app = APPS[kind];
  if (app) app.draw(c, hover);
  else apps.draw(c, kind, (t, x, y, size, align) => text(c, t, x, y, size, '#fff', align));
  for (const a of p.regions) {
    if (a.pill) { // white grab bar, like a phone's
      box(c, { x: a.x + 20, y: a.y + 14, w: a.w - 40, h: hover === 'bar' ? 20 : 15 }, '#fff', 10);
      continue;
    }
    if (a.quiet && a.k !== 'video') continue; // drawn by the app itself
    const hot = hover === a.k, cx = a.x + a.w / 2, cy = a.y + a.h / 2;
    if (a.k === 'art') { box(c, a, '#e9edf3', 18); c.drawImage(art, a.x, a.y, a.w, a.h); }
    else if (a.k === 'video') {
      box(c, a, '#05070c', 6);
      const words = state.message || 'Video is loading';
      c.save(); c.beginPath(); c.rect(a.x, a.y, a.w, a.h); c.clip(); text(c, words, cx, cy, words.length > 46 ? 20 : 26, '#aab'); c.restore();
    } else {
      const colour = a.k[0] === '#';
      box(c, a, a.k === 'close' ? '#ff5f57' : colour ? a.k : hot ? 'rgba(255,255,255,.45)' : 'rgba(255,255,255,.18)', 14);
      const on = state.erasing ? a.k === 'Erase' : a.k === state.colour;
      if (on || +a.k === state.width || (hot && colour)) { c.lineWidth = 5; c.strokeStyle = '#fff'; c.stroke(); }
      const label = { bar: '☰ ' + p.title, close: '✕', grip: '◢', 3: 'Thin', 8: 'Mid', 22: 'Thick' }[a.k] ?? a.label ?? (colour ? '' : a.k);
      if (label) text(c, label, cx, cy, a.k === 'grip' ? 24 : a.k === 'smaller' || a.k === 'bigger' ? 40 : 28);
    }
  }
}

export function drawWheel(canvas, page, hover) {
  const S = 512, c = canvas.getContext('2d');
  canvas.width = canvas.height = S;
  const spots = wheelSpots(page);
  spots.forEach((w, i) => {
    const [icon, colour] = ICONS[w.name], r = w.r * S * (hover === i ? 0.98 : 0.82);
    c.beginPath(); c.arc(w.u * S, w.v * S, r, 0, 7);
    c.fillStyle = colour; c.fill();
    c.lineWidth = hover === i ? 7 : 3; c.strokeStyle = '#fff'; c.stroke();
    text(c, icon, w.u * S, w.v * S + 3, r * 0.95, '#1c2333');
  });
  // the middle closes the ring; it shows the name of what you point at
  const name = spots[hover]?.name;
  c.beginPath();
  if (name) c.roundRect(150, 226, 212, 60, 30); else c.arc(256, 256, 40, 0, 7);
  c.fillStyle = 'rgba(20,24,36,.85)'; c.fill();
  text(c, name || '✕', 256, 258, name ? (name.length > 9 ? 25 : 32) : 40);
}

export function drawOrb(canvas, hot, chosen) {
  const c = canvas.getContext('2d');
  canvas.width = canvas.height = 256;
  c.beginPath(); c.arc(128, 128, hot ? 124 : 112, 0, 7);
  c.fillStyle = chosen ? 'rgba(77,184,255,.75)' : 'rgba(255,255,255,.35)'; c.fill();
  c.lineWidth = 5; c.strokeStyle = 'rgba(255,255,255,.8)'; c.stroke();
  text(c, 'Drag me', 128, 128, 40);
}
