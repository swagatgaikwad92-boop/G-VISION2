// Panel layouts in texture pixels. Drawing and hand hit-testing both use these rectangles.
import { COLOURS } from './paint.js';
const r = (k, x, y, w, h) => ({ k, x, y, w, h });
const head = [r('bar', 16, 14, 610, 58), r('close', 642, 14, 62, 58)];
const tool = (k, col, row, span = 1) => r(k, 16 + col * 86, 478 + row * 62, span * 86 - 8, 54);
export const PANELS = {
  paint: { w: 720, h: 790, metres: 0.8, title: 'Paint', regions: [
    ...head, r('art', 16, 84, 688, 387),
    ...COLOURS.map((c, i) => tool(c, i % 8, Math.floor(i / 8))),
    tool('3', 4, 1), tool('8', 5, 1), tool('22', 6, 1), tool('Erase', 7, 1),
    ...['Undo', 'Redo', 'Clear', 'Save'].map((k, i) => tool(k, i * 2, 2, 2)),
    r('grip', 644, 716, 62, 62)
  ] },
  youtube: { w: 720, h: 620, metres: 1.0, title: 'YouTube', regions: [
    ...head, r('video', 16, 84, 688, 387), r('play', 16, 524, 688, 56), r('grip', 650, 586, 56, 30)
  ] }
};
export const regionAt = (kind, u, v) => {
  const p = PANELS[kind], x = u * p.w, y = v * p.h;
  return p.regions.find(a => x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h) || null;
};

export const MENUS = {
  main: ['YouTube', 'Paint', 'Recenter', 'Settings', 'Exit'],
  settings: ['One / two eyes', 'Smaller', 'Bigger', 'Closer', 'Apart', 'Back']
};
// wheel items in the wheel's own 0..1 square
export const wheelSpots = page => MENUS[page].map((name, i, all) => {
  const a = i / all.length * 2 * Math.PI - Math.PI / 2;
  return { name, u: 0.5 + Math.cos(a) * 0.36, v: 0.5 + Math.sin(a) * 0.36, r: 0.14 };
});
