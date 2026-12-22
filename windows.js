// Paint and YouTube windows: drag bar, resize, close. Each stays put when you turn your head.
import { toDir, fromDir, drop as dropDisc, click } from './gestures.js';
const COLOURS = ['#000000', '#ffffff', '#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#00c7be', '#32ade6', '#007aff', '#5856d6', '#af52de', '#ff2d92'];
const art = Object.assign(document.createElement('canvas'), { width: 640, height: 360 });
const ink = art.getContext('2d');
const wins = { Paint: { x: .4, y: .5, scale: 1 }, YouTube: { x: .6, y: .5, scale: 1 } };
try { const s = JSON.parse(localStorage.getItem('gv-wins')); for (const n in s) Object.assign(wins[n], s[n]); } catch {}
let pinched = false, armed = false, release = 0, act = null, hover = null;
let colour = '#007aff', width = 8, erasing = false, past = [], future = [];
let video = '', playing = false, message = 'Tap “YouTube link” below, then paste a link.';
const save = () => { try { localStorage.setItem('gv-wins', JSON.stringify(Object.fromEntries(Object.entries(wins).map(([n, w]) => [n, { x: w.x, y: w.y, scale: w.scale }])))); } catch {} };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const snap = () => ink.getImageData(0, 0, 640, 360);
const remember = () => { past.push(snap()); if (past.length > 15) past.shift(); future = []; };

export function show(name) { const w = wins[name]; w.open = !w.open; w.dir = null; pinched = armed = false; }
export function recenter() { wins.Paint.x = .4; wins.YouTube.x = .6; for (const w of Object.values(wins)) { w.y = .5; w.dir = null; } save(); }
export function drop() { if (act) save(); act = null; pinched = armed = false; hover = null; }

// ---------- YouTube ----------
const api = new Promise(done => {
  window.onYouTubeIframeAPIReady = done;
  document.head.append(Object.assign(document.createElement('script'), { src: 'https://www.youtube.com/iframe_api' }));
});
export function setLink(text) {
  const id = text?.match(/(?:v=|youtu\.be\/|shorts\/|live\/|embed\/)([\w-]{11})/)?.[1];
  wins.YouTube.open = true; wins.YouTube.dir = null;
  if (!id) { message = 'That is not a YouTube video link.'; return; }
  video = id; playing = true; message = '';
  document.querySelectorAll('.win.YouTube').forEach(el => el.remove()); // rebuild players
}
async function makePlayer(el, first) {
  await api;
  if (!el.isConnected) return;
  el.player = new YT.Player(el.querySelector('.screen').appendChild(document.createElement('div')), {
    videoId: video, width: '100%', height: '100%', playerVars: { controls: 0, playsinline: 1, autoplay: 1, rel: 0 },
    events: {
      onReady: e => { if (!first) e.target.mute(); el.ready = true; playing ? e.target.playVideo() : e.target.pauseVideo(); },
      onError: e => { message = [101, 150].includes(e.data) ? 'The owner does not allow this video to play outside YouTube. Try another.' : `YouTube could not play this video (error ${e.data}).`; }
    }
  });
}

// ---------- windows ----------
const button = (k, label = k, style = '') => `<i data-k="${k}" style="${style}">${label}</i>`;
function build(e, name) {
  const el = document.createElement('div');
  el.className = `win glass ${name}`;
  el.innerHTML = `<div class="head"><span data-k="bar">☰ ${name}</span>${button('close', '✕')}</div>` + (name === 'Paint'
    ? '<canvas width="640" height="360" data-k="art"></canvas><div class="tools">' + COLOURS.map(c => button(c, '', 'background:' + c)).join('') +
      button('3', 'Thin') + button('8', 'Mid') + button('22', 'Thick') + button('Erase') + ['Undo', 'Redo', 'Clear', 'Save'].map(k => button(k, k, 'grid-column:span 2')).join('') + '</div>'
    : '<div class="screen"></div><p></p><div class="tools">' + button('play', 'Play / Pause', 'grid-column:span 8') + '</div>') + button('grip', '◢');
  e.box.append(el);
  if (name === 'YouTube' && video) makePlayer(el, e.side === 0);
  return el;
}

// every frame
export function step(eyes, camera) {
  const e0 = eyes[0];
  for (const [name, win] of Object.entries(wins)) {
    let visible = true;
    const moving = act?.win === win && (act.k === 'bar' || act.k === 'grip');
    if (win.open && win.dir && !moving) {
      const p = fromDir(win.dir, e0, camera);
      p ? Object.assign(win, p) : visible = false;
    } else if (win.open && camera.videoWidth) win.dir = toDir(win, e0, camera);
    for (const e of eyes) {
      let el = e.box.querySelector('.win.' + name);
      if (!win.open) { el?.remove(); continue; }
      el ||= build(e, name);
      const w = Math.min(e.w * .55, e.h * .72) * win.scale; // always fits the eye
      Object.assign(el.style, { width: w + 'px', fontSize: w * .042 + 'px', left: win.x * e.w + 'px', top: win.y * e.h + 'px', visibility: visible ? '' : 'hidden' });
      el.querySelectorAll('[data-k]').forEach(n => {
        const k = n.dataset.k;
        n.classList.toggle('hover', k !== 'art' && hover === name + k);
        n.classList.toggle('on', name === 'Paint' && (erasing ? k === 'Erase' : k === colour) || +k === width);
      });
      if (name === 'Paint') { const c = el.querySelector('canvas').getContext('2d'); c.clearRect(0, 0, 640, 360); c.drawImage(art, 0, 0); }
      else {
        el.querySelector('p').textContent = message;
        const a = e0.box.querySelector('.win.YouTube');
        if (el !== a && el.ready && a?.ready && Math.abs(el.player.getCurrentTime() - a.player.getCurrentTime()) > .6) el.player.seekTo(a.player.getCurrentTime(), true);
      }
    }
  }
}

function press(name, k) {
  click(990);
  if (k === 'close') { wins[name].open = false; save(); }
  else if (k[0] === '#') { colour = k; erasing = false; }
  else if (+k) width = +k;
  else if (k === 'Erase') erasing = !erasing;
  else if (k === 'Undo' && past.length) { future.push(snap()); ink.putImageData(past.pop(), 0, 0); }
  else if (k === 'Redo' && future.length) { past.push(snap()); ink.putImageData(future.pop(), 0, 0); }
  else if (k === 'Clear') { remember(); ink.clearRect(0, 0, 640, 360); }
  else if (k === 'play') {
    playing = !playing;
    document.querySelectorAll('.win.YouTube').forEach(el => el.ready && (playing ? el.player.playVideo() : el.player.pauseVideo()));
  } else if (k === 'Save') {
    const out = Object.assign(document.createElement('canvas'), { width: 640, height: 360 }), c = out.getContext('2d');
    c.fillStyle = '#fff'; c.fillRect(0, 0, 640, 360); c.drawImage(art, 0, 0);
    Object.assign(document.createElement('a'), { href: out.toDataURL(), download: `g-vision-${Date.now()}.png` }).click();
  }
}

// returns true while a window is using the hand
export function update({ pointer, mid, ratio }, eyes) {
  const e = eyes[0], box = e.box.getBoundingClientRect();
  const at = p => ({ x: box.left + p.x * e.w, y: box.top + p.y * e.h });
  const inside = (n, p) => { const b = n.getBoundingClientRect(); return p.x >= b.left && p.x <= b.right && p.y >= b.top && p.y <= b.bottom; };
  const el = [...e.box.querySelectorAll('.win')].reverse().find(w => w.style.visibility !== 'hidden' && inside(w, at(pointer)));
  const name = el && (el.classList.contains('Paint') ? 'Paint' : 'YouTube');
  const k = el && [...el.querySelectorAll('[data-k]')].find(n => inside(n, at(pointer)))?.dataset.k;
  const spot = p => { const r = e.box.querySelector('.win.Paint canvas').getBoundingClientRect(); return { x: (at(p).x - r.left) / r.width * 640, y: (at(p).y - r.top) / r.height * 360 }; };
  let started = false;
  if (!pinched) {
    if (ratio > .42) armed = true;
    if (armed && ratio < .25) pinched = started = true;
    release = 0;
  } else {
    release = ratio > .42 ? release + 1 : 0;
    if (release >= 2) { drop(); armed = true; }
  }
  if (!pinched) hover = k ? name + k : null;
  if (started && k) {
    const win = wins[name];
    act = { k, win, from: mid, start: { x: win.x, y: win.y, scale: win.scale } };
    if (k === 'art') { remember(); act.last = spot(mid); }
    else if (k !== 'bar' && k !== 'grip') press(name, k);
  }
  if (act && release === 0 && wins.Paint && act.win.open) {
    const dx = mid.x - act.from.x, dy = mid.y - act.from.y;
    if (act.k === 'bar') Object.assign(act.win, { x: clamp(act.start.x + dx, .05, .95), y: clamp(act.start.y + dy, .1, .9), dir: null });
    if (act.k === 'grip') Object.assign(act.win, { scale: clamp(act.start.scale + dx * 3, .6, 1.3), dir: null });
    if (act.k === 'art') {
      const p = spot(mid);
      ink.globalCompositeOperation = erasing ? 'destination-out' : 'source-over';
      Object.assign(ink, { strokeStyle: colour, lineCap: 'round', lineWidth: erasing ? width * 3 : width });
      ink.beginPath(); ink.moveTo(act.last.x, act.last.y); ink.lineTo(p.x, p.y); ink.stroke();
      ink.globalCompositeOperation = 'source-over';
      act.last = p;
    }
  }
  const busy = !!(el || act);
  if (busy) dropDisc();
  return busy;
}
