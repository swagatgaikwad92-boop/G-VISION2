import * as gestures from './gestures.js';
import * as menu from './menu.js';
import * as paint from './windows.js';

const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const $ = id => document.getElementById(id);

// ---------- One Euro filter ----------
class OneEuro {
  constructor(minCutoff = 1.5, beta = 10, dCutoff = 1) { Object.assign(this, { minCutoff, beta, dCutoff }); this.reset(); }
  reset() { this.x = null; this.dx = 0; this.t = 0; }
  filter(v, t) {
    if (this.x === null) { this.x = v; this.t = t; return v; }
    const dt = Math.max((t - this.t) / 1000, 0.001);
    const alpha = c => 1 / (1 + 1 / (2 * Math.PI * c * dt));
    this.dx += alpha(this.dCutoff) * ((v - this.x) / dt - this.dx);
    this.x += alpha(this.minCutoff + this.beta * Math.abs(this.dx)) * (v - this.x);
    this.t = t;
    return this.x;
  }
}

// ---------- Views ----------
let prefs = { mono: false, size: 0.92, gap: 0 };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('gv-view'))); } catch {}
let eyes = [], stream = null, landmarker = null;

function buildViews() {
  const root = $('views');
  root.innerHTML = '';
  root.className = prefs.mono ? 'mono' : '';
  eyes = (prefs.mono ? [0] : [0, 1]).map(i => {
    const half = document.createElement('div');
    half.className = 'half';
    half.style.left = prefs.mono ? '0' : `${i * 50}%`;
    half.style.width = prefs.mono ? '100%' : '50%';
    half.innerHTML = '<div class="eye"><video autoplay muted playsinline></video><div class="orb glass hidden">Drag me</div><i class="dot"></i><i class="dot"></i><i class="dot other"></i><i class="dot other"></i><i class="dot other"></i></div>';
    root.append(half);
    const video = half.querySelector('video');
    video.srcObject = stream;
    video.play().catch(() => {});
    return { half, box: half.firstChild, orb: half.querySelector('.orb'), video, dots: [...half.querySelectorAll('.dot')], side: i };
  });
  layout();
}

function layout() {
  for (const e of eyes) {
    const W = e.half.clientWidth, H = e.half.clientHeight;
    const s = prefs.mono ? 1 : prefs.size;
    e.w = W * s; e.h = H * s;
    const shift = prefs.mono ? 0 : (e.side ? 1 : -1) * prefs.gap / 2;
    Object.assign(e.box.style, { width: e.w + 'px', height: e.h + 'px', left: (W - e.w) / 2 + shift + 'px', top: (H - e.h) / 2 + 'px' });
  }
  gestures.render(eyes);
  menu.render(eyes);
}
addEventListener('resize', layout);

// ---------- Messages and view controls ----------
function note(text, ms) {
  clearTimeout(note.timer);
  $('note').textContent = text;
  $('note').classList.toggle('hide', !text);
  if (ms) note.timer = setTimeout(() => note(''), ms);
}
let barTimer;
function showBar() {
  $('bar').classList.remove('hide');
  clearTimeout(barTimer);
  barTimer = setTimeout(() => $('bar').classList.add('hide'), 5000);
}
$('bar').onclick = ev => {
  showBar();
  if (ev.target.id === 'link') paint.setLink(prompt('Paste a YouTube link'));
  if (ev.target.dataset.a) adjust(ev.target.dataset.a);
};
function adjust(a) {
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  if (a === 'mode') prefs.mono = !prefs.mono;
  if (a.startsWith('size')) prefs.size = clamp(prefs.size + (a.endsWith('+') ? .04 : -.04), .6, 1);
  if (a.startsWith('gap')) prefs.gap = clamp(prefs.gap + (a.endsWith('+') ? 8 : -8), -200, 200);
  try { localStorage.setItem('gv-view', JSON.stringify(prefs)); } catch {}
  a === 'mode' ? buildViews() : layout();
}

const VIEW = { 'One / two eyes': 'mode', Smaller: 'size-', Bigger: 'size+', Closer: 'gap-', Apart: 'gap+' };
function act(name) {
  if (VIEW[name]) adjust(VIEW[name]);
  else if (name === 'Recenter') { gestures.recenter(); paint.recenter(); }
  else if (name === 'Paint' || name === 'YouTube') paint.show(name);
  else if (name === 'Exit') exit();
  else note(`${name} arrives in a later stage.`, 2500);
}
function exit() {
  menu.close();
  gestures.drop();
  stream?.getTracks().forEach(t => t.stop());
  stream = null; eyes = [];
  $('views').innerHTML = '';
  $('bar').classList.add('hide');
  note('');
  $('enter').classList.remove('hide');
  document.exitFullscreen?.().catch(() => {});
}
async function goFullscreen() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await screen.orientation.lock('landscape');
  } catch {}
}
$('views').onclick = () => {
  if (!stream) return;
  goFullscreen();
  gestures.unlockSound();
  showBar();
};

addEventListener('error', e => note('Error: ' + e.message));
addEventListener('unhandledrejection', e => note('Error: ' + (e.reason?.message || e.reason)));

// ---------- Camera and tracking ----------
let delegate = 'GPU';
async function loadTracker() {
  const { FilesetResolver, HandLandmarker } = await import(CDN + '/vision_bundle.mjs');
  const files = await FilesetResolver.forVisionTasks(CDN + '/wasm');
  const make = delegate => HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numHands: 1
  });
  return make('GPU').catch(() => { delegate = 'CPU'; return make('CPU'); });
}
let trackerPromise = loadTracker();
trackerPromise.catch(() => {});

async function startCamera() {
  stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 960 }, height: { ideal: 540 }, frameRate: { ideal: 30 } }
  });
  buildViews();
}

async function keepAwake() { try { await navigator.wakeLock.request('screen'); } catch {} }

$('enter').onclick = async () => {
  $('enter').classList.add('hide');
  gestures.unlockSound();
  await goFullscreen();
  try { await startCamera(); }
  catch (err) {
    console.error(err);
    note(err.name === 'NotAllowedError' ? 'Camera blocked. Allow it in Chrome site settings, then tap to retry.' : `Camera failed (${err.name}). Close other camera apps, then tap to retry.`);
    $('enter').classList.remove('hide');
    return;
  }
  keepAwake();
  showBar();
  note('Loading hand tracking…');
  try {
    landmarker = await trackerPromise;
    note(gestures.needsIntro() ? 'Pinch to begin.' : '');
    setTimeout(() => gestures.sensing() || note('Rotation sensor unavailable. Allow Motion sensors in Chrome site settings. Spatial windows will stay hidden until tracking returns.', 9000), 3000);
    if (!looping) { looping = true; requestAnimationFrame(track); }
  } catch (err) {
    console.error(err);
    note('Hand tracking could not load. Check your internet, then reload.');
  }
};

document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !stream) return;
  keepAwake();
  if (stream.getVideoTracks()[0].readyState === 'ended') await startCamera().catch(() => note('Camera stopped. Reload the app.'));
  eyes.forEach(e => e.video.play().catch(() => {}));
});

// thumb tip = landmark 4, index tip = landmark 8
const TIPS = [4, 8, 12, 16, 20];
const filters = TIPS.map(() => [new OneEuro(), new OneEuro()]);
let looping = false, lastFrame = -1, lastSeen = 0, frames = 0, busy = 0, since = performance.now();

function track(now) {
  requestAnimationFrame(track);
  const video = eyes[0]?.video;
  if (video) { gestures.step(eyes, now, video); paint.step(eyes, video); }
  if (!video || video.readyState < 2 || video.currentTime === lastFrame) return;
  lastFrame = video.currentTime;
  let hand;
  const started = performance.now();
  try { hand = landmarker.detectForVideo(video, now).landmarks?.[0]; }
  catch (err) { console.error(err); note(`Tracking error (${delegate}): ${String(err.message).slice(0, 140)}`); return; }
  frames++;
  busy += performance.now() - started;
  if (now - since > 1000) {
    $('fps').textContent = Math.round(frames * 1000 / (now - since)) + ` fps · ${Math.round(busy / frames)} ms · ${delegate} · ${hand ? 'hand seen' : 'no hand'} · ${gestures.sensing() ? 'ROTATION LOCK' : 'SENSOR LOST'}`;
    frames = busy = 0; since = now;
  }
  if (!hand) {
    paint.drop();
    if (now - lastSeen > 200) {
      filters.flat().forEach(f => f.reset());
      gestures.drop();
      menu.lost();
      menu.render(eyes);
      eyes.forEach(e => e.dots.forEach(d => d.classList.remove('on')));
    }
    return;
  }
  lastSeen = now;
  const points = TIPS.map((id, i) => ({ x: filters[i][0].filter(hand[id].x, now), y: filters[i][1].filter(hand[id].y, now) }));
  const vw = video.videoWidth, vh = video.videoHeight;
  for (const e of eyes) {
    // same maths as object-fit: cover, so dots line up with the cropped picture
    const scale = Math.max(e.w / vw, e.h / vh);
    const ox = (e.w - vw * scale) / 2, oy = (e.h - vh * scale) / 2;
    points.forEach((p, i) => {
      e.dots[i].style.transform = `translate(${ox + p.x * vw * scale}px, ${oy + p.y * vh * scale}px)`;
      e.dots[i].classList.add('on');
    });
  }

  // fingertips as fractions of the eye view (both eyes are the same size)
  const e = eyes[0];
  const scale = Math.max(e.w / vw, e.h / vh);
  const view = p => ({ x: ((e.w - vw * scale) / 2 + p.x * vw * scale) / e.w, y: ((e.h - vh * scale) / 2 + p.y * vh * scale) / e.h });
  const [thumb, index] = points.map(view);
  const gap = (a, b) => Math.hypot((hand[a].x - hand[b].x) * vw, (hand[a].y - hand[b].y) * vh);
  // palm size for depth, and whether all five tips are bunched away from the wrist
  const unit = Math.max(gap(0, 9), gap(5, 17) * 1.4);
  const c = { x: 0, y: 0 };
  TIPS.forEach(i => { c.x += hand[i].x / 5; c.y += hand[i].y / 5; });
  const fromC = i => Math.hypot((hand[i].x - c.x) * vw, (hand[i].y - c.y) * vh) / unit;
  const spread = Math.max(...TIPS.map(fromC));
  const bunched = spread < 0.4 && fromC(0) > 1.1;
  const menuBusy = menu.update({ pointer: index, palmAt: view(hand[9]), ratio: gap(4, 8) / gap(0, 9), bunched, now }, eyes, act, gestures.click);
  if (!eyes.length) return; // Exit was chosen
  const pinch = gap(4, 8) / gap(0, 9), mid = { x: (thumb.x + index.x) / 2, y: (thumb.y + index.y) / 2 };
  if (menuBusy || bunched) { gestures.drop(); paint.drop(); }
  else if (!paint.update({ pointer: index, mid, ratio: pinch }, eyes)) gestures.update({
    palm: unit,
    pointer: index,
    mid: { x: (thumb.x + index.x) / 2, y: (thumb.y + index.y) / 2 },
    ratio: gap(4, 8) / gap(0, 9), // unfiltered, so pinches register quickly
    now
  }, eyes, () => note(''));
}

navigator.serviceWorker?.register('sw.js').catch(console.error);
