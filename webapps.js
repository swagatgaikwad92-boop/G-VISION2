// Apps that run inside their own window: YouTube, Wiki, Maps, Weather, Radio, Photos.
// Everything except the YouTube video itself is drawn on the panel, so it sits in the room like Paint does.
import { state, setVideo } from './paint.js';
import * as photoStore from './store.js';

const r = (k, x, y, w, h, label, quiet) => ({ k, x, y, w, h, label, quiet });
export const VIDEO = r('video', 16, 150, 688, 387, '', true);
const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const write = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch {} };

async function getJSON(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error?.message?.replace(/<[^>]+>/g, '') || `the service answered ${res.status}`);
  return data;
}

// ---------- drawing helpers ----------
export function fit(c, text, width) {
  if (c.measureText(text).width <= width) return text;
  while (text && c.measureText(text + '…').width > width) text = text.slice(0, -1);
  return text + '…';
}
export function wrap(c, text, width) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? line + ' ' + word : word;
      if (c.measureText(next).width <= width) line = next;
      else { if (line) out.push(line); line = fit(c, word, width); }
    }
    if (line) out.push(line);
  }
  return out;
}
function write_(c, t, x, y, size = 28, colour = '#fff', align = 'left', width = 0) {
  c.font = `${size}px system-ui, sans-serif`; c.fillStyle = colour; c.textAlign = align; c.textBaseline = 'middle';
  c.fillText(width ? fit(c, t, width) : t, x, y);
}
function card(c, x, y, w, h, fill, radius = 14) { c.beginPath(); c.roundRect(x, y, w, h, radius); c.fillStyle = fill; c.fill(); }
// picture filling a box, cropped like CSS "cover" (or "contain")
function picture(c, img, x, y, w, h, contain) {
  const s = (contain ? Math.min : Math.max)(w / img.width, h / img.height), dw = img.width * s, dh = img.height * s;
  c.save(); c.beginPath(); c.roundRect(x, y, w, h, 10); c.clip();
  c.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); c.restore();
}

// ---------- the in-window keyboard ----------
const KEYS = [];
[['1234567890', 250, 18], ['qwertyuiop', 322, 18], ['asdfghjkl-', 394, 18], ['zxcvbnm,.\'', 466, 18]].forEach(([row, y, x]) =>
  [...row].forEach((k, i) => KEYS.push(r('key:' + k, x + i * 69, y, 64, 66, k))));
KEYS.push(r('type:cancel', 18, 546, 150, 70, 'Cancel'), r('type:space', 176, 546, 264, 70, 'space'),
  r('type:del', 448, 546, 100, 70, '⌫'), r('type:go', 556, 546, 146, 70, 'Search'));

// ---------- shared behaviour: status line, typing, list of results ----------
class App {
  constructor() { this.version = 0; this.typing = false; this.query = ''; this.message = ''; this.seq = 0; this.images = new Map(); }
  changed() { this.version++; }
  get regions() { return this.typing ? KEYS : this.view(); }
  image(url) {
    let img = this.images.get(url);
    if (!img) {
      img = new Image(); img.crossOrigin = 'anonymous'; // never taint the canvas: WebGL would refuse it
      img.onload = () => this.changed();
      img.onerror = () => { img.failed = true; };
      img.src = url;
      this.images.set(url, img);
      if (this.images.size > 160) this.images.delete(this.images.keys().next().value);
    }
    return img.complete && img.naturalWidth && !img.failed ? img : null;
  }
  // run a request; a newer one makes older answers irrelevant
  async load(what, job) {
    const seq = ++this.seq;
    this.message = what; this.changed();
    try {
      const done = await job();
      if (seq !== this.seq) return;
      this.message = ''; done?.();
    } catch (err) {
      if (seq !== this.seq) return;
      this.message = navigator.onLine === false ? 'No internet connection.' : `Could not load: ${err.message}`;
    }
    this.changed();
  }
  press(k) {
    if (k === 'type') { this.typing = true; this.query = ''; }
    else if (k === 'type:cancel') this.typing = false;
    else if (k === 'type:del') this.query = this.query.slice(0, -1);
    else if (k === 'type:space') this.query += ' ';
    else if (k === 'type:go') { const q = this.query.trim(); this.typing = false; if (q) this.search(q); }
    else if (k.startsWith('key:')) { if (this.query.length < 80) this.query += k.slice(4); }
    else this.action(k);
    this.changed();
  }
  draw(c, hot) {
    if (this.typing) {
      card(c, 18, 110, 684, 100, '#ffffff22');
      write_(c, (this.query || this.hint) + (this.query ? '|' : ''), 40, 160, 34, this.query ? '#fff' : '#aab', 'left', 640);
      return;
    }
    this.paint(c, hot);
    if (this.message) {
      c.font = '26px system-ui, sans-serif';
      const lines = wrap(c, this.message, 620).slice(0, 5);
      card(c, 30, 380 - lines.length * 20, 660, lines.length * 40 + 20, '#000c');
      lines.forEach((l, i) => write_(c, l, 360, 410 - lines.length * 20 + i * 40, 26, '#fff', 'center'));
    }
  }
  action() {}
  closed() {}
}
const searchButton = label => r('type', 18, 86, 684, 58, '🔍  ' + label);
const rows = (n, y, h) => Array.from({ length: n }, (_, i) => r('row:' + i, 18, y + i * h, 684, h - 6, '', true));
function drawRow(c, a, hot, title, sub, img) {
  card(c, a.x, a.y, a.w, a.h, hot === a.k ? '#ffffff55' : '#ffffff18');
  let x = a.x + 16;
  if (img !== undefined) { card(c, a.x + 6, a.y + 6, 120, a.h - 12, '#0006', 10); if (img) picture(c, img, a.x + 6, a.y + 6, 120, a.h - 12); x = a.x + 140; }
  write_(c, title, x, a.y + (sub ? a.h * .34 : a.h / 2), 27, '#fff', 'left', a.x + a.w - x - 12);
  if (sub) write_(c, sub, x, a.y + a.h * .72, 21, '#b9c2d6', 'left', a.x + a.w - x - 12);
}

// ---------- YouTube ----------
const decode = s => new DOMParser().parseFromString(s, 'text/html').documentElement.textContent;
class YouTube extends App {
  title = 'YouTube'; metres = 1.05; hint = 'search words, or a video link'; results = []; page = 0; watching = false;
  get key() { return read('gv-ytkey') || ''; }
  setKey(k) { write('gv-ytkey', k.trim()); this.changed(); }
  showPlayer() { this.watching = true; this.typing = false; this.message = ''; this.changed(); }
  view() {
    if (this.watching) return [searchButton('Search'), VIDEO,
      r('back10', 18, 552, 130, 66, '−10 s'), r('play', 156, 552, 250, 66, 'Play / Pause'), r('fwd10', 414, 552, 130, 66, '+10 s'),
      r('mute', 552, 552, 150, 66, state.muted ? 'Sound off' : 'Sound on'), r('list', 18, 626, 684, 58, 'Back to results')];
    const list = [searchButton('Search YouTube'), ...rows(this.shown().length, 156, 100)];
    if (this.results.length > 4) list.push(r('prev', 18, 566, 336, 58, '‹ Previous'), r('next', 366, 566, 336, 58, 'Next ›'));
    if (state.video) list.push(r('player', 18, 634, 684, 52, 'Back to video'));
    return list;
  }
  shown() { return this.results.slice(this.page * 4, this.page * 4 + 4); }
  play(id) { setVideo('https://youtu.be/' + id); radio.stop(); this.showPlayer(); }
  search(q) {
    if (setVideo(q)) { radio.stop(); return this.showPlayer(); }
    state.message = '';
    this.watching = false;
    if (!this.key) { this.message = 'Search needs a free YouTube API key. Exit, then paste it on the start screen. A video link typed or pasted still plays without one.'; return; }
    this.load('Searching YouTube…', async () => {
      const d = await getJSON(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=12&q=${encodeURIComponent(q)}&key=${encodeURIComponent(this.key)}`);
      return () => {
        this.results = d.items.map(i => ({ id: i.id.videoId, title: decode(i.snippet.title), by: decode(i.snippet.channelTitle), thumb: i.snippet.thumbnails.medium?.url }));
        this.page = 0;
        if (!this.results.length) this.message = 'No videos found.';
      };
    });
  }
  action(k) {
    if (k.startsWith('row:')) { const v = this.shown()[+k.slice(4)]; if (v) this.play(v.id); }
    else if (k === 'list') { this.watching = false; state.playing = false; }
    else if (k === 'player') this.showPlayer();
    else if (k === 'prev') this.page = Math.max(0, this.page - 1);
    else if (k === 'next') this.page = Math.min(Math.ceil(this.results.length / 4) - 1, this.page + 1);
    else if (k === 'play') state.playing = !state.playing;
    else if (k === 'mute') state.muted = !state.muted;
    else if (k === 'back10') state.seek = (state.seek || 0) - 10;
    else if (k === 'fwd10') state.seek = (state.seek || 0) + 10;
    state.version++;
  }
  paint(c, hot) {
    if (this.watching) return;
    this.shown().forEach((v, i) => drawRow(c, this.regions.find(a => a.k === 'row:' + i), hot, v.title, v.by, v.thumb ? this.image(v.thumb) : null));
    if (!this.results.length && !this.message) write_(c, this.key ? 'Tap Search to find videos.' : 'No API key yet: only video links will play.', 360, 360, 28, '#b9c2d6', 'center', 660);
  }
}

// ---------- Wikipedia reader ----------
const WIKI = 'https://en.wikipedia.org/w/api.php?format=json&origin=*&';
class Wiki extends App {
  title = 'Wiki'; metres = 0.95; hint = 'what do you want to read about?'; results = []; article = null; lines = null; page = 0;
  view() {
    if (this.article) return [searchButton('Search'), r('list', 18, 626, 224, 62, 'Results'), r('prev', 250, 626, 222, 62, '‹ Page'), r('next', 480, 626, 222, 62, 'Page ›')];
    return [searchButton('Search Wikipedia'), ...rows(this.results.length, 156, 88)];
  }
  search(q) {
    this.load('Searching…', async () => {
      const d = await getJSON(WIKI + 'action=query&list=search&srlimit=6&srsearch=' + encodeURIComponent(q));
      return () => {
        this.article = null;
        this.results = d.query.search.map(s => ({ title: s.title, sub: decode(s.snippet.replace(/<[^>]+>/g, '')) }));
        if (!this.results.length) this.message = 'Nothing found.';
      };
    });
  }
  action(k) {
    if (k.startsWith('row:')) {
      const item = this.results[+k.slice(4)];
      if (item) this.load('Opening…', async () => {
        const d = await getJSON(WIKI + 'action=query&prop=extracts%7Cpageimages&explaintext=1&piprop=thumbnail&pithumbsize=600&redirects=1&titles=' + encodeURIComponent(item.title));
        const p = Object.values(d.query.pages)[0];
        return () => { this.article = { title: p.title, text: (p.extract || 'No text for this page.').replace(/^=+ *(.*?) *=+$/gm, '\n$1'), img: p.thumbnail?.source }; this.lines = null; this.page = 0; };
      });
    } else if (k === 'list') this.article = null;
    else if (k === 'prev') this.page = Math.max(0, this.page - 1);
    else if (k === 'next') this.page++;
  }
  paint(c, hot) {
    if (!this.article) {
      this.results.forEach((s, i) => drawRow(c, this.regions.find(a => a.k === 'row:' + i), hot, s.title, s.sub));
      if (!this.results.length && !this.message) write_(c, 'Tap Search to read any topic.', 360, 360, 28, '#b9c2d6', 'center');
      return;
    }
    const img = this.article.img && this.image(this.article.img);
    c.font = '27px system-ui, sans-serif';
    this.lines ||= wrap(c, this.article.text, 672);
    // the first page makes room for the picture
    const first = img ? 5 : 11, per = 12;
    const pages = 1 + Math.max(0, Math.ceil((this.lines.length - first) / per));
    this.page = Math.min(this.page, pages - 1);
    write_(c, this.article.title, 24, 178, 36, '#fff', 'left', 560);
    write_(c, `${this.page + 1}/${pages}`, 696, 178, 24, '#b9c2d6', 'right');
    let y = 222;
    if (img && this.page === 0) { picture(c, img, 24, 206, 672, 220, true); y = 450; }
    const from = this.page ? first + (this.page - 1) * per : 0;
    this.lines.slice(from, from + (this.page ? per : first)).forEach((l, i) => write_(c, l, 24, y + i * 33, 27));
  }
}

// ---------- Maps (OpenStreetMap) ----------
const MAP = r('map', 16, 150, 688, 470, '', true), SCALE = 1.5, TILE = 256;
const project = (lat, lon, z) => {
  const n = TILE * 2 ** z, s = Math.sin(Math.max(-85, Math.min(85, lat)) * Math.PI / 180);
  return { x: (lon + 180) / 360 * n, y: (.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n };
};
class Maps extends App {
  title = 'Maps'; metres = 1.0; hint = 'a place or address'; results = []; pin = null;
  constructor() { super(); this.at = read('gv-map') || { lat: 22.5, lon: 79, zoom: 4 }; }
  view() {
    const list = [searchButton('Search places'), r('zoom-', 18, 626, 336, 62, '− Zoom out'), r('zoom+', 366, 626, 336, 62, '+ Zoom in')];
    return this.results.length ? [list[0], ...rows(this.results.length, 156, 88)] : [...list, MAP];
  }
  search(q) {
    this.load('Searching…', async () => {
      const d = await getJSON('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=' + encodeURIComponent(q));
      return () => { this.results = d.map(p => ({ name: p.name || p.display_name.split(',')[0], full: p.display_name, lat: +p.lat, lon: +p.lon })); if (!d.length) this.message = 'No place found.'; };
    });
  }
  action(k) {
    if (k.startsWith('row:')) {
      const p = this.results[+k.slice(4)];
      if (p) { this.at = { lat: p.lat, lon: p.lon, zoom: 14 }; this.pin = p; this.results = []; }
    } else if (k === 'zoom+') this.at.zoom = Math.min(18, this.at.zoom + 1);
    else if (k === 'zoom-') this.at.zoom = Math.max(2, this.at.zoom - 1);
    write('gv-map', this.at);
  }
  // drag in panel pixels
  pan(dx, dy) {
    const { zoom } = this.at, n = TILE * 2 ** zoom, c = project(this.at.lat, this.at.lon, zoom);
    const x = c.x - dx / SCALE, y = Math.max(0, Math.min(n, c.y - dy / SCALE));
    this.at = { zoom, lon: (((x / n) % 1 + 1) % 1) * 360 - 180, lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI };
    write('gv-map', this.at);
    this.changed();
  }
  paint(c, hot) {
    if (this.results.length) { this.results.forEach((p, i) => drawRow(c, this.regions.find(a => a.k === 'row:' + i), hot, p.name, p.full)); return; }
    const { lat, lon, zoom } = this.at, n = 2 ** zoom, mid = project(lat, lon, zoom);
    const left = mid.x - MAP.w / SCALE / 2, top = mid.y - MAP.h / SCALE / 2, size = TILE * SCALE;
    c.save(); c.beginPath(); c.roundRect(MAP.x, MAP.y, MAP.w, MAP.h, 14); c.clip();
    card(c, MAP.x, MAP.y, MAP.w, MAP.h, '#a9b4c2', 0);
    for (let tx = Math.floor(left / TILE); tx * TILE < left + MAP.w / SCALE; tx++)
      for (let ty = Math.max(0, Math.floor(top / TILE)); ty < n && ty * TILE < top + MAP.h / SCALE; ty++) {
        const img = this.image(`https://tile.openstreetmap.org/${zoom}/${((tx % n) + n) % n}/${ty}.png`);
        if (img) c.drawImage(img, MAP.x + (tx * TILE - left) * SCALE, MAP.y + (ty * TILE - top) * SCALE, size + .5, size + .5);
      }
    if (this.pin) {
      const p = project(this.pin.lat, this.pin.lon, zoom), x = MAP.x + (p.x - left) * SCALE, y = MAP.y + (p.y - top) * SCALE;
      c.beginPath(); c.arc(x, y, 13, 0, 7); c.fillStyle = '#ff3b30'; c.fill(); c.lineWidth = 5; c.strokeStyle = '#fff'; c.stroke();
    }
    card(c, MAP.x + MAP.w - 320, MAP.y + MAP.h - 30, 320, 30, '#000a', 0);
    write_(c, '© OpenStreetMap contributors', MAP.x + MAP.w - 8, MAP.y + MAP.h - 15, 18, '#fff', 'right');
    c.restore();
  }
}

// ---------- Weather (Open-Meteo) ----------
const sky = code => code === 0 ? ['☀️', 'Clear'] : code <= 2 ? ['⛅', 'Partly cloudy'] : code === 3 ? ['☁️', 'Cloudy'] : code <= 48 ? ['🌫️', 'Fog'] :
  code <= 67 ? ['🌧️', 'Rain'] : code <= 77 ? ['❄️', 'Snow'] : code <= 82 ? ['🌦️', 'Showers'] : code <= 86 ? ['🌨️', 'Snow showers'] : ['⛈️', 'Thunderstorm'];
class Weather extends App {
  title = 'Weather'; metres = 0.75; hint = 'city name'; results = []; data = null; fetched = 0;
  constructor() { super(); this.city = read('gv-city'); }
  view() {
    const list = [searchButton('Choose city'), ...rows(this.results.length, 156, 88)];
    if (this.city && !this.results.length) list.push(r('refresh', 18, 626, 684, 62, 'Refresh'));
    return list;
  }
  opened() { if (this.city && Date.now() - this.fetched > 600000) this.forecast(); }
  search(q) {
    this.load('Searching…', async () => {
      const d = await getJSON('https://geocoding-api.open-meteo.com/v1/search?count=5&name=' + encodeURIComponent(q));
      return () => { this.results = (d.results || []).map(p => ({ name: p.name, where: [p.admin1, p.country].filter(Boolean).join(', '), lat: p.latitude, lon: p.longitude })); if (!this.results.length) this.message = 'No city found.'; };
    });
  }
  forecast() {
    const { lat, lon } = this.city;
    this.load('Loading weather…', async () => {
      const d = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=5`);
      return () => { this.data = d; this.fetched = Date.now(); };
    });
  }
  action(k) {
    if (k.startsWith('row:')) { const p = this.results[+k.slice(4)]; if (p) { this.city = p; write('gv-city', p); this.results = []; this.data = null; this.forecast(); } }
    else if (k === 'refresh') this.forecast();
  }
  paint(c, hot) {
    if (this.results.length) { this.results.forEach((p, i) => drawRow(c, this.regions.find(a => a.k === 'row:' + i), hot, p.name, p.where)); return; }
    if (!this.data) { if (!this.message) write_(c, 'Tap “Choose city”.', 360, 360, 28, '#b9c2d6', 'center'); return; }
    const now = this.data.current, day = this.data.daily, [icon, word] = sky(now.weather_code);
    write_(c, this.city.name, 360, 186, 38, '#fff', 'center', 660);
    write_(c, `${icon} ${Math.round(now.temperature_2m)}°C`, 360, 272, 92, '#fff', 'center');
    write_(c, `${word} · feels like ${Math.round(now.apparent_temperature)}°`, 360, 346, 30, '#fff', 'center');
    write_(c, `Humidity ${now.relative_humidity_2m}% · Wind ${Math.round(now.wind_speed_10m)} km/h`, 360, 388, 25, '#b9c2d6', 'center');
    day.time.forEach((t, i) => {
      const x = 18 + i * 138;
      card(c, x, 420, 130, 180, '#ffffff18');
      write_(c, i ? new Date(t + 'T12:00').toLocaleDateString(undefined, { weekday: 'short' }) : 'Today', x + 65, 448, 25, '#fff', 'center');
      write_(c, sky(day.weather_code[i])[0], x + 65, 498, 46, '#fff', 'center');
      write_(c, `${Math.round(day.temperature_2m_max[i])}°`, x + 65, 547, 28, '#fff', 'center');
      write_(c, `${Math.round(day.temperature_2m_min[i])}°`, x + 65, 580, 23, '#b9c2d6', 'center');
    });
    write_(c, 'Weather data: Open-Meteo.com', 360, 614, 18, '#b9c2d6', 'center');
  }
}

// ---------- Internet radio (Radio Browser) ----------
const HOSTS = ['de1', 'fi1', 'all'].map(n => `https://${n}.api.radio-browser.info/json/stations/search?hidebroken=true&is_https=true&order=clickcount&reverse=true&limit=20&`);
class Radio extends App {
  title = 'Radio'; metres = 0.85; hint = 'station, genre or language'; results = []; page = 0; now = null; status = '';
  view() {
    const list = [searchButton('Search stations'), ...['Hindi', 'Bollywood', 'Lofi', 'News'].map((n, i) => r('tag:' + n, 18 + i * 173, 154, 165, 58, n)), ...rows(this.shown().length, 220, 76)];
    if (this.results.length > 4) list.push(r('prev', 18, 530, 336, 56, '‹ Previous'), r('next', 366, 530, 336, 56, 'Next ›'));
    if (this.now) list.push(r('toggle', 18, 626, 684, 62, this.player.paused ? '▶  Play' : '■  Stop'));
    return list;
  }
  shown() { return this.results.slice(this.page * 4, this.page * 4 + 4); }
  find(query) {
    this.load('Finding stations…', async () => {
      let error;
      for (const host of HOSTS) {
        try {
          const d = await getJSON(host + query);
          return () => { this.results = d.map(s => ({ name: s.name.trim(), sub: [s.country, s.language, s.bitrate && s.bitrate + ' kbps'].filter(Boolean).join(' · '), url: s.url_resolved })); this.page = 0; if (!d.length) this.message = 'No stations found.'; };
        } catch (err) { error = err; }
      }
      throw error;
    });
  }
  search(q) { this.find('name=' + encodeURIComponent(q)); }
  tune(station) {
    if (!this.player) {
      this.player = new Audio();
      for (const [ev, words] of [['playing', 'Playing'], ['waiting', 'Buffering…'], ['pause', 'Stopped'], ['error', 'This station did not play. Try another.']])
        this.player.addEventListener(ev, () => { this.status = words; this.changed(); });
    }
    this.now = station; this.status = 'Connecting…';
    state.playing = false; state.version++; // one sound at a time
    this.player.src = station.url;
    this.player.play().catch(err => { if (err.name !== 'AbortError') { this.status = `Could not play (${err.name}).`; this.changed(); } });
  }
  stop() { this.player?.pause(); }
  closed() { this.stop(); }
  action(k) {
    if (k.startsWith('row:')) { const s = this.shown()[+k.slice(4)]; if (s) this.tune(s); }
    else if (k === 'tag:Hindi') this.find('language=hindi');
    else if (k.startsWith('tag:')) this.find('tag=' + k.slice(4).toLowerCase());
    else if (k === 'prev') this.page = Math.max(0, this.page - 1);
    else if (k === 'next') this.page = Math.min(Math.ceil(this.results.length / 4) - 1, this.page + 1);
    else if (k === 'toggle') this.player.paused ? this.tune(this.now) : this.stop();
  }
  paint(c, hot) {
    this.shown().forEach((s, i) => drawRow(c, this.regions.find(a => a.k === 'row:' + i), hot, s.name, s.sub));
    if (!this.results.length && !this.message) write_(c, 'Pick a type above, or search.', 360, 380, 28, '#b9c2d6', 'center');
    if (this.now) write_(c, `${this.status}: ${this.now.name}`, 360, 606, 23, '#fff', 'center', 660);
  }
}

// ---------- Photos (imported on the start screen, kept on this phone) ----------
class Photos extends App {
  title = 'Photos'; metres = 0.9; list = []; page = 0; viewing = null;
  async opened() {
    try { this.list = await photoStore.all(); this.message = ''; }
    catch (err) { this.message = `Photos could not be read: ${err.message}`; }
    this.viewing = null; this.changed();
  }
  view() {
    if (this.viewing !== null) return [r('grid', 18, 626, 224, 62, 'All photos'), r('before', 250, 626, 222, 62, '‹ Previous'), r('after', 480, 626, 222, 62, 'Next ›')];
    const cells = this.shown().map((_, i) => r('row:' + i, 18 + (i % 3) * 231, 96 + Math.floor(i / 3) * 254, 222, 244, '', true));
    if (this.list.length > 6) cells.push(r('prev', 18, 626, 336, 62, '‹ Previous'), r('next', 366, 626, 336, 62, 'Next ›'));
    return cells;
  }
  shown() { return this.list.slice(this.page * 6, this.page * 6 + 6); }
  photo(p) {
    p.url ||= URL.createObjectURL(p.blob);
    return this.image(p.url);
  }
  action(k) {
    const n = this.list.length;
    if (k.startsWith('row:')) this.viewing = this.page * 6 + +k.slice(4);
    else if (k === 'grid') this.viewing = null;
    else if (k === 'before') this.viewing = (this.viewing + n - 1) % n;
    else if (k === 'after') this.viewing = (this.viewing + 1) % n;
    else if (k === 'prev') this.page = Math.max(0, this.page - 1);
    else if (k === 'next') this.page = Math.min(Math.ceil(n / 6) - 1, this.page + 1);
  }
  paint(c, hot) {
    if (this.viewing !== null) {
      const img = this.list[this.viewing] && this.photo(this.list[this.viewing]);
      card(c, 16, 86, 688, 530, '#05070c');
      if (img) picture(c, img, 16, 86, 688, 530, true);
      return;
    }
    this.shown().forEach((p, i) => {
      const a = this.regions.find(x => x.k === 'row:' + i), img = this.photo(p);
      card(c, a.x, a.y, a.w, a.h, '#0006');
      if (img) picture(c, img, a.x, a.y, a.w, a.h);
      if (hot === a.k) { c.beginPath(); c.roundRect(a.x, a.y, a.w, a.h, 10); c.lineWidth = 6; c.strokeStyle = '#fff'; c.stroke(); }
    });
    if (!this.list.length && !this.message) { write_(c, 'No photos yet.', 360, 340, 32, '#fff', 'center'); write_(c, 'Exit, then tap “Add photos” on the start screen.', 360, 392, 26, '#b9c2d6', 'center'); }
  }
}

export const youtube = new YouTube(), radio = new Radio();
export const APPS = { youtube, wiki: new Wiki(), maps: new Maps(), weather: new Weather(), radio, photos: new Photos() };
