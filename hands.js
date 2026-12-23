// Hand tracker loading and smoothing, shared by the AR mode and the rotation-only mode.
const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export class OneEuro {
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

export const TIPS = [4, 8, 12, 16, 20]; // thumb tip = 4, index tip = 8
export let delegate = 'GPU';
let promise = null;
export function loadTracker() {
  promise ||= (async () => {
    const { FilesetResolver, HandLandmarker } = await import(CDN + '/vision_bundle.mjs');
    const files = await FilesetResolver.forVisionTasks(CDN + '/wasm');
    const make = d => HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: MODEL, delegate: d }, runningMode: 'VIDEO', numHands: 1
    });
    return make('GPU').catch(() => { delegate = 'CPU'; return make('CPU'); });
  })();
  promise.catch(() => { promise = null; });
  return promise;
}

// Turns 21 raw landmarks into the few values the interaction code needs.
export function makeHandReader() {
  const filters = TIPS.map(() => [new OneEuro(), new OneEuro()]);
  return {
    reset: () => filters.flat().forEach(f => f.reset()),
    read(hand, w, h, now) {
      const tips = TIPS.map((id, i) => ({ x: filters[i][0].filter(hand[id].x, now), y: filters[i][1].filter(hand[id].y, now) }));
      const gap = (a, b) => Math.hypot((hand[a].x - hand[b].x) * w, (hand[a].y - hand[b].y) * h);
      const unit = Math.max(gap(0, 9), gap(5, 17) * 1.4); // palm size in pixels
      const c = { x: 0, y: 0 };
      TIPS.forEach(i => { c.x += hand[i].x / 5; c.y += hand[i].y / 5; });
      const fromC = i => Math.hypot((hand[i].x - c.x) * w, (hand[i].y - c.y) * h) / unit;
      return {
        tips,
        pointer: tips[1],
        mid: { x: (tips[0].x + tips[1].x) / 2, y: (tips[0].y + tips[1].y) / 2 },
        palmAt: { x: hand[9].x, y: hand[9].y },
        palm: unit / h,
        ratio: gap(4, 8) / gap(0, 9), // unfiltered, so pinches register quickly
        bunched: Math.max(...TIPS.map(fromC)) < 0.4 && fromC(0) > 1.1,
        now
      };
    }
  };
}
