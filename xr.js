// Spatial mode: ARCore 6DoF tracking through WebXR immersive-ar.
// ARCore owns the camera here, so hand tracking reads the AR camera image (raw camera access).
import * as S from './spatial.js';
import { PANELS } from './layout.js';
import { createWorld } from './interact.js';
import { drawPanel, drawWheel, drawOrb } from './panels.js';
import { state, setVideo, youtubeApi } from './paint.js';
import { loadTracker, restartTracker, trackerMode, makeHandReader, TIPS } from './hands.js';
import { click } from './gestures.js';
import * as apps from './apps.js';
import { APPS, VIDEO, youtube, radio } from './webapps.js';

export const supported = async () => {
  try { return !!(await navigator.xr?.isSessionSupported('immersive-ar')); } catch { return false; }
};

const IPD = 0.063;
const $ = id => document.getElementById(id);
let run = null; // everything belonging to the current session

const prefs = { mono: false, size: 0.92, gap: 0, depth: true, lines: false, sharp: false, speed: false };
const loadPrefs = () => { try { Object.assign(prefs, JSON.parse(localStorage.getItem('gv-view'))); } catch {} };
const savePrefs = () => { try { localStorage.setItem('gv-view', JSON.stringify(prefs)); } catch {} };

// small note in the bottom corner that goes away by itself
function say(text, ms = 4000) {
  clearTimeout(say.timer);
  $('say').textContent = text;
  $('say').classList.toggle('hide', !text);
  if (text) say.timer = setTimeout(() => say(''), ms);
}
function showBar() {
  $('xrbar').classList.remove('hide');
  clearTimeout(showBar.timer);
  showBar.timer = setTimeout(() => $('xrbar').classList.add('hide'), 8000);
}

// ---------- GL ----------
const VS = `#version 300 es
uniform vec4 corner[4]; uniform bool flipY; out vec2 uv;
void main() {
  vec2 t = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)); // 0,0 = bottom-left
  uv = vec2(t.x, flipY ? 1.0 - t.y : t.y);
  gl_Position = corner[gl_VertexID];
}`;
const FS = `#version 300 es
precision mediump float; uniform sampler2D tex; uniform bool panel; in vec2 uv; out vec4 colour;
void main() {
  vec4 c = texture(tex, uv);
  if (panel && !gl_FrontFacing) c = vec4(vec3(0.08, 0.09, 0.13) * c.a, c.a); // blank back of a screen
  colour = panel ? c : vec4(c.rgb, 1.0);
}`;

function makeRenderer(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  const u = Object.fromEntries(['corner', 'flipY', 'panel', 'tex'].map(n => [n, gl.getUniformLocation(program, n)]));
  const sampler = gl.createSampler(); // filtering without touching the camera texture itself
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.samplerParameteri(sampler, k, v);
  return function quad(texture, corners, { panel = false, flipY = false } = {}) {
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.bindSampler(0, sampler);
    gl.uniform4fv(u.corner, corners.flat());
    gl.uniform1i(u.tex, 0); gl.uniform1i(u.panel, panel); gl.uniform1i(u.flipY, flipY);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindSampler(0, null);
  };
}
const full = m => [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => [x * m.kx + m.ox, y * m.ky, 0, 1]);

// textures for panels, redrawn only when their look changes
function surface(name, key, draw) {
  const { gl, surfaces } = run;
  let s = surfaces.get(name);
  if (!s) surfaces.set(name, s = { canvas: document.createElement('canvas'), texture: gl.createTexture(), key: null });
  if (s.key !== key) {
    s.key = key;
    draw(s.canvas);
    gl.bindTexture(gl.TEXTURE_2D, s.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s.canvas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  return s.texture;
}

function textureFor(o) {
  const w = run.world, hot = w.hover?.kind === o.kind ? w.hover.k : null;
  if (o.kind === 'wheel') return surface('wheel', `${o.page}${o.hover}`, c => drawWheel(c, o.page, o.hover));
  if (o.kind === 'orb') return surface('orb', `${!!hot}${o.chosen}`, c => drawOrb(c, !!hot, o.chosen));
  const app = APPS[o.kind];
  const changes = app ? `${app.version}|${state.version}|${state.message}` : o.kind === 'paint' ? state.version : apps.signature(o.kind);
  return surface(o.kind, `${changes}|${hot}`, c => drawPanel(c, o.kind, hot));
}

const drawList = cam => {
  const list = [...run.world.items.values(), run.world.wheel].filter(o => o.open);
  return list.sort((a, b) => S.toView(cam, a.pos)[2] - S.toView(cam, b.pos)[2]); // farthest first
};

function drawEye(cam, camTexture, side, eyeCount, objects) {
  const { gl, quad, layer } = run;
  const W = layer.framebufferWidth, H = layer.framebufferHeight, w = W / eyeCount;
  gl.viewport(side * w, 0, w, H);
  gl.scissor(side * w, 0, w, H);
  const map = S.eyeMap(innerWidth, { ...prefs, mono: eyeCount === 1 }, side);
  if (camTexture) {
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); // black border hides the system passthrough
    gl.disable(gl.BLEND);
    quad(camTexture, full(map));
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const shift = eyeCount === 2 && prefs.depth ? (side ? 1 : -1) * IPD / 2 : 0;
  for (const o of objects) {
    const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => {
      const [cx, cy, cw] = S.clip(cam, S.onObject(o, x * o.w / 2, y * o.h / 2), shift);
      return [cx * map.kx + map.ox * cw, cy * map.ky, 0, cw]; // GPU does perspective and clipping
    });
    quad(textureFor(o), corners, { panel: true });
  }
}

// ---------- YouTube: a real iframe, projected onto the screen's four world corners ----------
function videoCorners(o, a = VIDEO) {
  const p = PANELS.youtube;
  return [[a.x, a.y], [a.x + a.w, a.y], [a.x + a.w, a.y + a.h], [a.x, a.y + a.h]]
    .map(([x, y]) => S.onObject(o, (x / p.w - 0.5) * o.w, (0.5 - y / p.h) * o.h));
}
function screenPoints(cam, points, map, width, height, shift) {
  const out = points.map(p => {
    const [x, y, w] = S.clip(cam, p, shift);
    return w > 0.05 ? { x: ((x * map.kx) / w + map.ox + 1) / 2 * width, y: (1 - y * map.ky / w) / 2 * height } : null;
  });
  return out.every(Boolean) ? out : null;
}
const bounds = q => [Math.min(...q.map(p => p.x)), Math.min(...q.map(p => p.y)), Math.max(...q.map(p => p.x)), Math.max(...q.map(p => p.y))];
const overlap = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

// An iframe always draws above WebGL, so hide it when something should be in front of it.
function covered(cam, video, objects) {
  const i = objects.findIndex(o => o.kind === 'youtube');
  const mine = videoCorners(video).map(p => S.project(cam, p));
  if (!mine.every(Boolean)) return true;
  return objects.slice(i + 1).some(o => {
    const q = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x, y]) => S.project(cam, S.onObject(o, x * o.w / 2, y * o.h / 2)));
    return q.every(Boolean) && overlap(bounds(q), bounds(mine));
  });
}

function syncVideos(cam, objects) {
  const o = cam && objects.find(x => x.kind === 'youtube');
  const open = run.world.items.get('youtube')?.open && state.video;
  run.eyes.forEach((eye, side) => {
    if (!open || (eye.videoId && eye.videoId !== state.video)) { eye.holder.innerHTML = ''; eye.player = null; eye.videoId = null; eye.ready = false; }
    if (open && !eye.videoId && side < run.eyeCount) makePlayer(eye, side);
    let visible = !!(o && open && youtube.watching && !youtube.typing && side < run.eyeCount && eye.ready && !covered(cam, o, objects));
    if (visible) {
      const W = innerWidth / run.eyeCount, map = S.eyeMap(innerWidth, { ...prefs, mono: run.eyeCount === 1 }, side);
      const shift = run.eyeCount === 2 && prefs.depth ? (side ? 1 : -1) * IPD / 2 : 0;
      const q = screenPoints(cam, videoCorners(o), map, W, innerHeight, shift);
      if (q) eye.holder.style.transform = S.cssQuad(640, 360, q); else visible = false;
    }
    eye.holder.style.visibility = visible ? 'visible' : 'hidden';
    if (eye.ready) {
      if (eye.playing !== state.playing) { eye.playing = state.playing; state.playing ? eye.player.playVideo() : eye.player.pauseVideo(); }
      const first = run.eyes[0];
      if (!side && eye.muted !== state.muted) { eye.muted = state.muted; state.muted ? eye.player.mute() : eye.player.unMute(); }
      if (eye.seek !== state.seek) { eye.player.seekTo(Math.max(0, eye.player.getCurrentTime() + state.seek - eye.seek), true); eye.seek = state.seek; }
      if (side && first.ready && Math.abs(eye.player.getCurrentTime() - first.player.getCurrentTime()) > 0.6) eye.player.seekTo(first.player.getCurrentTime(), true);
    }
  });
}

async function makePlayer(eye, side) {
  const id = eye.videoId = state.video, mine = run;
  setTimeout(() => {
    if (run === mine && eye.videoId === id && !eye.ready && side === 0) { state.message = 'The video did not load inside AR. Check the connection or try another video.'; state.version++; }
  }, 12000);
  await youtubeApi();
  if (run !== mine || eye.videoId !== id) return;
  eye.player = new YT.Player(eye.holder.appendChild(document.createElement('div')), {
    videoId: id, width: 640, height: 360, playerVars: { controls: 0, playsinline: 1, autoplay: 1, rel: 0 },
    events: {
      onReady: e => { if (side) e.target.mute(); eye.ready = true; eye.playing = null; eye.muted = false; eye.seek = state.seek; state.message = ''; state.version++; },
      onError: e => { state.message = `YouTube could not play this video (error ${e.data}).`; state.version++; }
    }
  });
}

// ---------- anchors ----------
function syncAnchors(frame) {
  if (!frame.createAnchor) return;
  const { world, refSpace, anchors } = run;
  for (const o of world.items.values()) {
    let a = anchors.get(o);
    if (!a) anchors.set(o, a = { anchor: null, version: 0, pending: false });
    const moving = world.action?.o === o || o.vel;
    if (o.dirty && a.anchor) { a.anchor.delete(); a.anchor = null; }
    if (o.dirty) { a.version++; o.dirty = false; a.wanted = o.open; }
    if (a.wanted && !moving && !a.anchor && !a.pending && o.open) {
      a.pending = true; a.wanted = false;
      const version = a.version, [x, y, z] = o.pos, [qx, qy, qz, qw] = o.q, mine = run;
      frame.createAnchor(new XRRigidTransform({ x, y, z }, { x: qx, y: qy, z: qz, w: qw }), refSpace).then(anchor => {
        a.pending = false;
        if (run !== mine) return;
        if (a.version !== version) { anchor.delete(); a.wanted = o.open; } else a.anchor = anchor;
      }).catch(() => { a.pending = false; }); // still world-locked by its reference-space position
    }
    // ARCore refines anchors as it learns the room; follow them
    if (a.anchor && !moving && frame.trackedAnchors?.has(a.anchor)) {
      const pose = frame.getPose(a.anchor.anchorSpace, refSpace);
      if (pose) {
        const p = pose.transform.position, q = pose.transform.orientation;
        o.pos = [p.x, p.y, p.z]; o.q = [q.x, q.y, q.z, q.w];
      }
    }
  }
}

// ---------- hand tracking from the AR camera image ----------
function capture(camTexture, camera, cam, now) {
  const { gl, quad, grab } = run;
  if (!run.tracker || grab.fence || grab.busy || now - grab.last < Math.min(150, Math.max(45, run.detectMs * 1.25))) return;
  const w = 288, h = Math.round(w * camera.height / camera.width);
  if (grab.w !== w || grab.h !== h) {
    Object.assign(grab, { w, h, pixels: new Uint8ClampedArray(w * h * 4) });
    gl.bindTexture(gl.TEXTURE_2D, grab.texture ||= gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, grab.fbo ||= gl.createFramebuffer());
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, grab.texture, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, grab.pbo ||= gl.createBuffer());
    gl.bufferData(gl.PIXEL_PACK_BUFFER, w * h * 4, gl.STREAM_READ);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, grab.fbo);
  gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND);
  gl.viewport(0, 0, w, h);
  quad(camTexture, full({ kx: 1, ky: 1, ox: 0 }), { flipY: true }); // so the first row read is the top
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, grab.pbo);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  grab.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  Object.assign(grab, { cam: S.copyCam(cam), last: now });
  gl.flush();
}

function collect() {
  const { gl, grab } = run;
  if (!grab.fence || gl.clientWaitSync(grab.fence, 0, 0) === gl.TIMEOUT_EXPIRED) return;
  gl.deleteSync(grab.fence); grab.fence = null;
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, grab.pbo);
  gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, grab.pixels);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  grab.busy = true;
  const mine = run, image = new ImageData(grab.pixels.slice(), grab.w, grab.h), cam = grab.cam;
  setTimeout(() => detect(mine, image, cam), 0); // after this frame has been submitted
}

// the tracking engine cannot continue after a crash, so replace it
function recover() {
  const mine = run;
  run.tracker = null; run.tips = null;
  run.reader.reset(); run.world.handLost();
  const next = restartTracker();
  if (!next) return say('Hand tracking stopped. Use the buttons, or close and reopen G-VISION.', 6000);
  say('Restarting hand tracking…');
  next.then(t => { if (run === mine) { run.tracker = t; say('Hand tracking is back.', 2000); } })
    .catch(() => { if (run === mine) say('Hand tracking could not restart. Use the buttons.', 6000); });
}

async function detect(mine, image, cam) {
  if (run !== mine) return;
  const now = performance.now();
  let hand;
  try {
    if (run.tracking !== 'ok' || !run.tracker) return;
    hand = await run.tracker.detect(image, now);
    mine.detectMs += (performance.now() - now - mine.detectMs) * 0.2;
    mine.hands++;
  } catch (err) { console.error(err); if (run === mine) recover(); return; }
  finally { mine.grab.busy = false; }
  if (run !== mine || run.tracking !== 'ok') return;
  if (!hand) {
    if (now - run.lastSeen > 200) { run.reader.reset(); run.world.handLost(); run.tips = null; }
    return;
  }
  run.lastSeen = now;
  const sample = run.reader.read(hand, image.width, image.height, now);
  run.tips = sample.tips;
  run.sample++;
  run.bones = sample.bones;
  run.world.hand(sample, cam);
}

const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]];
function drawDots() {
  const look = `${run.sample}|${run.tracking}|${!!run.tips}|${run.eyeCount}|${prefs.lines}|${prefs.size}|${prefs.gap}|${run.world.dwell.toFixed(2)}|${innerWidth}`;
  if (look === run.drawn) return;
  run.drawn = look;
  run.eyes.forEach((eye, side) => {
    const map = S.eyeMap(innerWidth, { ...prefs, mono: run.eyeCount === 1 }, side), W = innerWidth / run.eyeCount;
    const at = p => [((2 * p.x - 1) * map.kx + map.ox + 1) / 2 * W, (1 - (1 - 2 * p.y) * map.ky) / 2 * innerHeight];
    const seen = side < run.eyeCount && run.tracking === 'ok' && run.tips;
    eye.dots.forEach((d, i) => {
      const p = seen && run.tips[i];
      d.classList.toggle('on', !!p);
      if (p) d.style.transform = `translate(${at(p)[0]}px, ${at(p)[1]}px)`;
    });
    const joints = seen && prefs.lines && run.bones;
    eye.bones.setAttribute('d', joints ? BONES.map(line => 'M' + line.map(i => at(joints[i]).map(Math.round).join(' ')).join('L')).join('') +
      joints.map(j => `M${at(j).map(Math.round).join(' ')}h.1`).join('') : '');
    // the hold-to-click ring sits round the index fingertip
    const held = seen ? run.world.dwell : 0;
    eye.ring.style.opacity = held > 0.15 ? 1 : 0;
    if (held > 0.15) {
      eye.ring.style.setProperty('--p', held * 360 + 'deg');
      [eye.ring.style.left, eye.ring.style.top] = at(run.tips[1]).map(v => v + 'px');
    }
  });
}

function layoutEyes(count) {
  run.eyeCount = count;
  run.eyes.forEach((eye, i) => Object.assign(eye.half.style, { display: i < count ? '' : 'none', left: `${i * 100 / count}%`, width: `${100 / count}%` }));
}

// ---------- the frame loop ----------
function onFrame(time, frame) {
  if (!run) return;
  const { session, gl, layer, refSpace, world } = run;
  session.requestAnimationFrame(onFrame);
  const dt = Math.min((time - run.time) / 1000 || 0, 0.1);
  run.time = time;
  const pose = frame.getViewerPose(refSpace);
  const tracking = S.trackingState(pose);
  if (tracking !== run.tracking) {
    const was = run.tracking;
    run.tracking = tracking;
    if (tracking !== 'ok') { world.handLost(); run.reader.reset(); run.tips = null; }
    $('lost').classList.toggle('hide', tracking === 'ok');
    $('lost').textContent = tracking === 'ok' ? '' : (tracking === 'lost' ? 'TRACKING LOST. ' : 'POSITION TRACKING LOST (rotation only). ') +
      'Screens are hidden because they cannot be held in place right now. Point the camera at a well-lit, textured surface and move slowly.';
    if (tracking === 'ok' && was && was !== 'starting') say('Tracking recovered. Check your screens; “Bring here” moves them in front of you.', 6000);
  }

  gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
  gl.disable(gl.SCISSOR_TEST);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  if (!pose) { syncVideos(null, []); drawDots(); return; }

  const view = pose.views[0];
  const cam = { matrix: view.transform.matrix, proj: view.projectionMatrix };
  const camTexture = view.camera && run.binding ? run.binding.getCameraImage(view.camera) : null;
  if (!camTexture && !run.warned && time - run.started > 2000) {
    run.warned = true;
    say('This browser did not share the AR camera image, so hand tracking and two-eye view are off. Use the buttons.', 10000);
    showBar();
  }
  const eyes = prefs.mono || !camTexture ? 1 : 2;
  if (eyes !== run.eyeCount) layoutEyes(eyes);

  if (tracking === 'ok') {
    run.cam = S.copyCam(cam);
    world.tick(cam, dt);
    syncAnchors(frame);
  } else run.cam = null;

  const objects = tracking === 'ok' ? drawList(cam) : [];
  gl.enable(gl.SCISSOR_TEST);
  for (let side = 0; side < eyes; side++) drawEye(cam, camTexture, side, eyes, objects);
  syncVideos(tracking === 'ok' ? cam : null, objects);
  drawDots();
  showSpeed(time);
  if (camTexture && tracking === 'ok') { collect(); capture(camTexture, view.camera, cam, time); }
}

// ---------- speed readout ----------
function showSpeed(time) {
  run.frames++;
  const span = time - run.since;
  if (span < 1000) return;
  if (prefs.speed) say(`screen ${Math.round(run.frames * 1000 / span)} fps · hand ${Math.round(run.hands * 1000 / span)}/s · ${Math.round(run.detectMs)} ms · ${trackerMode()}`, 1500);
  run.frames = run.hands = 0;
  run.since = time;
}

// ---------- buttons ----------
function button(name) {
  showBar();
  const { world, cam } = run;
  if (name === 'exit') return run.session.end();
  if (!cam && (name === 'bring' || PANELS[name])) return say('Waiting for tracking. Move the phone slowly, then try again.', 3000);
  if (PANELS[name]) return world.open(name, cam);
  if (name === 'more') return $('xrbar').classList.toggle('all');
  if (name === 'bring') return world.bring(cam);
  if (name === 'paste') {
    return navigator.clipboard.readText().then(t => { if (setVideo(t)) { radio.stop(); youtube.showPlayer(); if (!world.items.get('youtube')?.open) world.open('youtube', run?.cam); } say(state.message, 3000); })
      .catch(() => say('Could not read the clipboard. Exit and paste the link on the start screen.', 5000));
  }
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  if (name === 'mode') prefs.mono = !prefs.mono;
  if (name === 'bones') prefs.lines = !prefs.lines;
  if (name === 'speed') prefs.speed = !prefs.speed;
  if (name === 'sharp') { prefs.sharp = !prefs.sharp; say(`${prefs.sharp ? 'Sharper' : 'Faster'} picture: exit and enter again to apply.`, 5000); }
  if (name === 'depth') { prefs.depth = !prefs.depth; say(`3D depth ${prefs.depth ? 'on' : 'off'}`, 2000); }
  if (name.startsWith('size')) prefs.size = clamp(prefs.size + (name.endsWith('+') ? 0.04 : -0.04), 0.6, 1);
  if (name.startsWith('gap')) prefs.gap = clamp(prefs.gap + (name.endsWith('+') ? 8 : -8), -200, 200);
  savePrefs();
}
const WHEEL = { 'One / two eyes': 'mode', Smaller: 'size-', Bigger: 'size+', Closer: 'gap-', Apart: 'gap+', 'Hand lines': 'bones', Exit: 'exit' };

export async function start({ link, onExit }) {
  loadPrefs();
  const root = $('xr');
  root.classList.add('on');
  let session;
  try {
    // must be called straight from the tap
    session = await navigator.xr.requestSession('immersive-ar', {
      requiredFeatures: ['local', 'dom-overlay'],
      optionalFeatures: ['anchors', 'camera-access'],
      domOverlay: { root }
    });
    const gl = document.createElement('canvas').getContext('webgl2', { xrCompatible: true, alpha: true, antialias: false });
    await gl.makeXRCompatible?.();
    // fewer pixels = more frames. "Sharper" goes back to the screen's full resolution
    const layer = new XRWebGLLayer(session, gl, { framebufferScaleFactor: (XRWebGLLayer.getNativeFramebufferScaleFactor?.(session) || 1) * (prefs.sharp ? 1 : 0.7) });
    session.updateRenderState({ baseLayer: layer });
    const refSpace = await session.requestReferenceSpace('local');

    $('xrviews').innerHTML = '';
    const eyes = [0, 1].map(() => {
      const half = Object.assign(document.createElement('div'), { className: 'half' });
      half.innerHTML = '<div class="video"></div><svg class="bones"><path/></svg><i class="ring"></i>' + TIPS.map((_, i) => `<i class="dot${i > 1 ? ' other' : ''}"></i>`).join('');
      $('xrviews').append(half);
      return { half, holder: half.firstChild, bones: half.querySelector('path'), ring: half.querySelector('.ring'), dots: [...half.querySelectorAll('.dot')] };
    });

    const world = createWorld({ click, act: name => WHEEL[name] && button(WHEEL[name]), onBegin: () => say('') });
    run = {
      session, gl, layer, refSpace, world, eyes, eyeCount: 0, quad: makeRenderer(gl),
      binding: window.XRWebGLBinding ? new XRWebGLBinding(session, gl) : null,
      surfaces: new Map(), anchors: new Map(), grab: { last: 0 }, reader: makeHandReader(),
      tracking: 'starting', detectMs: 50, hands: 0, frames: 0, since: 0, sample: 0, lastSeen: 0, time: 0, started: performance.now(), cam: null
    };
  } catch (err) {
    root.classList.remove('on');
    session?.end().catch(() => {});
    throw err;
  }

  if (link && setVideo(link)) youtube.showPlayer();
  refSpaceReset(run.refSpace);
  root.onclick = showBar;
  $('xrbar').onclick = ev => ev.target.dataset.x && run && button(ev.target.dataset.x);
  session.addEventListener('end', () => {
    run = null;
    radio.stop();
    $('xrviews').innerHTML = '';
    $('lost').classList.add('hide');
    root.classList.remove('on');
    say('');
    onExit();
  });
  screen.orientation?.lock?.('landscape').catch(() => {});
  showBar();
  say('Look where you want a screen, then tap an app. Or hold your five fingertips together.', 4000);
  const mine = run;
  loadTracker().then(t => { if (run === mine) run.tracker = t; })
    .catch(() => say('Hand tracking could not load. Check your internet. The buttons still work.', 8000));
  session.requestAnimationFrame(onFrame);
}

function refSpaceReset(space) {
  space.addEventListener?.('reset', () => say('The tracking origin was reset. If a screen is out of place, press “Bring here”.', 8000));
}

// read-only hook for diagnostics and tests
export const inspect = () => run;
