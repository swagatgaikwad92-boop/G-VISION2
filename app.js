import * as gestures from './gestures.js';
import * as menu from './menu.js';
import * as paint from './windows.js';

import * as xr from './xr.js';
import { youtube } from './webapps.js';
import * as photoStore from './store.js';
import { loadTracker, delegate, TIPS, OneEuro } from './hands.js';

const $ = id => document.getElementById(id);
// ---------- Views ----------
let prefs = { mono: false, size: 0.92, gap: 0 };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('gv-view'))); } catch {}
let eyes = [], stream = null, tracker = null, detecting = false;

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
  $('badge').classList.add('hide');
  $('home').classList.remove('hide');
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
let trackerPromise = loadTracker();
trackerPromise.catch(() => {});

async function startCamera() {
  stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }
  });
  buildViews();
}

async function keepAwake() { try { await navigator.wakeLock.request('screen'); } catch {} }

// ---------- Mode selection ----------
const arReady = xr.supported();
arReady.then(ok => {
  $('enter').textContent = ok ? 'Enter spatial mode' : 'Start rotation-only mode';
  $('mode').textContent = ok
    ? 'ARCore tracking available. Screens stay where you place them in the room.'
    : 'This browser has no AR tracking. Screens follow compass direction only and are NOT locked to the room.';
});
let useAR = null;
arReady.then(ok => useAR = ok);

async function enterAR() {
  youtube.setKey($('ytkey').value);
  $('home').classList.add('hide');
  gestures.unlockSound();
  try {
    await xr.start({
      link: $('yt').value,
      onExit: () => $('home').classList.remove('hide')
    });
  } catch (err) {
    console.error(err);
    $('home').classList.remove('hide');
    $('mode').textContent = `AR could not start (${err.name}: ${err.message}). Update “Google Play Services for AR”, allow camera access, and retry. Or use rotation-only mode, which is NOT world-locked.`;
    $('fallback').classList.remove('hide');
  }
}
$('fallback').onclick = () => { useAR = false; $('enter').textContent = 'Start rotation-only mode'; $('enter').click(); };

$('enter').onclick = async () => {
  if (useAR === null) return; // still checking
  if (useAR) return enterAR();
  $('home').classList.add('hide');
  $('badge').classList.remove('hide');
  gestures.unlockSound();
  await goFullscreen();
  try { await startCamera(); }
  catch (err) {
    console.error(err);
    note(err.name === 'NotAllowedError' ? 'Camera blocked. Allow it in Chrome site settings, then tap to retry.' : `Camera failed (${err.name}). Close other camera apps, then tap to retry.`);
    $('home').classList.remove('hide');
    $('badge').classList.add('hide');
    return;
  }
  keepAwake();
  showBar();
  note('Loading hand tracking…');
  if ($('yt').value) paint.setLink($('yt').value);
  try {
    tracker = await loadTracker();
    note(gestures.needsIntro() ? 'Pinch to begin.' : '');
    setTimeout(() => gestures.sensing() || note('Motion sensor is off, so objects cannot stay in place. Allow Motion sensors in Chrome site settings.', 8000), 3000);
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
const filters = TIPS.map(() => [new OneEuro(), new OneEuro()]);
let looping = false, lastFrame = -1, lastSeen = 0, frames = 0, busy = 0, since = performance.now();

function track(now) {
  requestAnimationFrame(track);
  const video = eyes[0]?.video;
  if (video) { gestures.step(eyes, now, video); paint.step(eyes, video); }
  if (detecting || !video || video.readyState < 2 || video.currentTime === lastFrame) return;
  lastFrame = video.currentTime;
  detecting = true;
  const started = performance.now();
  tracker.detect(video, now)
    .then(hand => video === eyes[0]?.video && onHand(hand, now, video, performance.now() - started))
    .catch(err => { console.error(err); note(`Tracking error (${delegate}): ${String(err.message).slice(0, 140)}`); })
    .finally(() => detecting = false);
}

function onHand(hand, now, video, took) {
  frames++;
  busy += took;
  if (now - since > 1000) {
    $('fps').textContent = Math.round(frames * 1000 / (now - since)) + ` fps · ${Math.round(busy / frames)} ms · ${delegate} · ${hand ? 'hand seen' : 'no hand'} · sensor ${gestures.sensing() ? 'on' : 'OFF'}`;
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

// ---------- start screen: YouTube key and photos ----------
$('ytkey').value = youtube.key;
$('ytkey').onchange = () => youtube.setKey($('ytkey').value);
async function countPhotos(words) {
  try { const n = (await photoStore.all()).length; $('photocount').textContent = words ?? (n ? `${n} photo${n > 1 ? 's' : ''} in Photos` : ''); }
  catch { $('photocount').textContent = 'Photo storage is not available in this browser.'; }
}
$('photos').onchange = async () => {
  const files = [...$('photos').files];
  if (!files.length) return;
  $('photocount').textContent = 'Adding…';
  const n = await photoStore.add(files);
  $('photos').value = '';
  countPhotos(n < files.length ? `Added ${n} of ${files.length}. Some could not be read.` : undefined);
};
$('nophotos').onclick = async () => { if (confirm('Remove all photos from G-VISION? Your gallery is not touched.')) { await photoStore.clear(); countPhotos(); } };
countPhotos();
