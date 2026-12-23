// Clock, Calculator and Notes: their state, button presses and drawing.
let notes = '';
try { notes = localStorage.getItem('gv-notes') || ''; } catch {}
let sum = '', done = false;
let watchStart = 0, watchTotal = 0;
let version = 0;

const elapsed = () => watchTotal + (watchStart ? Date.now() - watchStart : 0);
const two = n => String(n).padStart(2, '0');

// arithmetic with the usual precedence; no eval
export function calculate(text) {
  const t = text.match(/\d*\.?\d+|[-+×÷]/g) || [];
  let i = 0;
  const value = () => t[i] === '-' ? (i++, -value()) : Number(t[i++]);
  const product = () => { let v = value(); while (t[i] === '×' || t[i] === '÷') v = t[i++] === '×' ? v * value() : v / value(); return v; };
  let v = product();
  while (t[i] === '+' || t[i] === '-') v = t[i++] === '+' ? v + product() : v - product();
  return Number.isFinite(v) ? String(Number(v.toPrecision(10))) : 'Error';
}

export function press(kind, k) {
  version++;
  if (kind === 'clock') {
    if (k === 'start') { if (watchStart) { watchTotal = elapsed(); watchStart = 0; } else watchStart = Date.now(); }
    else { watchStart = 0; watchTotal = 0; }
  } else if (kind === 'calc') {
    if (k === 'C') sum = '';
    else if (k === '⌫') sum = sum.slice(0, -1);
    else if (k === '=') { if (sum) { sum = calculate(sum); done = true; } return; }
    else {
      if (sum === 'Error' || (done && /[\d.]/.test(k))) sum = '';
      if (sum.length < 24) sum += k;
    }
    done = false;
  } else if (kind === 'notes') {
    if (k === 'clear') notes = '';
    else if (k === '⌫') notes = notes.slice(0, -1);
    else if (notes.length < 600) notes += k === 'space' ? ' ' : k === '↵' ? '\n' : k;
    try { localStorage.setItem('gv-notes', notes); } catch {}
  }
}

export const signature = kind => kind === 'clock' ? `${version}|${Math.floor(Date.now() / 1000)}|${Math.floor(elapsed() / 1000)}` : String(version);
export const read = () => ({ notes, sum, running: !!watchStart });

export function draw(c, kind, text) {
  if (kind === 'clock') {
    const d = new Date(), s = Math.floor(elapsed() / 1000);
    text(`${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`, 360, 150, 108);
    text(d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }), 360, 232, 34);
    text(`Stopwatch  ${two(Math.floor(s / 60))}:${two(s % 60)}`, 360, 316, 46);
  } else if (kind === 'calc') {
    text(sum || '0', 360, 140, sum.length > 14 ? 44 : 68);
  } else if (kind === 'notes') {
    const lines = notes.split('\n').flatMap(l => l.match(/.{1,40}/g) || ['']).slice(-6);
    lines.forEach((l, i) => text(l + (i === lines.length - 1 ? '|' : ''), 30, 110 + i * 40, 32, 'left'));
  }
}
