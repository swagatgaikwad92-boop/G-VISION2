// All five fingertips together opens a round menu. Point to hover, quick pinch to select.
import { MENUS as ALL } from './layout.js';
// the room-locked apps exist only in spatial mode
const MENUS = { main: ['YouTube', 'Paint', 'Recenter', 'Settings', 'Exit'], settings: ALL.settings.filter(n => n !== 'Hand lines') };
let page = null, centre = { x: .5, y: .5 }, since = 0, latched = false, progress = 0;
let hover = null, pressed = null, pressedAt = 0, pinched = false, armed = false;
let lastBunch = 0;
const PASTEL = ['#ffc9d2', '#c9e7ff', '#d4f5d0', '#e6d7ff', '#ffe3c2', '#fff3b8'];

export function close() { page = null; hover = pressed = null; since = progress = 0; pinched = armed = false; }
export function lost() { since = progress = 0; pressed = hover = null; pinched = armed = false; }

export function render(eyes) {
  for (const e of eyes) {
    let layer = e.box.querySelector('.menu');
    if (!layer) {
      layer = document.createElement('div');
      layer.className = 'menu';
      e.box.append(layer);
    }
    if (layer.dataset.page !== String(page) && page) {
      layer.innerHTML = MENUS[page].map((n, i) => `<div class="item glass" style="background:${PASTEL[i]}e6">${n}</div>`).join('');
      layer.dataset.page = page;
    }
    layer.classList.toggle('open', !!page);
    const m = Math.min(e.w, e.h), size = m * .115, n = layer.children.length;
    [...layer.children].forEach((el, i) => {
      const a = (i / n) * 2 * Math.PI - Math.PI / 2;
      Object.assign(el.style, {
        width: size + 'px', height: size + 'px', fontSize: size * .19 + 'px',
        left: centre.x * e.w + Math.cos(a) * m * .17 - size / 2 + 'px',
        top: centre.y * e.h + Math.sin(a) * m * .17 - size / 2 + 'px'
      });
      el.classList.toggle('hover', hover === i && pressed === null);
      el.classList.toggle('pinch', pressed === i);
    });
    let ring = e.box.querySelector('.ring');
    if (!ring) { ring = document.createElement('div'); ring.className = 'ring'; e.box.append(ring); }
    ring.style.opacity = progress > .15 ? 1 : 0;
    ring.style.setProperty('--p', progress * 360 + 'deg');
    ring.style.left = centre.x * e.w + 'px';
    ring.style.top = centre.y * e.h + 'px';
  }
}

// returns true while the menu is using the hand
export function update({ pointer, palmAt, ratio, bunched, now }, eyes, act, click) {
  // ignore tracking flickers shorter than 250 ms
  if (bunched) lastBunch = now;
  else if (now - lastBunch > 250) { since = progress = 0; latched = false; }
  if (bunched) { pinched = armed = false; pressed = hover = null; } // bunching is not a pinch
  if (bunched && !latched) {
    since ||= now;
    progress = Math.min(1, (now - since) / 500);
    if (!page) centre = { x: Math.min(.65, Math.max(.35, palmAt.x)), y: .5 };
    if (progress === 1) {
      latched = true; progress = since = 0; click(700);
      page = page ? null : 'main';   // bunch again to close
    }
  }
  // the panel trails the hand, but holds still while you point at its buttons
  if (page && !pinched) {
    const e = eyes[0], m = Math.min(e.w, e.h);
    const dx = pointer.x * e.w - centre.x * e.w, dy = pointer.y * e.h - centre.y * e.h;
    const k = Math.max(0, 1 - m * .4 / Math.hypot(dx, dy)) * .25;
    centre = { x: Math.min(.7, Math.max(.3, centre.x + dx * k / e.w)), y: Math.min(.66, Math.max(.34, centre.y + dy * k / e.h)) };
  }
  if (page && !bunched) {
    const e = eyes[0], r = Math.min(e.w, e.h) * .1;
    const items = e.box.querySelectorAll('.menu .item');
    const over = [...items].findIndex(el => Math.hypot(
      pointer.x * e.w - el.offsetLeft - el.offsetWidth / 2,
      pointer.y * e.h - el.offsetTop - el.offsetHeight / 2) < r);
    if (!pinched) {
      if (ratio > .42) armed = true;
      if (armed && ratio < .25) { pinched = true; pressed = hover; pressedAt = now; }
      else hover = over < 0 ? null : over;
    } else if (ratio > .42) {
      pinched = false;
      if (now - pressedAt < 800) {
        click(990);
        if (pressed === null) page = null;          // pinch on empty space closes
        else choose(MENUS[page][pressed], act);
      }
      pressed = hover = null;
    }
  }
  render(eyes);
  return !!page || progress > .15;
}

function choose(name, act) {
  if (name === 'Settings') page = 'settings';
  else if (name === 'Back') page = 'main';
  else {
    if (page === 'main') page = null;
    act(name);
  }
}
