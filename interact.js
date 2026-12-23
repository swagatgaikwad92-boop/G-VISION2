// The world: which objects exist, where they are, and what the hand is doing to them.
// Rule: an object's world transform changes only through a deliberate action
// (place, bring here, drag, resize, throw). Camera movement alone never writes to it.
import * as S from './spatial.js';
import { PANELS, regionAt, wheelSpots, MENUS, APP_KINDS } from './layout.js';
import * as apps from './apps.js';
import { press, remember, stroke, state } from './paint.js';
import { APPS } from './webapps.js';

const PINCH_START = 0.25, PINCH_END = 0.42, DRAG_START = 0.025;
export const DWELL_MS = 1200;
const NO_DWELL = ['bar', 'grip', 'art', 'video', 'map', 'orb', 'Exit'];
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function createWorld({ click = () => {}, act = () => {}, onBegin = () => {} } = {}) {
  const items = new Map();
  // hand-attached: follows the hand while tracked, otherwise stays where it was in the room
  const wheel = { kind: 'wheel', attach: 'hand', open: false, pos: [0, 0, 0], q: [0, 0, 0, 1], w: 0.2, h: 0.2, page: 'main', uv: { x: 0.5, y: 0.5 }, hover: null };
  let pinched = false, armed = false, release = 0, action = null, hover = null;
  let tracked = false, bunchSince = 0, lastBunch = 0, latched = false, progress = 0, pressed = null, pressedAt = 0;

  // point and hold still to click
  const dwell = { id: null, since: 0, progress: 0, block: null };
  function hold(id, at, now) {
    if (dwell.block && Math.hypot(at.x - dwell.block.x, at.y - dwell.block.y) > 0.035) dwell.block = null;
    if (id !== dwell.id) Object.assign(dwell, { id, since: now });
    dwell.progress = id && !dwell.block ? Math.min(1, (now - dwell.since) / DWELL_MS) : 0;
    if (!id || dwell.block) dwell.since = now;
    if (dwell.progress < 1) return false;
    dwell.block = { ...at }; dwell.progress = 0; // move away before the next click
    return true;
  }
  const unhold = () => Object.assign(dwell, { id: null, progress: 0 });
  const setSize = (o, metres) => { o.w = metres; o.h = metres * PANELS[o.kind].h / PANELS[o.kind].w; };

  // put an object on an arc in front of the user
  function place(o, cam, angle = 0, distance = 1.2) {
    const f = S.heading(cam), c = Math.cos(angle), s = Math.sin(angle), eye = S.position(cam);
    o.pos = S.add(eye, [(f[0] * c - f[2] * s) * distance, 0, (f[0] * s + f[2] * c) * distance]);
    o.q = S.facing(o.pos, eye);
    o.dirty = true; // needs a new anchor
  }

  function open(kind, cam) {
    let o = items.get(kind);
    if (o?.open) { o.open = false; o.dirty = true; if (action?.o === o) action = null; APPS[kind]?.closed(); return o; }
    if (!cam) return null;
    if (!o) { o = { kind, attach: 'world' }; setSize(o, PANELS[kind].metres); items.set(kind, o); }
    o.open = true;
    APPS[kind]?.opened?.();
    // first free spot: straight ahead, then either side
    const eye = S.position(cam), f = S.heading(cam);
    const taken = a => [...items.values()].some(p => p !== o && p.open && p.kind !== 'orb' &&
      S.dot(S.norm(S.sub([p.pos[0], eye[1], p.pos[2]], eye)), [f[0] * Math.cos(a) - f[2] * Math.sin(a), 0, f[0] * Math.sin(a) + f[2] * Math.cos(a)]) > Math.cos(0.35));
    place(o, cam, [0, 0.7, -0.7, 1.4, -1.4, 2.1].find(a => !taken(a)) ?? 0);
    return o;
  }

  function bring(cam) {
    if (!cam) return;
    const live = [...items.values()].filter(o => o.open);
    const panels = live.filter(o => o.kind !== 'orb');
    panels.forEach((o, i) => place(o, cam, (i - (panels.length - 1) / 2) * 0.7));
    live.filter(o => o.kind === 'orb').forEach(o => { place(o, cam, 0, 0.9); o.pos[1] -= 0.25; o.vel = null; });
    action = null;
  }

  function makeOrb(cam) {
    const o = { kind: 'orb', attach: 'world', open: true, w: 0.13, h: 0.13, chosen: false, pos: [0, 0, 0], q: [0, 0, 0, 1] };
    items.set('orb', o);
    place(o, cam, 0, 0.9);
    o.pos[1] -= 0.25;
  }

  // nearest thing under a ray
  function pick(origin, dir) {
    let best = null;
    for (const o of items.values()) {
      if (!o.open) continue;
      if (o.kind === 'orb') {
        const t = S.dot(S.sub(o.pos, origin), dir);
        if (t > 0 && S.len(S.sub(S.add(origin, S.scale(dir, t)), o.pos)) < o.w / 2 + 0.02 && (!best || t < best.t)) best = { o, t, k: 'orb' };
      } else {
        const h = S.hitPlane(o, origin, dir);
        if (h?.inside && (!best || h.t < best.t)) best = { o, ...h, k: regionAt(o.kind, h.u, h.v)?.k ?? null };
      }
    }
    return best;
  }

  const artPoint = (o, cam, p) => {
    const h = S.hitPlane(o, S.position(cam), S.ray(cam, p)), a = PANELS.paint.regions.find(x => x.k === 'art');
    return h && { x: (h.u * PANELS.paint.w - a.x) / a.w * 640, y: (h.v * PANELS.paint.h - a.y) / a.h * 360 };
  };

  const panelPoint = (o, cam, p) => {
    const h = S.hitPlane(o, S.position(cam), S.ray(cam, p));
    return h && { x: h.u * PANELS[o.kind].w, y: h.v * PANELS[o.kind].h };
  };
  function tap(o, k) {
    click(990);
    if (k === 'close') open(o.kind);
    else if (k === 'smaller' || k === 'bigger') { setSize(o, clamp(o.w * (k === 'bigger' ? 1.18 : 1 / 1.18), 0.3, 2)); o.dirty = true; }
    else if (APPS[o.kind]) APPS[o.kind].press(k);
    else if (o.kind === 'paint') press(k);
    else apps.press(o.kind, k);
  }

  function begin(hit, s, cam) {
    const { o, k } = hit, eye = S.position(cam);
    if (k === 'map') { const last = panelPoint(o, cam, s.mid); if (last) action = { type: 'pan', o, last }; return; }
    if (k === 'bar' || k === 'orb') {
      // remember distance and where on the object it was grabbed, so it does not jump
      const at = S.add(eye, S.scale(S.ray(cam, s.mid), hit.t));
      action = { type: 'move', o, from: s.mid, t: hit.t, offset: S.sub(o.pos, at), palm: s.palm, start: s.now, dragging: false, trail: [] };
      o.vel = null;
      click(660);
    } else if (k === 'grip') action = { type: 'size', o, from: s.mid, width: o.w };
    else if (k === 'art') {
      const last = artPoint(o, cam, s.mid);
      if (last) { remember(); action = { type: 'draw', o, last }; }
    } else if (k && k !== 'video') tap(o, k);
  }

  function move(s, cam) {
    const { o, type } = action;
    if (type === 'draw') {
      const p = artPoint(o, cam, s.mid);
      if (p) { stroke(action.last, p); action.last = p; }
      return;
    }
    if (type === 'pan') {
      const p = panelPoint(o, cam, s.mid);
      if (p) { APPS[o.kind].pan(p.x - action.last.x, p.y - action.last.y); action.last = p; }
      return;
    }
    const dx = s.mid.x - action.from.x, dy = s.mid.y - action.from.y;
    if (type === 'size') {
      if (!action.dragging && Math.hypot(dx, dy) < DRAG_START) return;
      action.dragging = true;
      setSize(o, clamp(action.width * (1 + dx * 2.5), 0.35, 2));
      o.dirty = true;
      return;
    }
    const depth = action.palm / s.palm; // hand looks smaller when pushed away
    if (!action.dragging) {
      if (Math.hypot(dx, dy) < DRAG_START && Math.abs(depth - 1) < 0.15) return;
      action.dragging = true;
      action.from = s.mid; action.palm = s.palm;
      action.offset = S.sub(o.pos, S.add(S.position(cam), S.scale(S.ray(cam, s.mid), action.t)));
      return;
    }
    const t = clamp(action.t * depth ** 1.5, 0.35, 5), eye = S.position(cam);
    o.pos = S.add(S.add(eye, S.scale(S.ray(cam, s.mid), t)), action.offset);
    if (o.kind !== 'orb') o.q = S.facing(o.pos, eye);
    o.dirty = true;
    action.trail = [...action.trail.filter(p => s.now - p.time < 180), { pos: o.pos, time: s.now }];
  }

  function end(now) {
    if (action?.o.kind === 'orb') {
      const a = action.trail[0], b = action.trail.at(-1);
      if (action.dragging && a && b.time > a.time) {
        const vel = S.scale(S.sub(b.pos, a.pos), 1000 / (b.time - a.time));
        if (S.len(vel) > 0.5) action.o.vel = vel;
      } else if (!action.dragging && now - action.start < 600) { action.o.chosen = !action.o.chosen; click(990); }
    }
    action = null;
  }

  function choose(name, cam) {
    if (name === 'Settings') wheel.page = 'settings';
    else if (name === 'More') wheel.page = 'more';
    else if (name === 'Back') wheel.page = 'main';
    else {
      if (wheel.page !== 'settings') wheel.open = false;
      if (APP_KINDS[name]) open(APP_KINDS[name], cam);
      else if (name === 'Recenter') bring(cam);
      else act(name);
    }
  }

  function attachWheel(cam) {
    wheel.pos = S.add(S.position(cam), S.scale(S.ray(cam, wheel.uv), 0.55));
    wheel.q = S.quatFromMatrix(cam.matrix);
    wheel.w = wheel.h = 0.55 * 2 / cam.proj[5] * wheel.size; // a fraction of the view height
  }

  // one hand sample. `cam` is the camera pose of the frame the hand was seen in.
  function hand(s, cam) {
    tracked = true;
    if (s.bunched) lastBunch = s.now;
    else if (s.now - lastBunch > 250) { bunchSince = progress = 0; latched = false; }
    if (s.bunched) {
      unhold();
      pinched = armed = false; pressed = null; end(s.now); hover = null;
      if (!latched) {
        bunchSince ||= s.now;
        progress = Math.min(1, (s.now - bunchSince) / 500);
        if (progress === 1) {
          latched = true; progress = bunchSince = 0; click(700);
          wheel.open = !wheel.open;
          if (wheel.open) { wheel.size = clamp(s.palm * 1.8, 0.3, 0.4); wheel.page = 'main'; wheel.uv = { x: clamp(s.palmAt.x, 0.3, 0.7), y: 0.5 }; attachWheel(cam); }
        }
      }
      return;
    }
    let started = false, ended = false;
    if (!pinched) {
      if (s.ratio > PINCH_END) armed = true;
      if (armed && s.ratio < PINCH_START) { pinched = started = true; release = 0; }
    } else {
      release = s.ratio > PINCH_END ? release + 1 : 0;
      if (release >= 2) { pinched = false; ended = true; }
    }

    if (wheel.open) {
      if (!pinched && !ended) { // trail the hand, hold still while pointing at the buttons
        const dx = s.pointer.x - wheel.uv.x, dy = s.pointer.y - wheel.uv.y, d = Math.hypot(dx, dy);
        const k = Math.max(0, 1 - 0.28 / d) * 0.25;
        wheel.uv = { x: clamp(wheel.uv.x + dx * k, 0.2, 0.8), y: clamp(wheel.uv.y + dy * k, 0.25, 0.75) };
        attachWheel(cam);
        const h = S.hitPlane(wheel, S.position(cam), S.ray(cam, s.pointer));
        wheel.hover = h ? wheelSpots(wheel.page).findIndex(w => Math.hypot(h.u - w.u, h.v - w.v) < w.r) : -1;
        const name = MENUS[wheel.page][wheel.hover];
        if (hold(name && !NO_DWELL.includes(name) ? `${wheel.page}:${name}` : null, s.pointer, s.now)) { click(990); choose(name, cam); }
      } else unhold();
      if (started) dwell.block = { ...s.pointer };
      if (started) { pressed = wheel.hover; pressedAt = s.now; }
      if (ended && s.now - pressedAt < 800) {
        click(990);
        if (pressed >= 0) choose(MENUS[wheel.page][pressed], cam); else wheel.open = false;
        pressed = null;
      }
      hover = null;
      return;
    }

    const hit = pick(S.position(cam), S.ray(cam, s.pointer));
    // a first pinch on empty space creates the "Drag me" disc
    if (started && !hit && !items.has('orb')) { makeOrb(cam); click(880); onBegin(); return; }
    if (!pinched) hover = hit ? { kind: hit.o.kind, k: hit.k } : null;
    if (started && hit) begin(hit, s, cam);
    if (!pinched && !ended) {
      const id = hit?.k && !NO_DWELL.includes(hit.k) ? `${hit.o.kind}:${hit.k}` : null;
      if (hold(id, s.pointer, s.now)) tap(hit.o, hit.k);
    } else { unhold(); if (started) dwell.block = { ...s.pointer }; }
    if (action && pinched && release === 0) move(s, cam);
    if (ended) end(s.now);
  }

  function handLost() {
    tracked = false; // the wheel now stays at its last world position
    unhold();
    pinched = armed = false; pressed = hover = action = null; bunchSince = progress = 0;
    wheel.hover = -1;
  }

  // every rendered frame
  function tick(cam, dt) {
    if (wheel.open && tracked) attachWheel(cam);
    const o = items.get('orb');
    if (o?.vel) {
      o.pos = S.add(o.pos, S.scale(o.vel, dt));
      o.vel = S.scale(o.vel, Math.exp(-3.5 * dt));
      o.dirty = true;
      if (S.len(o.vel) < 0.03) o.vel = null;
    }
  }

  return {
    items, wheel, open, bring, hand, handLost, tick, place,
    get hover() { return hover; }, get dwell() { return dwell.progress; }, get action() { return action; }, get progress() { return progress; },
    get pinching() { return pinched; }, state
  };
}
