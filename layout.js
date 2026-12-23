// Panel layouts in texture pixels. Drawing and hand hit-testing both use these rectangles.
import { COLOURS } from './paint.js';
import { APPS } from './webapps.js';
const r = (k, x, y, w, h, label) => ({ k, x, y, w, h, label });
const head = [r('bar', 16, 14, 470, 58), r('smaller', 496, 14, 66, 58, '−'), r('bigger', 569, 14, 66, 58, '+'), r('close', 642, 14, 62, 58)];
const tool = (k, col, row, span = 1) => r(k, 16 + col * 86, 478 + row * 62, span * 86 - 8, 54);
// every window is a card with a white grab bar floating under it
const panel = (card, metres, title, regions) => ({ w: 720, card, h: card + 56, metres, title, regions: [...head, ...regions, { ...r('bar', 210, card + 6, 300, 46), pill: true }] });
// app windows change their buttons as you use them
const live = app => ({ w: 720, card: 700, h: 756, metres: app.metres, title: app.title,
  get regions() { return [...head, ...app.regions, { ...r('bar', 210, 706, 300, 46), pill: true }]; } });
const keys = (row, y, x, w = 68) => [...row].map((k, i) => r(k, x + i * (w + 1.5), y, w - 5, 62));

export const PANELS = {
  paint: panel(790, 0.66, 'Paint', [
    r('art', 16, 84, 688, 387),
    ...COLOURS.map((c, i) => tool(c, i % 8, Math.floor(i / 8))),
    tool('3', 4, 1), tool('8', 5, 1), tool('22', 6, 1), tool('Erase', 7, 1),
    ...['Undo', 'Redo', 'Clear', 'Save'].map((k, i) => tool(k, i * 2, 2, 2)),
    r('grip', 644, 716, 62, 62)
  ]),
  clock: panel(470, 0.5, 'Clock', [r('start', 100, 366, 250, 70, 'Start / Stop'), r('reset', 370, 366, 250, 70, 'Reset')]),
  calc: panel(680, 0.46, 'Calculator', ['C⌫÷×', '789-', '456+', '123=', '0.'].flatMap((row, y) =>
    [...row].map((k, x) => r(k, 16 + x * 173, 214 + y * 90, 165, 80)))),
  ...Object.fromEntries(Object.entries(APPS).map(([k, app]) => [k, live(app)])),
  notes: panel(700, 0.8, 'Notes', [
    ...keys('qwertyuiop', 350, 18), ...keys('asdfghjkl', 418, 52), ...keys('zxcvbnm', 486, 87), r('⌫', 574, 486, 110, 62),
    r('clear', 18, 554, 130, 62, 'Clear'), r('space', 154, 554, 330, 62, 'space'), r('.', 490, 554, 64, 62), r(',', 560, 554, 64, 62), r('↵', 630, 554, 72, 62),
    r('grip', 644, 630, 62, 62)
  ])
};
export const regionAt = (kind, u, v) => {
  const p = PANELS[kind], x = u * p.w, y = v * p.h;
  return p.regions.find(a => x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h) || null;
};

export const MENUS = {
  main: ['YouTube', 'Wiki', 'Maps', 'Weather', 'Radio', 'Photos', 'Paint', 'More'],
  more: ['Notes', 'Calc', 'Clock', 'Recenter', 'Settings', 'Exit', 'Back'],
  settings: ['One / two eyes', 'Smaller', 'Bigger', 'Closer', 'Apart', 'Hand lines', 'Back']
};
export const APP_KINDS = { YouTube: 'youtube', Wiki: 'wiki', Maps: 'maps', Weather: 'weather', Radio: 'radio', Photos: 'photos', Paint: 'paint', Clock: 'clock', Calc: 'calc', Notes: 'notes' };
// wheel items in the wheel's own 0..1 square
export const wheelSpots = page => MENUS[page].map((name, i, all) => {
  const a = i / all.length * 2 * Math.PI - Math.PI / 2;
  return { name, u: 0.5 + Math.cos(a) * 0.37, v: 0.5 + Math.sin(a) * 0.37, r: 0.13 };
});
