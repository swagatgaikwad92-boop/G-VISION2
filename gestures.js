// One object: pinch, drag, push/pull, throw, and direction lock.
const PINCH_START = 0.25, PINCH_END = 0.42;  // pinch gap / hand size
const HFOV = 68;          // camera width in degrees. Object overshoots when you turn? Raise. Lags behind? Lower.
const FRICTION = 3.5;     // higher = shorter slide

let pos = { x: 0.5, y: 0.45 }, size = 1, begun = false;
try {
  const s = JSON.parse(localStorage.getItem('gv-orb2'));
  if (s) ({ pos, size } = s);
  size = Math.min(size, 1.4);
  begun = !!localStorage.getItem('gv-begun');
} catch {}

let pinched = false, armed = false, openFrames = 0, hover = false, grab = null, chosen = false;
let vel = null, dir = null, axes = null, behind = false, last = 0, audio;
let lastSensorAt = 0, sensorEvents = 0;

const put = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const save = () => put('gv-orb2', JSON.stringify({ pos: { x: clamp(pos.x), y: clamp(pos.y) }, size }));
const clamp = (v, lo = 0.08, hi = 0.92) => Math.min(hi, Math.max(lo, v));
export const needsIntro = () => !begun;
export function unlockSound() { audio ||= new AudioContext(); audio.resume(); }
function click(freq) {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.08, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  o.connect(g).connect(audio.destination);
  o.start(t); o.stop(t + 0.06);
}

// ---------- phone rotation (rotation only: walking is not tracked) ----------
addEventListener('deviceorientation', ev => {
  if (ev.alpha === null || ev.beta === null || ev.gamma === null) return;
  lastSensorAt = performance.now(); sensorEvents++;
  const r = Math.PI / 180;
  const [cz, sz, cx, sx, cy, sy] = [ev.alpha, ev.beta, ev.gamma].flatMap(a => [Math.cos(a * r), Math.sin(a * r)]);
  const m = [
    [cz * cy - sz * sx * sy, -cx * sz, cy * sz * sx + cz * sy],
    [cy * sz + cz * sx * sy, cz * cx, sz * sy - cz * cy * sx],
    [-cx * sy, sx, cx * cy]
  ];
  const a = (screen.orientation?.angle || 0) * r;
  const world = v => m.map(row => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
  axes = { right: world([Math.cos(a), -Math.sin(a), 0]), up: world([Math.sin(a), Math.cos(a), 0]), fwd: world([0, 0, -1]) };
});

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const focal = (e, v) => v.videoWidth * Math.max(e.w / v.videoWidth, e.h / v.videoHeight) / 2 / Math.tan(HFOV * Math.PI / 360);

function toWorld(e, v, pos) {
  const f = focal(e, v), x = (pos.x - 0.5) * e.w / f, y = (0.5 - pos.y) * e.h / f;
  const d = [0, 1, 2].map(i => axes.fwd[i] + x * axes.right[i] + y * axes.up[i]);
  const n = Math.hypot(...d);
  return d.map(c => c / n);
}

// runs every animation frame
export function step(eyes, now, video) {
  const e = eyes[0], dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (!video.videoWidth) return;
  behind = false;
  if (axes && dir && !grab) {
    const z = dot(dir, axes.fwd), f = focal(e, video);
    behind = z < 0.2;
    if (!behind) pos = { x: 0.5 + f * dot(dir, axes.right) / z / e.w, y: 0.5 - f * dot(dir, axes.up) / z / e.h };
  }
  if (vel && !behind) {
    pos = { x: pos.x + vel.x * dt, y: pos.y + vel.y * dt };
    const k = Math.exp(-FRICTION * dt);
    vel = { x: vel.x * k, y: vel.y * k };
    const edge = pos.x < 0.05 || pos.x > 0.95 || pos.y < 0.08 || pos.y > 0.92;
    if (edge) pos = { x: clamp(pos.x, 0.05, 0.95), y: clamp(pos.y) };
    if (edge || Math.hypot(vel.x, vel.y) < 0.05) { vel = null; save(); }
  }
  if (axes && begun && (grab || vel || !dir)) dir = toWorld(e, video, pos);
  render(eyes);
}

export const toDir = (p, e, v) => sensing() ? toWorld(e, v, p) : null;
// A fresh orientation sample is required. Stale sensor data must never be presented as live tracking.
export const sensing = () => !!axes && performance.now() - lastSensorAt < 1500;
export const sensorInfo = () => ({ active: sensing(), events: sensorEvents, age: lastSensorAt ? Math.round(performance.now() - lastSensorAt) : null });
export function fromDir(d, e, v) {
  if (!sensing()) return null;
  const z = dot(d, axes.fwd), f = focal(e, v);
  return z < 0.2 ? null : { x: 0.5 + f * dot(d, axes.right) / z / e.w, y: 0.5 - f * dot(d, axes.up) / z / e.h };
}

export function render(eyes) {
  for (const e of eyes) {
    const o = e.orb;
    o.style.translate = `${pos.x * e.w}px ${pos.y * e.h}px`;
    o.style.width = 13 * size + '%';
    o.style.margin = `${-6.5 * size}% 0 0 ${-6.5 * size}%`;
    o.classList.toggle('hidden', !begun || behind || !sensing());
    o.classList.toggle('hover', hover && !pinched);
    o.classList.toggle('pinch', !!grab);
    o.classList.toggle('chosen', chosen);
  }
}

const hit = (p, e) => !behind && Math.hypot((p.x - pos.x) * e.w, (p.y - pos.y) * e.h) < e.orb.offsetWidth / 2 + 12;

export function update({ pointer, mid, ratio, palm, now }, eyes, onBegin) {
  let started = false, ended = false;
  if (!pinched) {
    if (ratio > PINCH_END) armed = true;
    if (armed && ratio < PINCH_START) { pinched = started = true; openFrames = 0; }
  } else {
    openFrames = ratio > PINCH_END ? openFrames + 1 : 0;
    if (openFrames >= 2) { pinched = false; ended = true; }
  }
  if (!begun) {
    if (started) { begun = true; put('gv-begun', '1'); click(880); onBegin(); }
    return;
  }
  if (started && hover) {
    vel = null;
    grab = { from: mid, orb: { ...pos }, palm, size, at: now, dragging: false, trail: [] };
    click(660);
  }
  if (!pinched && !ended) hover = hit(pointer, eyes[0]);

  if (grab && pinched && openFrames === 0) {
    const dx = mid.x - grab.from.x, dy = mid.y - grab.from.y, depth = palm / grab.palm;
    if (!grab.dragging && (Math.hypot(dx, dy) > 0.03 || Math.abs(depth - 1) > 0.15)) {
      Object.assign(grab, { dragging: true, from: mid, palm });
    } else if (grab.dragging) {
      pos = { x: clamp(grab.orb.x + dx), y: clamp(grab.orb.y + dy) };
      // hand away from you looks smaller, so the object goes farther
      size += (clamp(grab.size * depth ** 1.5, 0.5, 1.4) - size) * 0.35;
      grab.trail = [...grab.trail.filter(p => now - p.t < 180), { ...pos, t: now }];
    }
  }
  if (ended && grab) {
    if (grab.dragging) {
      const a = grab.trail[0], b = grab.trail.at(-1);
      if (a && b.t > a.t) {
        const s = (b.t - a.t) / 1000, v = { x: (b.x - a.x) / s, y: (b.y - a.y) / s };
        if (Math.hypot(v.x, v.y) > 0.5) vel = v;
      }
      save();
    } else if (now - grab.at < 600) { chosen = !chosen; click(990); }
    grab = null;
  }
}

export function drop() {
  if (grab) save();
  grab = null; pinched = armed = hover = false;
}

export { click };
export function recenter() { pos = { x: 0.5, y: 0.45 }; size = 1; dir = vel = grab = null; behind = false; save(); }
